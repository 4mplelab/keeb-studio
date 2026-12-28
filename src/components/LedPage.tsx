import {useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode} from 'react';
import {Loading} from './ui/loading';
import type {Runtime} from '../lib/use-runtime';
import {BASIC_COLORS, fromCss, mergeLed, onOff, previewLed, readLed, setLed, toCss, type LedConfig, type LedPreview, type LedState} from '../lib/status-led';
import {t} from '../lib/i18n';
import {NeedsFw} from './FwSince';
import {undoable} from '../lib/history';
import {Card, Choice, Muted} from './SettingsPages';
import {RadioGroup, RadioGroupCard} from './ui/radio-group';
import {Popover, PopoverContent, PopoverTrigger} from './ui/popover';
import {Switch} from './ui/switch';
import {Info} from './ui/info';

/**
 * LED (screen design): what the keyboard's LED shows and in which colors. Changes go to the keyboard at once
 * (both halves: the right one sends them to the left) and are kept with the save bar.
 * Needs 4mplelab/zmk-vfx-status-led in the firmware.
 */
export function LedPage({runtime, locked, layerNames}: {runtime: Runtime; locked: boolean; layerNames: string[]}) {
  const client = runtime.clients.statusLed;
  const [led, setLedState] = useState<LedState | null>(null);
  const setState = (s: LedState) => setLedState(prev => mergeLed(prev, s));
  const [error, setError] = useState('');
  // Changes stay on the screen (and in runtime, across pages) until the save bar saves them in one request:
  // sending each click over BLE made quick changes stutter. 「LED で確かめる」 sends them first, unsaved.
  const draftOf = () => (runtime.draft('statusLed') as {set: {config: LedConfig}} | null)?.set.config ?? null;
  const load = useCallback(async () => {
    if (!client) return;
    try {
      const s = await runtime.cached('statusLed:get', () => readLed(client)), d = draftOf();
      setLedState(d ? {...s, current: d} : s); setError('');
    } catch (e) { setError((e as Error).message); }
  }, [client]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!locked) void load(); }, [load, locked, runtime.version]);

  /** Show a value and keep it for the save bar (no request). */
  const apply = (next: LedConfig, before: LedConfig) => {
    setLedState(prev => prev && {...prev, current: next});
    runtime.setDraft('statusLed', {set: {config: next, persist: true}});
    runtime.change('statusLed', 'config', before, next);
  };
  const write = (next: LedConfig) => {
    if (!led) return;
    const before = led.current;
    apply(next, before);
    undoable(async (c: LedConfig) => apply(c, before), before, next);
  };

  const head = (
    <div>
      <h1 className="text-[24px] leading-tight font-bold tracking-[-0.01em]">LED</h1>
      <p className="mt-1.5 text-help leading-relaxed text-muted">{t('キーボードの LED で知らせることと、その色を変えます。')}<br />{t('変更は、画面の上の「保存」でキーボードに送ります。「LED で確かめる」で、保存する前に試せます。')}</p>
    </div>
  );
  if (locked || !client || !led) return (
    <div className="flex max-w-[1200px] flex-col gap-5">{head}
      <Card title="LED">{!locked && !client ? <NeedsFw feature="led" what={t('この FW では変えられません。')} fallback={t('この FW では変えられません。LED を変えられる FW（zmk-vfx-status-led を入れたもの）で使えるようになります。')} />
        : locked || error ? <Muted>{locked ? t('変えるには、キーボード側で Studio のロックを解除してください。') : error}</Muted> : <Loading>{t('読み込んでいます…')}</Loading>}</Card>
    </div>
  );

  const c = led.current, d = led.defaults, info = led.info, set = (x: Partial<LedConfig>) => void write({...c, ...x});
  const swatch = (key: keyof LedConfig, label: string) => <Swatch value={c[key] as number} pwm={info.pwm} label={label} onChange={v => set({[key]: v})} />;
  // The limits stay in order (とても少ない < 少ない < 多い): each one only between its neighbors.
  const limits = (k: 'battery' | 'charge') => {
    const high = k === 'battery' ? c.batteryHigh : c.chargeHigh, low = k === 'battery' ? c.batteryLow : c.chargeLow, crit = k === 'battery' ? c.batteryCritical : c.chargeCritical;
    return {High: [low + 1, 100], Low: [crit + 1, high - 1], Critical: [0, low - 1]} as Record<string, [number, number]>;
  };
  const percent = (key: keyof LedConfig, label: string) => {
    const [, k, level] = /^(battery|charge)(High|Low|Critical)$/.exec(key)!, [min, max] = limits(k as 'battery' | 'charge')[level];
    return <NumberField value={c[key] as number} min={min} max={max} unit="%" label={label} onCommit={v => set({[key]: v})} />;
  };
  const shown = (v: number) => toCss(info.pwm ? v : onOff(v));
  // The keyboard shows the values on the screen (sent unsaved; the save bar keeps or drops them).
  const tryIt = async (what: LedPreview) => {
    try { if (draftOf()) await setLed(client, c); setState(await previewLed(client, what)); } catch (e) { setError((e as Error).message); }
  };
  const layers = Math.min(info.layerCount, Math.max(layerNames.length, 1));
  const layerName = (i: number) => layerNames[i] || t`レイヤー ${i}`;
  const levelKeys = {battery: ['batteryCritical', 'batteryLow', 'batteryHigh'], charge: ['chargeCritical', 'chargeLow', 'chargeHigh']} as const;
  // The levels as one bar (low to high). A level's color and limit open from the bar or the legend under it.
  const bar = (k: 'battery' | 'charge') => {
    const [crit, low, high] = levelKeys[k].map(x => c[x]), pre = k === 'battery' ? '' : t('充電中・');
    const colorKeys = k === 'battery' ? ['batteryColorCritical', 'batteryColorLow', 'batteryColorMedium', 'batteryColorHigh'] as const
      : ['chargeColorCritical', 'chargeColorLow', 'chargeColorMedium', 'chargeColorHigh'] as const;
    const critBelow = k === 'battery' ? crit : crit - 1; // battery: at or below; charging: below
    const span = (a: number, b: number) => (a > b ? '—' : a === b ? `${a}%` : `${a}〜${b}%`);
    const levels: Level[] = [
      {name: t('とても少ない'), range: t`${critBelow}% 以下`, limit: <>{percent(levelKeys[k][0], pre + t('とても少ない'))}{k === 'battery' ? t('以下') : t('未満')}</>},
      {name: t('少ない'), range: span(critBelow + 1, low - 1), limit: <>{percent(levelKeys[k][1], pre + t('少ない'))}{t('未満')}</>},
      {name: t('中くらい'), range: span(low, high - 1)},
      {name: t('多い'), range: t`${high}% 以上`, limit: <>{percent(levelKeys[k][2], pre + t('多い'))}{t('以上')}</>},
    ].map((l, i) => ({...l, value: c[colorKeys[i]]}));
    return (
      <LevelBar marks={[crit, low, high]} handleNames={[t('とても少ない'), t('少ない'), t('多い')]} levels={levels} pwm={info.pwm}
        onCommit={(i, v) => set({[levelKeys[k][i]]: v})} onColor={(i, v) => set({[colorKeys[i]]: v})} />
    );
  };
  const seconds = (key: 'showMs' | 'connShowMs', label: string) => (
    <Row label={label}><NumberSlider value={c[key] / 1000} min={0.5} max={5} step={0.1} unit={t('秒')} label={label} onCommit={v => set({[key]: Math.round(v * 1000)})} /></Row>
  );
  const firstLayerColor = c.layerColors.find((v, i) => i > 0 && v) || 0x0000ff;

  return (
    <div className="flex max-w-[1200px] flex-col gap-5">
      {head}
      {error && <p className="text-sm text-accent-text">{error}</p>}

      <Card title={t('明るさ')}>
        {info.pwm ? <>
          <Row label={t('知らせるとき')} sub={t('電池残量・接続・点滅など')}><NumberSlider value={c.brightness} min={1} max={100} step={1} unit="%" label={t('知らせるときの明るさ')} onCommit={v => set({brightness: v})} /></Row>
          <Row label={<span className="flex items-center gap-1.5">{t('ずっと点けるとき')}<Info label={t('ずっと点けるとき')}>{STEADY_ORDER()}</Info></span>} sub={t('充電中・レイヤー・Caps Lock など。暗めにすると電池が長持ちします')}><NumberSlider value={c.steadyBrightness} min={1} max={100} step={1} unit="%" label={t('ずっと点けるときの明るさ')} onCommit={v => set({steadyBrightness: v})} /></Row>
        </> : <Muted>{t('この LED は明るさを変えられません。8 色で点きます')}</Muted>}
      </Card>

      <Card title={t('電池残量')} info={t('起動したときに出します。使っている間に「とても少ない」まで減ったら、点滅で知らせます。バーのつまみを動かすと、区切りを変えられます。')}>
        {bar('battery')}
        {seconds('showMs', t('起動したときに出す時間'))}
        <TryButton ms={c.showMs} onTry={() => tryIt('battery')} note={t('今の電池残量の色を、左右の LED に出します。')} />
        <Detail title={t('とても少ないときの知らせ方')} plain>
          <Row label={t('点滅の回数')}>
            <NumberSlider value={c.criticalBlinks} min={1} max={10} step={1} unit={t('回')} label={t('点滅の回数')} onCommit={v => set({criticalBlinks: v})} />
          </Row>
          <Row label={t('1 回の点滅の長さ')}>
            <NumberSlider value={c.criticalMs} min={50} max={2000} step={10} unit="ms" label={t('1 回の点滅の長さ')} onCommit={v => set({criticalMs: v})} />
          </Row>
          <Row label={t('くり返し')}>
            <Choice label={t('くり返し')} value={String(c.criticalRepeatMin)} onPick={v => set({criticalRepeatMin: Number(v)})}
              options={[...new Set([0, 1, 3, 5, 10, 30, c.criticalRepeatMin])].sort((a, b) => a - b).map(m => [String(m), m === 0 ? t('しない（減ったときに 1 回だけ）') : t`${m} 分ごと`])} />
          </Row>
          <TryButton ms={c.criticalBlinks * c.criticalMs * 2} onTry={() => tryIt('critical')} note={t('とても少ないときの点滅を、左右の LED に出します。')} />
        </Detail>
      </Card>

      <Card title={t('接続')} info={t('起動したときと、接続先を切り替えたときに出します。左手は、右手とつながっているかを出します。')}>
        <Tiles>
          <Tile label={t('つながっている')}>{swatch('connColorConnected', t('つながっている'))}</Tile>
          <Tile label={t('ペアリングを待っている')} sub={t('まだ登録していない接続先を選んでいるとき')}>{swatch('connColorAdvertising', t('ペアリングを待っている'))}</Tile>
          <Tile label={t('つながっていない')}>{swatch('connColorDisconnected', t('つながっていない'))}</Tile>
          {c.connShowUsb && <Tile label="USB" sub={t('USB で使っているとき')}>{swatch('connColorUsb', 'USB')}</Tile>}
        </Tiles>
        <Toggle checked={c.connShowUsb} onChange={v => set({connShowUsb: v})} label={t('USB で使っているときは別の色にする')} />
        <Toggle checked={c.connProfileBlinks} onChange={v => set({connProfileBlinks: v})} label={t('BLE の接続先の番号を、点滅の回数で出す')} sub={t('接続先 2 なら 2 回。どの接続先につながったかが分かります')} />
        {seconds('connShowMs', t('出す時間'))}
        <TryButton ms={c.connShowMs} onTry={() => tryIt('connection')} note={t('今の接続状態の色を、左右の LED に出します。')} />
      </Card>

      {info.chargeInput && (
        <Card title={t('充電中')} info={t('充電している間、ずっと点けておきます。')}>
          <Modes label={t('充電中')} value={c.chargeMode} onPick={v => set({chargeMode: v})} options={[
            [1, t('電池残量で色を変える'), <Timeline key="1" levels={[shown(c.chargeColorLow), shown(c.chargeColorMedium), shown(c.chargeColorHigh)]} />],
            [2, t('1 色にする'), <Timeline key="2" pulses={[[0, 100]]} color={shown(c.chargeColor)} />],
            [0, t('点けない'), <Timeline key="0" pulses={[]} />],
          ]} />
          {c.chargeMode === 1 && (
            <Detail title={t('電池残量で色を変える')}>
              {bar('charge')}
            </Detail>
          )}
          {c.chargeMode === 2 && (
            <Detail title={t('1 色にする')}>
              <Tiles><Tile label={t('充電中の色')}>{swatch('chargeColor', t('充電中の色'))}</Tile></Tiles>
            </Detail>
          )}
          {info.chargeFull && <Row label={t('充電が終わったとき')} sub={t('USB につないだまま、充電が終わった間。「なし」で点けない')}>{swatch('chargeFullColor', t('充電が終わったとき'))}</Row>}
          <TryButton ms={c.showMs} disabled={c.chargeMode === 0} onTry={() => tryIt('charging')} note={t('充電中の色を、左右の LED に少しの間だけ出します。')} />
        </Card>
      )}

      <Card title={t('レイヤー')} info={t('レイヤーを切り替えると出ます。色を「なし」にしたレイヤーは何も出しません。')}>
        <Modes label={t('レイヤー')} value={c.layerMode} onPick={v => set({layerMode: v})} options={[
          [1, t('ずっと点ける'), <Timeline key="1" pulses={[[0, 100]]} color={shown(firstLayerColor)} />, t('そのレイヤーの間')],
          [2, t('少しだけ点ける'), <Timeline key="2" pulses={[[8, 34]]} color={shown(firstLayerColor)} />, t('切り替えたとき')],
          [3, t('番号の回数だけ点滅'), <Timeline key="3" pulses={[[8, 22], [36, 50]]} color={shown(firstLayerColor)} />, t('レイヤー 2 なら 2 回')],
          [0, t('出さない'), <Timeline key="0" pulses={[]} />],
        ]} />
        {c.layerMode !== 0 && (
          <Detail title={[t('ずっと点ける'), t('少しだけ点ける'), t('番号の回数だけ点滅')][c.layerMode - 1]}>
            {(c.layerMode === 2 || c.layerMode === 3) && (
              <Row label={c.layerMode === 2 ? t('点ける時間') : t('1 回の点滅の長さ')}>
                <NumberSlider value={c.layerShowMs} min={50} max={2000} step={10} unit="ms" label={t('点ける時間')} onCommit={v => set({layerShowMs: v})} />
              </Row>
            )}
            {info.split && <Toggle checked={c.layerPeripheral} onChange={v => set({layerPeripheral: v})} label={t('左手の LED にも出す')}
              sub={t('レイヤーを持っているのは右手なので、切り替えるたびに右手から左手へ知らせます。左手の電池も少し多く使います。')} />}
            <Tiles>
              {Array.from({length: layers}, (_, i) => (
                <Tile key={i} label={<span><span className="mr-2 font-mono text-help text-muted">{i}</span>{layerName(i)}</span>}>
                  <Swatch value={c.layerColors[i] ?? 0} pwm={info.pwm} label={layerName(i)}
                    onChange={v => { const next = Array.from({length: info.layerCount}, (_, j) => c.layerColors[j] ?? 0); next[i] = v; set({layerColors: next}); }} />
                </Tile>
              ))}
            </Tiles>
          </Detail>
        )}
      </Card>

      <Card title={t('Caps Lock と Studio')} info={<>{t('その間ずっと点けます。「なし」にすると出しません。右手の LED だけで出します。')}<br />{STEADY_ORDER()}</>}>
        {info.caps && <Row label={t('Caps Lock がオンの間')}>{swatch('capsColor', 'Caps Lock')}</Row>}
        <Row label={t('Studio のロックを解除している間')} sub={t('Keeb Studio で設定を変えられる状態')}>{swatch('studioColor', 'Studio')}</Row>
        {!info.caps && <Muted>{t('Caps Lock は、この FW では分かりません（ZMK_HID_INDICATORS が必要です）。')}</Muted>}
      </Card>

      <Card title={t('キーで出す')}>
        <Muted>{t('キーの割り当てで「そのほかの動作」→「LED」の「電池残量を表示」「接続状態を表示」「残量と接続を表示」を選ぶと、そのキーを押したときに、左右の LED で電池残量や接続状態を知らせます。')}</Muted>
        <Muted>{t('色と出す時間は、上の「電池残量」「接続」のカードの設定を使います。')}<br />{t('「残量と接続を表示」は、起動したときと同じく、電池残量 → 少し消える → 接続状態 の順に出します。')}<br />{t('右手は右手の残量と PC などとの接続、左手は左手の残量と右手とつながっているかを出します。')}</Muted>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <button disabled={JSON.stringify(c) === JSON.stringify(d)} className="rounded-md border border-line bg-panel px-3 py-1.5 text-xs hover:border-text disabled:opacity-40"
          onClick={() => write(d)}>
          {t('LED の設定をすべて FW の値に戻す')}</button>
      </div>
    </div>
  );
}

