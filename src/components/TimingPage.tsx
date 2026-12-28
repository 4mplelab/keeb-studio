import {useCallback, useEffect, useState, type ReactNode} from 'react';
import {Loading} from './ui/loading';
import {modName} from '../lib/os';
import type {Runtime} from '../lib/use-runtime';
import {readComboSettings, readHoldTaps, readTapDances, resetHoldTap, setComboTimeout, setHoldTap, setTapInterval, type HoldTap, type HoldTapParams, type HoldTaps} from '../lib/runtime-behaviors';
import {t} from '../lib/i18n';
import {NeedsFw} from './FwSince';
import {Checkbox} from './ui/checkbox';
import {RadioGroup, RadioGroupItem} from './ui/radio-group';
import {undoable} from '../lib/history';

/**
 * 判定時間 (screen design): how long before a press counts as hold, combo or another tap.
 * Values go to the keyboard at once (try them below) and are kept with the save bar.
 */
export function TimingPage({runtime, demo, locked}: {runtime: Runtime; demo: boolean; locked: boolean}) {
  const {combo, tapdance, holdTap} = runtime.clients;
  const [hold, setHold] = useState<HoldTaps | null>(null);
  const [comboMs, setComboMs] = useState<number | null>(null);
  const [tapMs, setTapMs] = useState<number | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      if (combo) setComboMs((await runtime.cached('combo:settings', () => readComboSettings(combo))).timeoutMs);
      if (tapdance) setTapMs((await runtime.cached('tapdance:list', () => readTapDances(tapdance))).limits.intervalMs);
      if (holdTap) setHold(await runtime.cached('holdTap:list', () => readHoldTaps(holdTap)));
      setError('');
    } catch (e) { setError((e as Error).message); }
  }, [combo, tapdance, holdTap]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!demo && !locked) void load(); }, [load, demo, locked, runtime.version]);
  // 元に戻す・やり直す: write a hold-tap's settings back (maybe from another page), then read again.
  const applyHold = (name: string) => async (params: HoldTapParams) => {
    if (!holdTap) return;
    setHold(await setHoldTap(holdTap, name, params)); runtime.change('holdTap', name, params, params); runtime.reload();
  };
  const blocked = demo ? t('デモでは変更できません。') : locked ? t('変えるには、キーボード側で Studio のロックを解除してください。') : null;
  return (
    <div className="flex max-w-[980px] flex-col gap-5">
      <div>
        <h1 className="text-[24px] leading-tight font-bold tracking-[-0.01em]">{t('判定時間')}</h1>
        <p className="mt-1.5 text-help leading-relaxed text-muted">{t('長押しや同時押しと判断するまでの時間です。誤判定が多いときに調整します。')}<br />{t('変更はすぐキーボードに反映されるので、下の欄で試しながら決められます。')}</p>
      </div>
      {error && <p className="text-sm text-accent-text">{error}</p>}
      {blocked || !holdTap || !hold ? (
        <Card title={t('長押し')} sub={t('「長押しで別のキー」「長押しでレイヤー」のキー')}>
          {blocked ? <Muted>{blocked}</Muted> : !holdTap ? <NeedsFw feature="hold-tap" what={t('この FW では変えられません。')} fallback={t('この FW では変えられません。長押しの判定時間を変えられる FW（zmk-feature-runtime-hold-tap を入れたもの）で使えるようになります。')} /> : !error && <Loading>{t('読み込んでいます…')}</Loading>}
        </Card>
      ) : hold.list.map(h => (
        <HoldTapCard key={h.name} hold={h} min={hold.minMs} max={hold.maxMs}
          onChange={async p => { try { const next = await setHoldTap(holdTap, h.name, p); setHold(next); const now = next.list.find(x => x.name === h.name)?.current; runtime.change('holdTap', h.name, h.current, now); if (now) undoable(applyHold(h.name), h.current, now); } catch (e) { setError((e as Error).message); } }}
          onReset={async () => { try { const next = await resetHoldTap(holdTap, h.name); setHold(next); const now = next.list.find(x => x.name === h.name)?.current; runtime.change('holdTap', h.name, h.current, now); if (now) undoable(applyHold(h.name), h.current, now); } catch (e) { setError((e as Error).message); } }} />
      ))}
      <Card title={t('同時押し（コンボ）')} sub={t('コンボごとの設定がないものに使います')}>
        {blocked ? <Muted>{blocked}</Muted> : !combo ? <NeedsFw feature="combo" what={t('この FW では変えられません。')} fallback={t('この FW では変えられません（runtime-combo が必要です）。')} /> : comboMs === null ? !error && <Loading>{t('読み込んでいます…')}</Loading> : (
          <Slider label={t('同時押しの判定時間')} value={comboMs} min={10} max={200} initial={50} zones={[t('同時押し'), t('別々のキー')]}
            onCommit={async v => { const was = comboMs; try { await setComboTimeout(combo, v); runtime.change('combo', 'timeout', was, v); setComboMs(v);
              undoable(async (ms: number) => { await setComboTimeout(combo, ms); runtime.change('combo', 'timeout', ms, ms); setComboMs(ms); runtime.reload(); }, was ?? v, v); } catch (e) { setError((e as Error).message); } }} />
        )}
        <Muted>{t('この時間の中で押されたキーを、同時に押したとみなします。長くすると速く打ったときに誤ってコンボになりやすくなります。')}</Muted>
      </Card>
      <Card title={t('続けて押す（タップダンス）')}>
        {blocked ? <Muted>{blocked}</Muted> : !tapdance ? <NeedsFw feature="tapdance" what={t('この FW では変えられません。')} fallback={t('この FW では変えられません（runtime-tapdance が必要です）。')} /> : tapMs === null ? !error && <Loading>{t('読み込んでいます…')}</Loading> : (
          <Slider label={t('続けて押す間隔')} value={tapMs} min={50} max={600} initial={200} zones={[t('2 回目と数える'), t('別々に押した')]}
            onCommit={async v => { const was = tapMs; try { await setTapInterval(tapdance, v); runtime.change('tapdance', 'interval', was, v); setTapMs(v);
              undoable(async (ms: number) => { await setTapInterval(tapdance, ms); runtime.change('tapdance', 'interval', ms, ms); setTapMs(ms); runtime.reload(); }, was ?? v, v); } catch (e) { setError((e as Error).message); } }} />
        )}
        <Muted>{t('この間隔の中で押すと「2 回」「3 回」と数えます。')}</Muted>
      </Card>
      <section className="flex flex-col gap-2.5 surface rounded-lg border border-line bg-panel px-4 py-5 sm:px-7 sm:py-6">
        <label htmlFor="try" className="text-sm font-bold">{t('試し打ち')}</label>
        <input id="try" placeholder={t`ここに打って確かめる（例：F を長押しして ${modName('gui')} になるか）`} className="rounded-md border border-line bg-ground px-3 py-2.5" />
      </section>
    </div>
  );
}