/**
 * A setting: its name in a column of fixed width, what to set right after it (not at the far side, where the
 * eye loses the line); the description under the name. One under the other on a phone.
 */
function Row({label, sub, children}: {label: ReactNode; sub?: ReactNode; children?: ReactNode}) {
  return (
    <div className="grid grid-cols-[200px_minmax(0,1fr)] items-center gap-x-5 gap-y-1.5 text-[13px] max-sm:grid-cols-1">
      <span className="flex flex-col gap-0.5"><span>{label}</span>{sub && <span className="flex flex-wrap items-center gap-1.5 text-help text-muted">{sub}</span>}</span>
      {children && <span className="flex justify-self-start">{children}</span>}
    </div>
  );
}

/** An on/off setting with a switch (it changes the LED at once). */
function Toggle({checked, onChange, label, sub}: {checked: boolean; onChange: (v: boolean) => void; label: string; sub?: string}) {
  return (
    <label className="flex items-start gap-3 text-[13px]">
      <Switch checked={checked} onCheckedChange={onChange} className="mt-0.5 flex-none" />
      <span className="flex flex-col gap-0.5"><span>{label}</span>{sub && <span className="text-help leading-relaxed text-muted">{sub}</span>}</span>
    </label>
  );
}

/** A list of colors: name and color side by side (as Row); two lists across when the card is wide. */
function Tiles({children}: {children: ReactNode}) {
  return <div className="@container"><div className="grid gap-x-12 gap-y-3 @3xl:grid-cols-2">{children}</div></div>;
}
const Tile = Row;