/** What a hold-tap is called on screen: the standard ones by what they do, others by their name in the keymap. */
const holdTapTitle = (name: string) => ({mod_tap: t('長押しで別のキー（&mt）'), layer_tap: t('長押しでレイヤー（&lt）')} as Record<string, string>)[name] ?? name;
const flavors = () => [
  [0, t('長押し優先'), t('判定時間を過ぎるか、ほかのキーを押したら長押し（hold-preferred）')],
  [1, t('バランス'), t('判定時間を過ぎるか、ほかのキーを押して離したら長押し（balanced）')],
  [2, t('短押し優先'), t('判定時間を過ぎたときだけ長押し（tap-preferred）')],
  [3, t('ほかのキーで長押し'), t('ほかのキーを押したときだけ長押し。時間では決めない（tap-unless-interrupted）')],
] as const;

/** One hold-tap: its tapping term, then the details (flavor, quick tap…). Each change is sent at once. */
function HoldTapCard({hold, min, max, onChange, onReset}: {hold: HoldTap; min: number; max: number; onChange: (p: HoldTapParams) => void; onReset: () => void}) {
  const c = hold.current, d = hold.defaults, set = (x: Partial<HoldTapParams>) => onChange({...c, ...x});
  const changed = JSON.stringify(c) !== JSON.stringify(d);
  const ms = (label: string, sub: string, key: 'quickTapMs' | 'requirePriorIdleMs') => (
    // The description always on its own line under the field (it wrapped or not depending on its length).
    <label className="flex flex-col gap-1 text-[13px]">
      <span className="flex flex-wrap items-center gap-2.5">{label}
        {/* ZMK uses -1 for "off"; the field shows it as 0 and sends 0 back as -1. */}
        <input type="number" min={0} max={max} defaultValue={Math.max(0, c[key])} key={c[key]} className="w-[72px] rounded-md border border-line bg-panel px-2 py-1 text-right"
          onBlur={e => { const n = Math.min(max, Math.max(0, Math.round(Number(e.target.value) || 0))), v = n === 0 ? -1 : n; if (v !== c[key] && !(v === -1 && c[key] <= 0)) set({[key]: v}); }} /> ms
      </span>
      <span className="text-help text-muted">{sub}{d[key] > 0 ? t`（FW の値：${d[key]} ms）` : t('（FW の値：使わない）')}</span>
    </label>
  );
  const flag = (label: string, sub: string, key: 'retroTap' | 'holdWhileUndecided' | 'holdWhileUndecidedLinger' | 'holdTriggerOnRelease') => (
    <label className="flex items-start gap-2 text-[13px]"><Checkbox className="mt-0.5" checked={c[key]} onCheckedChange={v => set({[key]: v === true})} />
      <span className="flex flex-col"><span>{label}</span><span className="text-help text-muted">{sub}</span></span></label>
  );
  return (
    <Card title={t('長押し')} sub={holdTapTitle(hold.name)}>
      <Slider label={t`${holdTapTitle(hold.name)}の判定時間`} value={c.tappingTermMs} min={Math.max(min, 100)} max={Math.min(max, 1000)} initial={d.tappingTermMs}
        onCommit={v => set({tappingTermMs: v})} zones={[t('文字'), hold.name === 'layer_tap' ? t('レイヤー') : t('修飾キー・レイヤー')]} />
      <details className="text-[13px]" open={changed && JSON.stringify({...c, tappingTermMs: 0}) !== JSON.stringify({...d, tappingTermMs: 0})}>
        <summary className="cursor-pointer text-muted">{t('細かい設定（判定の仕方など）')}</summary>
        {/* Three groups with room between them: how it decides / times / switches. */}
        <div className="flex flex-col gap-5 pt-3.5 pl-4 [&>*+*]:border-t [&>*+*]:border-line [&>*+*]:pt-5">
          <RadioGroup className="flex flex-col gap-2" value={String(c.flavor)} onValueChange={v => set({flavor: Number(v) as typeof c.flavor})} aria-label={t('判定の仕方')}>
            <span>{t('判定の仕方')}<span className="ml-2 text-help text-muted">{t`FW の値：${flavors()[d.flavor]?.[1] ?? ''}`}</span></span>
            {flavors().map(([v, label, sub]) => (
              <label key={v} className="flex items-start gap-2"><RadioGroupItem className="mt-0.5" value={String(v)} />
                <span className="flex flex-col"><span>{label}</span><span className="text-help text-muted">{sub}</span></span></label>
            ))}
          </RadioGroup>
          <div className="flex flex-col gap-4">
            {ms(t('2 回目を押し続けて連続入力にする時間'), t('短く押したあと、この時間の中で 2 回目を押し続けると、長押しにならず文字が連続で入ります。0 で使わない（quick-tap-ms）'), 'quickTapMs')}
            {ms(t('直前に打っていた時間'), t('この時間の中でほかのキーを打っていたら、短く押した扱いにします（require-prior-idle-ms）'), 'requirePriorIdleMs')}
          </div>
          <div className="flex flex-col gap-3">
          {flag(t('時間を過ぎても、ほかのキーを押さずに離したら短く押した扱い'), 'retro-tap', 'retroTap')}
          {flag(t('判定が決まるまで、長押しの動作を先に効かせる'), 'hold-while-undecided', 'holdWhileUndecided')}
          {c.holdWhileUndecided && flag(t('短く押した扱いになったあとも、少し長押しの動作を残す'), 'hold-while-undecided-linger', 'holdWhileUndecidedLinger')}
          {flag(t('ほかのキーを離したときに判定する'), t('hold-trigger-on-release（キーの場所の指定は FW の値のまま）'), 'holdTriggerOnRelease')}
          </div>
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={!changed} onClick={onReset} className="rounded-md border border-line bg-panel px-3 py-1.5 text-xs hover:border-text disabled:opacity-40">{t('この長押しをすべて FW の値に戻す')}</button>
        <Muted>{t('短くすると長押しに早くなり、速く打つ人は文字のつもりが修飾キーになりやすくなります。')}</Muted>
      </div>
    </Card>
  );
}