interface Level {name: string; range: string; limit?: ReactNode; value: number}

/**
 * Battery levels 0–100 % as one bar (critical, low, medium, high) and a legend under it. Pressing a level, on
 * the bar or in the legend, opens its color and limit. The 3 limits are thin handles on the bar (dragged, or
 * moved with the arrow keys), each only between its neighbors; sent when released.
 */
function LevelBar({marks, handleNames, levels, pwm, onCommit, onColor}: {
  marks: [number, number, number]; handleNames: string[]; levels: Level[]; pwm: boolean;
  onCommit: (i: number, v: number) => void; onColor: (i: number, v: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDragState] = useState<{i: number; v: number} | null>(null);
  const [opened, setOpened] = useState<number | null>(null);
  // Also kept in a ref: a fast drag can end before the state is drawn again.
  const dragRef = useRef<{i: number; v: number} | null>(null);
  const setDrag = (d: {i: number; v: number} | null) => { dragRef.current = d; setDragState(d); };
  const m = marks.map((v, i) => (drag?.i === i ? drag.v : v));
  const range = (i: number): [number, number] => (i === 0 ? [0, m[1] - 1] : i === 1 ? [m[0] + 1, m[2] - 1] : [m[1] + 1, 100]);
  const clamp = (i: number, v: number) => { const [lo, hi] = range(i); return Math.min(hi, Math.max(lo, Math.round(v))); };
  const at = (x: number) => { const r = ref.current!.getBoundingClientRect(); return (x - r.left) / r.width * 100; };
  const cuts = [0, ...m, 100], color = (v: number) => (pwm ? v : onOff(v));
  return (
    <div className="flex flex-col gap-2">
      <div ref={ref} className="relative mx-1.5 py-1.5">
        <div className="flex h-3.5 overflow-hidden rounded-full border border-line">
          {levels.map((l, i) => (
            <button key={i} tabIndex={-1} aria-label={l.name} onClick={() => setOpened(i)} className="h-full hover:brightness-110"
              style={{width: `${cuts[i + 1] - cuts[i]}%`, background: color(l.value) === 0 ? NONE_BG : toCss(color(l.value))}} />
          ))}
        </div>
        {m.map((v, i) => (
          <span key={i} role="slider" tabIndex={0} aria-label={handleNames[i]} aria-valuenow={v} aria-valuemin={range(i)[0]} aria-valuemax={range(i)[1]} aria-valuetext={`${v}%`}
            className="group absolute top-0 bottom-0 flex w-3 -translate-x-1/2 cursor-ew-resize touch-none justify-center outline-none"
            style={{left: `${v}%`}}
            onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setDrag({i, v}); }}
            onPointerMove={e => { if (dragRef.current?.i === i) setDrag({i, v: clamp(i, at(e.clientX))}); }}
            onPointerUp={e => { const d = dragRef.current; if (d?.i === i) { const n = clamp(i, at(e.clientX)); if (n !== marks[i]) onCommit(i, n); } setDrag(null); }}
            onPointerCancel={() => setDrag(null)}
            onKeyDown={e => { const d = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : 0; if (!d) return; e.preventDefault(); const n = clamp(i, v + d); if (n !== v) onCommit(i, n); }}>
            {/* A thin line; thicker while pointed at, dragged or focused. */}
            <span className={`w-0.5 rounded-full bg-panel ring-1 ring-text/40 transition-[width] group-hover:w-1 group-hover:ring-text group-focus-visible:w-1 group-focus-visible:ring-text ${drag?.i === i ? 'w-1 ring-text' : ''}`} />
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-1 gap-y-1">
        {levels.map((l, i) => (
          <Swatch key={i} value={l.value} pwm={pwm} label={l.name} onChange={v => onColor(i, v)} open={opened === i} onOpenChange={o => setOpened(o ? i : null)}
            extra={l.limit} trigger={fill => <>
              <span className="size-3.5 flex-none rounded-[3px] border border-line" style={fill} />
              <span className="text-[13px]">{l.name}</span>
              <span className="font-mono text-help text-muted">{l.range}</span>
            </>} />
        ))}
      </div>
    </div>
  );
}

/** How the LED behaves over time, as a small strip: lit stretches (percent of the width). */
function Timeline({pulses, color, levels}: {pulses?: [number, number][]; color?: string; levels?: string[]}) {
  return (
    <svg viewBox="0 0 100 8" preserveAspectRatio="none" className="h-2 w-full" aria-hidden>
      <rect x="0" y="0" width="100" height="8" rx="4" fill="var(--line)" opacity=".55" />
      {levels
        ? levels.map((l, i) => <rect key={i} x={i * 100 / levels.length} y="0" width={100 / levels.length} height="8" fill={l} />)
        : pulses?.map(([a, b], i) => <rect key={i} x={a} y="0" width={b - a} height="8" rx={b - a >= 100 ? 4 : 1.5} fill={color} />)}
    </svg>
  );
}

/** Ways to show something: cards side by side, each with a strip of how it looks. */
function Modes<T extends number>({label, value, options, onPick}: {label: string; value: T; options: [T, string, ReactNode, string?][]; onPick: (v: T) => void}) {
  return (
    <RadioGroup className={`grid grid-cols-2 gap-2 ${options.length > 3 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`} aria-label={label} value={String(value)}
      onValueChange={v => onPick(Number(v) as T)}>
      {options.map(([v, name, strip, sub]) => {
        const on = v === value;
        return (
          <RadioGroupCard key={v} value={String(v)} className={`relative flex flex-col items-start gap-2.5 rounded-lg border px-3 pt-3 pb-2.5 text-left text-[13px] ${on ? 'border-text bg-ground shadow-[inset_0_0_0_1px_var(--text)]' : 'border-line bg-panel hover:border-text'}`}>
            {strip}
            <span className="flex flex-col gap-0.5"><span className={on ? 'font-medium' : ''}>{name}</span>{sub && <span className="text-help text-muted">{sub}</span>}</span>
            {on && <span className="absolute right-2.5 bottom-3 size-2 rounded-full bg-text" />}
          </RadioGroupCard>
        );
      })}
    </RadioGroup>
  );
}

/** The settings of the chosen way, right under the cards. */
function Detail({title, plain, children}: {title: string; plain?: boolean; children: ReactNode}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-ground px-4 py-3.5">
      <span className={plain ? 'text-[13px] font-medium' : 'text-help text-muted'}>{plain ? title : t`「${title}」の設定`}</span>
      {children}
    </div>
  );
}

/** Show it on the LED once (both halves); the button waits while it is shown. */
function TryButton({ms, disabled, note, onTry}: {ms: number; disabled?: boolean; note: string; onTry: () => Promise<void>}) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button disabled={disabled || busy} onClick={async () => { setBusy(true); await onTry(); setTimeout(() => setBusy(false), ms + 300); }}
        className="flex items-center gap-1.5 rounded-md border border-line bg-panel px-3 py-1.5 text-xs hover:border-text disabled:opacity-40">
        <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" aria-hidden><path d="M8 5.14v13.72L19 12z" /></svg>
        {busy ? t('LED に出しています…') : t('LED で確かめる')}
      </button>
      <span className="text-help text-muted">{note}</span>
    </div>
  );
}