function Card({title, sub, children}: {title: string; sub?: string; children: ReactNode}) {
  return (
    <section className="flex flex-col gap-3.5 surface rounded-lg border border-line bg-panel px-4 py-5 sm:px-7 sm:py-6">
      <div className="flex flex-wrap items-center gap-3"><h2 className="text-base font-bold">{title}</h2>{sub && <span className="text-help text-muted">{sub}</span>}</div>
      {children}
    </section>
  );
}
function Muted({children}: {children: ReactNode}) { return <span className="text-help leading-relaxed text-muted">{children}</span>; }

/** Range + number, sent when the slider is released or the number is entered (not on every step). */
/**
 * A time with its slider. `zones`: what happens when shorter / longer than the time, shown as a bar right
 * under the slider whose boundary moves with the knob.
 */
function Slider({label, value, min, max, initial, onCommit, zones}: {label: string; value: number; min: number; max: number; initial: number; onCommit: (v: number) => void; zones?: [string, string]}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = (x: number) => { const c = Math.min(max, Math.max(min, Math.round(x))); setV(c); if (c !== value) onCommit(c); };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex min-w-40 flex-1 flex-col gap-1.5 sm:min-w-60">
        <input type="range" min={min} max={max} value={v} aria-label={label} className="w-full accent-[var(--text)]"
          onChange={e => setV(Number(e.target.value))} onPointerUp={() => commit(v)} onKeyUp={() => commit(v)} />
        {zones && (() => {
          // Under the knob's centre: the range's thumb (about 16px) travels a little less than the full width.
          const pct = (Math.min(max, Math.max(min, v)) - min) / (max - min) * 100, at = `calc(${pct}% + ${(0.5 - pct / 100) * 16}px)`;
          return (
            // Quiet tints from the app's colours (light and dark): shorter in grey, longer in a hint of the accent.
            <div className="relative h-7 overflow-hidden rounded-md text-xs font-medium whitespace-nowrap text-text" aria-hidden="true">
              <div className="absolute inset-y-0 left-0 flex items-center overflow-hidden bg-[color-mix(in_srgb,var(--text)_14%,transparent)] pl-3" style={{width: at}}>{zones[0]}</div>
              <div className="absolute inset-y-0 right-0 flex items-center overflow-hidden border-l-2 border-text bg-[color-mix(in_srgb,var(--accent-text)_24%,transparent)] pl-3" style={{left: at}}>{zones[1]}</div>
            </div>
          );
        })()}
      </div>
      {/* The number and its unit stay together when the row wraps. */}
      <span className="flex items-center gap-2">
        <input type="number" min={min} max={max} value={v} aria-label={`${label}（ms）`} className="w-[72px] rounded-md border border-line bg-panel px-2.5 py-1.5 text-right"
          onChange={e => setV(Number(e.target.value))} onBlur={() => commit(v)} onKeyDown={e => { if (e.key === 'Enter') commit(v); }} />
        <span className="text-[13px]">ms</span>
      </span>
      <button className="rounded-md border border-line bg-panel px-3 py-1.5 text-xs hover:border-text" onClick={() => commit(initial)}>{t`初期値（${initial} ms）に戻す`}</button>
    </div>
  );
}