/** Which color is kept on when several are on at once. */
const STEADY_ORDER = () => t('ずっと点ける色が重なったときは、Studio のロック解除中 ＞ Caps Lock ＞ 充電中 ＞ 充電完了 ＞ レイヤー の順で、いちばん左の 1 つを出します。');

const COLOR_NAMES = (): Record<number, string> => ({0xff0000: t('赤'), 0x00ff00: t('緑'), 0x0000ff: t('青'), 0xffff00: t('黄'), 0x00ffff: t('水色'), 0xff00ff: t('紫'), 0xffffff: t('白'), 0x4000ff: t('藍'), 0: t('なし')});
const NONE_BG = 'repeating-linear-gradient(135deg, transparent 0 4px, var(--line) 4px 5px)';

/**
 * A color: the current one as a small button; the choices open from it. On an on/off LED the 8 colors it
 * shows (a color it cannot show is drawn as the LED shows it); on a PWM LED also any color (the browser's picker).
 */
export function Swatch({value, pwm, label, onChange, open: openProp, onOpenChange, trigger, extra}: {
  value: number; pwm: boolean; label: string; onChange: (v: number) => void;
  /** Opened from elsewhere too (a level from the bar). */ open?: boolean; onOpenChange?: (o: boolean) => void;
  /** Drawn instead of the color button. */ trigger?: (fill: CSSProperties) => ReactNode;
  /** Above the colors (a level's limit). */ extra?: ReactNode;
}) {
  const [openSelf, setOpenSelf] = useState(false);
  const open = openProp ?? openSelf, setOpen = onOpenChange ?? setOpenSelf;
  const shown = pwm ? value : onOff(value), names = COLOR_NAMES(), name = names[shown] ?? toCss(shown).toUpperCase();
  const fill = (v: number): CSSProperties => (v === 0 ? {background: NONE_BG} : {background: toCss(v)});
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {trigger
        ? <PopoverTrigger aria-label={t`${label}の色：${name}`} className="flex items-center gap-2 rounded-md border border-transparent px-2 py-1 text-left text-xs hover:bg-ground data-[state=open]:border-line data-[state=open]:bg-ground">{trigger(fill(shown))}</PopoverTrigger>
        : <PopoverTrigger aria-label={t`${label}の色：${name}`} className="flex flex-none items-center gap-2 rounded-md border border-line bg-panel py-1 pr-2.5 pl-1 text-xs hover:border-text data-[state=open]:border-text">
            <span className="size-6 rounded-[5px] border border-line" style={fill(shown)} />
            <span className="min-w-[52px] text-left">{name}</span>
          </PopoverTrigger>}
      <PopoverContent className="flex w-auto flex-col gap-3">
        <span className="text-help text-muted">{t`${label}の色`}</span>
        {extra && <span className="flex flex-wrap items-center gap-1 border-b border-line pb-3 text-[13px]">{extra}</span>}
        <div className="grid grid-cols-4 gap-2" role="group" aria-label={label}>
          {BASIC_COLORS.map(v => (
            <button key={v} aria-pressed={shown === v} onClick={() => { onChange(v); setOpen(false); }}
              className={`flex flex-col items-center gap-1 rounded-md px-1.5 py-1.5 text-help hover:bg-ground ${shown === v ? 'bg-ground' : ''}`}>
              <span className={`size-7 rounded-md border ${shown === v ? 'border-text ring-2 ring-text/30' : 'border-line'}`} style={fill(v)} />
              {names[v]}
            </button>
          ))}
        </div>
        {pwm && (
          <label className="flex items-center gap-2 border-t border-line pt-3 text-xs">
            <span className="relative size-7 overflow-hidden rounded-md border border-line" style={{background: BASIC_COLORS.includes(value as never) ? 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' : toCss(value)}}>
              <input type="color" value={toCss(value)} aria-label={t`${label}（ほかの色）`} className="absolute inset-0 cursor-pointer opacity-0" onChange={e => onChange(fromCss(e.target.value))} />
            </span>
            {t('ほかの色を選ぶ')}
            {!BASIC_COLORS.includes(value as never) && <span className="ml-auto font-mono text-help text-muted">{toCss(value).toUpperCase()}</span>}
          </label>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** A number kept between min and max: a value outside is not sent, the field goes back and says the range. */
function NumberField({value, min, max, unit, label, onCommit}: {value: number; min: number; max: number; unit: string; label: string; onCommit: (v: number) => void}) {
  const [text, setText] = useState(String(value)), [bad, setBad] = useState(false);
  useEffect(() => setText(String(value)), [value]);
  useEffect(() => { if (!bad) return; const id = setTimeout(() => setBad(false), 4000); return () => clearTimeout(id); }, [bad]);
  const commit = () => {
    const v = Math.round(Number(text));
    if (text.trim() === '' || !Number.isFinite(v) || v < min || v > max) { setText(String(value)); setBad(text !== String(value)); return; }
    setBad(false); if (v !== value) onCommit(v);
  };
  return (
    // contents: the message is a line of its own under the setting (the parent wraps).
    <span className="contents">
      <input type="number" min={min} max={max} value={text} aria-label={label} aria-invalid={bad}
        className={`w-[56px] rounded-md border bg-panel px-1.5 py-0.5 text-right text-[13px] text-text ${bad ? 'border-accent-text' : 'border-line'}`}
        onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />{unit}
      {bad && <span role="alert" className="order-last basis-full text-accent-text">{t`${min}〜${max}% で入れてください`}</span>}
    </span>
  );
}

/** Range + number, sent when the slider is released or the number is entered. */
function NumberSlider({value, min, max, step, unit, label, disabled, onCommit}: {value: number; min: number; max: number; step: number; unit: string; label: string; disabled?: boolean; onCommit: (v: number) => void}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = (x: number) => { const n = Math.min(max, Math.max(min, Math.round(x / step) * step)); const r = Number(n.toFixed(2)); setV(r); if (r !== value) onCommit(r); };
  return (
    <span className="flex min-w-60 flex-1 items-center gap-3 sm:max-w-[420px]">
      <input type="range" min={min} max={max} step={step} value={v} disabled={disabled} aria-label={label} className="min-w-0 flex-1 accent-[var(--text)] disabled:opacity-40"
        onChange={e => setV(Number(e.target.value))} onPointerUp={() => commit(v)} onKeyUp={() => commit(v)} />
      <span className="flex items-center gap-1.5">
        <input type="number" min={min} max={max} step={step} value={v} disabled={disabled} aria-label={`${label}（${unit}）`} className="w-[64px] rounded-md border border-line bg-panel px-2 py-1 text-right disabled:opacity-40"
          onChange={e => setV(Number(e.target.value))} onBlur={() => commit(v)} onKeyDown={e => { if (e.key === 'Enter') commit(v); }} />
        <span className="text-[13px]">{unit}</span>
      </span>
    </span>
  );
}
