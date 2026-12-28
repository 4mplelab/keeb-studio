import {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {Loading, Waiting} from './ui/loading';
import {GlyphText} from './GlyphText';
import {createPortal} from 'react-dom';
import type {Snapshot} from '@4mplelab/keebline';
import type {ZmkBehavior, ZmkBinding} from '@4mplelab/keebline-zmk';
import {keyPlace} from '../lib/key-place';
import type {Notation} from '../lib/roles';
import type {Runtime} from '../lib/use-runtime';
import {
  comboProblems, createMacro, setMacroTapMs, createTapDance, deleteCombo, deleteMacro, deleteTapDance, macroActions, macroBytes, nameCombo, packText, readCombos, readComboSettings,
  heldAtEnd, readMacro, readMacros, readTapDances, renameMacro, renameTapDance, setTap, unpackText, writeCombo, writeMacroSteps,
  type Combo, type ComboSettings, type MacroLimits, type MacroStep, type MacroSummary, type TapDance, type TapDanceLimits,
} from '../lib/runtime-behaviors';
import {KeyEditor} from './KeyEditor';
import {duplicateOf, runtimeEntryKind} from '../lib/runtime-behaviors';
import {EDIT_KEYBOARD_AREA, KeymapView, PAGE_TITLE_ROW, type Tile} from './KeymapView';
import type {Decoration} from '../lib/modules-view';
import {LayerBar} from './LayerBar';
import {t} from '../lib/i18n';
import {COMBO_NAME_MAX_BYTES, COMBO_NAME_MAX_CHARS, MACRO_MAX_ACTIONS, nameBytes, tooLong} from '../lib/name-limits';
import {NeedsFw} from './FwSince';
import type {FwFeature} from '../lib/fw-since';
import {useAsk} from './Dialog';
import {Checkbox} from './ui/checkbox';
import {Tip} from './ui/tooltip';
import {mdiPencilOutline, mdiTrashCanOutline} from '@mdi/js';
import {history, undoable} from '../lib/history';

interface Props {
  snapshot: Snapshot; hidden: Set<number>; layers: {id: number; name: string}[]; behaviors: ZmkBehavior[]; notation: Notation;
  runtime: Runtime; demo: boolean; locked: boolean;
  /** The keymap is still being read (what, to show): nothing here can be changed yet. */
  waiting?: string | null;
  /** The window is tall enough: only what is under the tabs scrolls. */
  pinned?: boolean;
  label: (b: ZmkBinding) => string; code: (b: ZmkBinding) => string;
  entries?: {macro: Map<number, string>; tapdance: Map<number, string>};
  /** How the keymap page draws the keyboard (modules, colours), so the keyboard here looks the same. */
  /** Drawn the same as on キーマップ: module tiles and decorations, colours, side touches. */
  view?: {tiles?: Tile[]; colors?: {case?: string; caps?: string}; outside?: Set<number>; decorations?: Decoration[]};
  bindingAt: (layerId: number, position: number) => ZmkBinding | undefined; applyKey: (layerId: number, position: number, b: ZmkBinding) => void;
  /** Several keys as one step (one undo). */
  applyKeys: (writes: {layerId: number; position: number; binding: ZmkBinding}[]) => void;
  /** The key as last saved, when it has been changed since (undefined: not changed). */
  savedAt: (layerId: number, position: number) => ZmkBinding | undefined;
  /** Opened from a key on キーマップ: this tab, with this macro / tap dance chosen (null: none) and the layer that key is on. Cleared with onOpened. */
  open?: {tab: 'macro' | 'tapdance'; pick: number | null; layer: number} | null; onOpened?: () => void;
  /** Opens 判定時間 (the tap dances' interval is set there). */
  onTiming?: () => void;
}
/** The macro / tap dance to choose once the list is read, and the layer to show (opened from キーマップ). */
type Want = {want: {pick: number | null; layer: number} | null; onWanted: () => void};
type Tab = 'combo' | 'macro' | 'tapdance';

/** コンボ・マクロ (screen design): tabs for combos, macros and tap dances. */
export function ComboPage(p: Props) {
  const [tab, setTab] = useState<Tab>('combo');
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const [counts, setCounts] = useState<Record<Tab, number | null>>({combo: null, macro: null, tapdance: null});
  const count = useCallback((t: Tab, n: number) => setCounts(c => (c[t] === n ? c : {...c, [t]: n})), []);
  const [want, setWant] = useState<Want['want']>(null);
  useEffect(() => { if (!p.open) return; setTab(p.open.tab); setWant({pick: p.open.pick, layer: p.open.layer}); p.onOpened?.(); }, [p.open]); // eslint-disable-line react-hooks/exhaustive-deps
  const wanted = useCallback(() => setWant(null), []);
  const blocked = p.demo ? t('デモでは使えません。キーボードにつなぐと、コンボ・マクロ・タップダンスを作れます。')
    : p.locked ? t('変えるには、キーボード側で Studio のロックを解除してください。') : null;
  return (
    // The keyboard (Stage, from each tab) is drawn right under the title, where the keymap page has it: each
    // tab renders it into the slot above the tabs. When the window is tall enough (pinned), only what is
    // under the tabs scrolls; otherwise the whole page does.
    <StageSlot.Provider value={slot}>
    <div className={`flex flex-col gap-5 ${p.pinned ? 'h-full min-h-0' : ''}`}>
      <div className={PAGE_TITLE_ROW}><h1 className="text-[24px] leading-tight font-bold tracking-[-0.01em]">{t('コンボ・マクロ')}</h1></div>
      <div ref={setSlot} className="shrink-0 empty:hidden" />
      <div className="flex shrink-0 gap-7 border-b border-line" role="tablist">
        {([['combo', t('コンボ')], ['macro', t('マクロ')], ['tapdance', t('タップダンス')]] as const).map(([id, name]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-0.5 pb-3 text-[15px] ${tab === id ? 'border-text font-bold' : 'border-transparent text-muted hover:text-text'}`}>
            {name} {counts[id] !== null && <span className="text-help font-normal text-muted">{counts[id]}</span>}
          </button>
        ))}
      </div>
      {/* (While the keymap is read the text is over the keyboard; what is under the tabs is only faint.) */}
      <div inert={!!p.waiting && !blocked} className={`flex flex-col gap-5 transition-opacity duration-200 ${p.waiting && !blocked ? 'opacity-40' : ''} ${p.pinned ? '-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-8' : ''}`}>
        {blocked ? <><Stage {...p} hint={blocked} /><p className="text-sm text-muted">{blocked}</p></>
          : tab === 'combo' ? <Combos {...p} onCount={n => count('combo', n)} />
          : tab === 'macro' ? <Macros {...p} onCount={n => count('macro', n)} want={want} onWanted={wanted} />
          : <TapDances {...p} onCount={n => count('tapdance', n)} want={want} onWanted={wanted} />}
      </div>
    </div>
    </StageSlot.Provider>
  );
}

// ---------------- combos ----------------
function Combos(p: Props & {onCount: (n: number) => void}) {
  const ask = useAsk();
  const client = p.runtime.clients.combo;
  const [state, setState] = useState<{settings: ComboSettings; list: Combo[]} | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [viewLayer, setViewLayer] = useState(0);
  // What the keyboard has now, per combo (the list on screen can hold one being made, not sent yet).
  const onKeyboard = useRef(new Map<number, Combo>());
  const load = useCallback(async () => {
    if (!client) return;
    try {
      const read = await p.runtime.cached('combo:all', async () => { const settings = await readComboSettings(client); return {settings, list: await readCombos(client, settings.maxCombo)}; });
      onKeyboard.current = new Map(read.list.map(c => [c.index, c])); setState(read); setError('');
    }
    catch (e) { setError((e as Error).message); }
  }, [client]);
  useEffect(() => { void load(); }, [load, p.runtime.version]);
  useEffect(() => { if (state) p.onCount(state.list.length); }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!client) return <><Stage {...p} /><Unsupported what={t('コンボ')} module="runtime-combo" feature="combo" /></>;
  if (!state) return error ? <><Stage {...p} /><p className="text-sm text-muted">{error}</p></> : <Stage {...p} waiting={p.waiting ?? t('コンボを読み込んでいます…')} hint={'\u00a0'} />;
  const current = state.list.find(c => c.index === pick) ?? null;
  const free = state.settings.maxCombo - state.list.length;
  const tap = (pos: number) => p.snapshot.layers[0]?.legends?.[pos]?.tap ?? p.snapshot.layers[0]?.labels[pos] ?? String(pos);
  /** Plain text (Esc rather than its icon), for the list's sentences and tooltips. */
  const tapText = (pos: number) => { const l = p.snapshot.layers[0], g = l?.legends?.[pos]; return (g as {title?: string} | undefined)?.title || (g?.tap && !g.tap.includes('$$') ? g.tap : l?.labels[pos]) || String(pos); };
  // 元に戻す・やり直す: write a combo back (null: remove it), then the pages read again.
  const applyCombo = (index: number) => async (c: Combo | null) => {
    if (c) await writeCombo(client, c); else await deleteCombo(client, index);
    p.runtime.change('combo', String(index), onKeyboard.current.get(index) ?? null, c);
    if (c) onKeyboard.current.set(index, c); else onKeyboard.current.delete(index);
    p.runtime.reload();
  };
  const update = async (next: Combo) => {
    setState(s => s && {...s, list: s.list.map(c => (c.index === next.index ? next : c))});
    if (comboProblems(next, state.list).some(x => x !== duplicateOf(next, state.list))) return; // incomplete: kept on screen until it can work
    setBusy(true);
    const was = onKeyboard.current.get(next.index) ?? null;
    try { await writeCombo(client, next); p.runtime.change('combo', String(next.index), was, next); onKeyboard.current.set(next.index, next); undoable(applyCombo(next.index), was, next); setError(''); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const add = () => {
    const used = new Set(state.list.map(c => c.index));
    const index = Array.from({length: state.settings.maxCombo}, (_, i) => i).find(i => !used.has(i));
    if (index === undefined) return;
    const kp = p.behaviors.find(b => b.alias === 'kp');
    const fresh: Combo = {index, name: '', keys: [], binding: {behaviorId: kp?.id ?? 0, param1: 0x70004, param2: 0}, layerMask: 0, enabled: true, timeoutMs: 0, requirePriorIdleMs: 0, slowRelease: 0, source: 3};
    setState(s => s && {...s, list: [...s.list, fresh]}); setPick(index);
  };
  const rename = async (c: Combo) => {
    const name = await ask.prompt({title: t('コンボの名前'), value: c.name, ok: t('名前を付ける'), maxLength: COMBO_NAME_MAX_CHARS}); if (name === null) return;
    if (nameBytes(name) > COMBO_NAME_MAX_BYTES) { setError(tooLong(COMBO_NAME_MAX_BYTES, COMBO_NAME_MAX_CHARS)); return; }
    try { await nameCombo(client, c.index, name.slice(0, 32)); const was = onKeyboard.current.get(c.index) ?? null, now = {...c, name: name.slice(0, 32)}; p.runtime.change('combo', String(c.index), was, now); onKeyboard.current.set(c.index, now); undoable(applyCombo(c.index), was, now); await load(); } catch (e) { setError((e as Error).message); }
  };
  const remove = async (c: Combo) => {
    if (!(await ask.confirm({title: t('このコンボを削除しますか？'), body: t`${describe(c)}\n保存するまでは「破棄」で戻せます。`, ok: t('削除する'), danger: true}))) return;
    try { if (c.keys.length >= 2) { const was = onKeyboard.current.get(c.index) ?? null; await deleteCombo(client, c.index); p.runtime.change('combo', String(c.index), was, null); onKeyboard.current.delete(c.index); undoable(applyCombo(c.index), was, null); } setState(s => s && {...s, list: s.list.filter(x => x.index !== c.index)}); setPick(null); }
    catch (e) { setError((e as Error).message); }
  };
  const describe = (c: Combo) => t`${c.keys.map(tapText).join(' ＋ ') || t('（キー未選択）')} → ${p.label(c.binding)}`;
  const layerText = (m: number) => (!m ? t('すべて') : p.layers.map((l, i) => ((m >>> l.id) & 1 ? String(i) : '')).filter(Boolean).join(t('・')));
  return (
    <>
      <Stage {...p} layer={viewLayer} onLayer={setViewLayer} marked={current ? new Set(current.keys) : undefined}
        combos={current ? undefined : state.list.filter(c => c.enabled && c.keys.length >= 2).map(c => ({keys: c.keys, label: p.label(c.binding), full: describe(c)}))}
        onSelect={current ? pos => void update({...current, keys: current.keys.includes(pos) ? current.keys.filter(k => k !== pos) : [...current.keys, pos].slice(0, 4)}) : undefined}
        hint={current ? t('図のキーを押して、同時に押すキーを選びます（2〜4 個。もう一度押すと外れます）。') : t('一覧からコンボを選ぶか追加すると、図のキーで組み合わせを選べます。')} />
      <p className="text-help leading-relaxed text-muted">{t('決まったキーを同時に押すと、別のキーになります。')}<br />{t('一覧から選ぶか、追加します。')}</p>
      {error && <p className="text-sm text-accent-text">{error}</p>}
      <div className="flex flex-wrap items-start gap-6">
        <List>
          {state.list.map(c => (
            <Row key={c.index} on={c.index === pick} onClick={() => setPick(c.index)}>
              <span className="flex gap-1">{c.keys.map(k => <Cap key={k}><GlyphText text={tap(k)} /></Cap>)}</span>
              <span className="text-[#9A9A9A]">→</span>
              <Cap accent>{p.label(c.binding)}</Cap>
              <span className="ml-auto text-help text-muted">{layerText(c.layerMask)}</span>
            </Row>
          ))}
          <div className="flex items-center justify-center gap-1.5">
            <Row add onClick={add} disabled={free <= 0}>{t`＋ コンボを追加（あと ${Math.max(0, free)} 個）`}</Row>
            <Info text={t`コンボは最大 ${state.settings.maxCombo} 個です。FW の設定（CONFIG_ZMK_RUNTIME_COMBO_MAX_COMBOS）を変えてビルドし直すと増やせます。数は FW を作るときに決まるので、アプリからは増やせません。`} />
          </div>
        </List>
        <Detail>
          {!current ? <p className="text-sm text-muted">{t('一覧からコンボを選んでください。')}</p> : <>
            <Head actions={<>{busy && <span className="text-help text-muted">{t('送信中…')}</span>}<TrashBtn onClick={() => void remove(current)} label={t('このコンボを削除')} /></>}>
              <h2 className="text-[17px] font-bold">{current.keys.length ? t`${current.keys.map(tap).join(' ＋ ')} を同時に押す → ${p.label(current.binding)}` : t('新しいコンボ')}</h2>
              <span className="flex items-baseline gap-2.5">
                {current.name && <span className="text-help text-muted">{current.name}</span>}
                <PencilBtn label={current.name ? t('名前を変える') : t('名前を付ける')} onClick={() => void rename(current)} />
              </span>
            </Head>
            <Field label={t('同時に押すキー')}>
              <span className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted">
                {current.keys.length ? current.keys.map(k => <Cap key={k}><GlyphText text={tap(k)} /></Cap>) : t('（まだありません）')}
                <span className="ml-1">{t('上の図のキーを押して選びます。')}</span>
              </span>
            </Field>
            {comboProblems(current, state.list).map(x => <p key={x} className="text-sm text-accent-text">{x}</p>)}
            <Field label={t('押したときの動作（キーマップと同じ選び方）')}>
              <KeyEditor title="" place="" code={p.code(current.binding)} binding={current.binding} behaviors={p.behaviors} layers={p.layers} notation={p.notation} entries={p.entries} compact
                onChange={b => void update({...current, binding: b})} onClose={() => setPick(null)} />
            </Field>
            <Field label={t('使うレイヤー')}>
              <div className="flex flex-wrap gap-1.5">
                <Pill on={!current.layerMask} onClick={() => void update({...current, layerMask: 0})}>{t('すべて')}</Pill>
                {p.layers.map((l, i) => {
                  const on = !!current.layerMask && !!((current.layerMask >>> l.id) & 1);
                  return <Pill key={l.id} on={on} onClick={() => void update({...current, layerMask: (current.layerMask ^ (1 << l.id)) >>> 0})}>{i} {l.name}</Pill>;
                })}
              </div>
            </Field>
            <details className="text-[13px]">
              <summary className="cursor-pointer text-muted">{t('細かい設定（判定時間など）')}</summary>
              <div className="flex flex-col gap-3 pt-3.5 pl-4">
                <label className="flex flex-wrap items-center gap-2.5">{t('同時とみなす時間')}
                  <Num value={current.timeoutMs} min={0} max={2000} onCommit={v => void update({...current, timeoutMs: v})} /> ms
                  <span className="text-help text-muted">{t('（0 で全体の設定：')}{state.settings.timeoutMs} ms）</span></label>
                <label className="flex flex-wrap items-center gap-2.5">{t('直前に何も押していない時間')}
                  <Num value={current.requirePriorIdleMs} min={0} max={2000} onCommit={v => void update({...current, requirePriorIdleMs: v})} /> ms
                  <span className="text-help text-muted">{t('文字を速く打つときの誤判定を防ぐ')}</span></label>
                <label className="flex items-center gap-2"><Checkbox checked={current.slowRelease === 1}
                  onCheckedChange={v => void update({...current, slowRelease: v === true ? 1 : 0})} /> {t('キーをすべて離したときに動作を終える（slow release）')}</label>
              </div>
            </details>
          </>}
        </Detail>
      </div>
    </>
  );
}

// ---------------- macros ----------------
function Macros(p: Props & {onCount: (n: number) => void} & Want) {
  const ask = useAsk();
  const client = p.runtime.clients.macro;
  // total: all on the keyboard, also those deleted until saved (they still take a place)
  const [state, setState] = useState<{macros: MacroSummary[]; limits: MacroLimits; total: number} | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [steps, setSteps] = useState<MacroStep[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    if (!client) return;
    // Macros deleted but not saved yet are not shown (the keyboard deletes them on 「キーボードに保存」).
    try { const read = await p.runtime.cached('macro:list', () => readMacros(client)); setState({...read, total: read.macros.length, macros: read.macros.filter(m => !p.runtime.pending('macro', `delete:${m.slot}`))}); setError(''); } catch (e) { setError((e as Error).message); }
  }, [client]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load, p.runtime.version]);
  useEffect(() => { if (state) p.onCount(state.macros.length); }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setSteps(null);
    if (!client || pick === null) return;
    p.runtime.cached(`macro:${pick}`, () => readMacro(client, pick)).then(m => setSteps(m.steps)).catch(e => setError((e as Error).message));
  }, [client, pick, p.runtime.version]);
  const rmacro = p.behaviors.find(b => runtimeEntryKind(b) === 'rmacro');
  const assign = useAssign(p, rmacro, pick);
  useEffect(() => {
    if (!state || !p.want) return;
    const {pick: want, layer} = p.want;
    if (want !== null && state.macros.some(m => m.slot === want)) setPick(want);
    if (layer < p.layers.length) assign.setLayer(layer);
    p.onWanted();
  }, [state, p.want]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!client) return <><Stage {...p} /><Unsupported what={t('マクロ')} module="runtime-macro" feature="macro" /></>;
  if (!state) return error ? <><Stage {...p} /><p className="text-sm text-muted">{error}</p></> : <Stage {...p} waiting={p.waiting ?? t('マクロを読み込んでいます…')} hint={'\u00a0'} />;
  const current = state.macros.find(m => m.slot === pick) ?? null;
  const size = steps ? macroBytes(steps) : 0, actions = steps ? macroActions(steps) : 0;
  const held = steps ? heldAtEnd(steps) : [];
  const commit = async (next: MacroStep[]) => {
    if (!current) return;
    if (macroBytes(next) > state.limits.maxBytes) { setError(t`マクロが長すぎます（${macroBytes(next)} / ${state.limits.maxBytes} バイト）。手順を減らしてください。`); return; }
    // (The keyboard would refuse it in the words of a full pool, which is not what is wrong.)
    if (macroActions(next) > MACRO_MAX_ACTIONS) { setError(t`1 つのマクロでできる動作は ${MACRO_MAX_ACTIONS} 個までです（これは ${macroActions(next)} 個。文字は 1 文字で 1 個）。手順を減らすか、マクロを分けてください。`); return; }
    setSteps(next);
    const slot = current.slot, before = steps;
    const apply = async (s: MacroStep[] | null) => { if (!s) return; await writeMacroSteps(client, slot, s); p.runtime.change('macro', `${slot}:steps`, s, s); p.runtime.reload(); };
    try { await writeMacroSteps(client, slot, next); }
    catch (e) {
      // The keyboard has part of the new steps now: the steps it had are put back, and shown again.
      // (If that fails as well, the macro is listed as changed, so 破棄 takes it back.)
      if (before) { await writeMacroSteps(client, slot, before).catch(() => p.runtime.mark('macro')); setSteps(before); }
      setError(/pool/i.test((e as Error).message) ? t('マクロ全体の容量がいっぱいです。ほかのマクロを短くするか、削除してください。') : (e as Error).message);
      return;
    }
    p.runtime.change('macro', `${slot}:steps`, steps, next); undoable(apply, before, next, `macro:${slot}`); setError(''); await load();
  };
  const add = async () => {
    try {
      // a deleted one stays on the keyboard until saved, keeping its name (names must differ)
      const name = freeName(t('マクロ'), (await p.runtime.cached('macro:list', () => readMacros(client))).macros.map(m => m.name));
      await createMacro(client, name); const fresh = await readMacros(client), slot = fresh.macros.find(m => m.name === name)?.slot ?? null;
      // removed by its slot: it may be renamed before 破棄
      if (slot !== null) p.runtime.create('macro', slot, async () => { const now = (await readMacros(client)).macros.find(m => m.slot === slot); if (now) await deleteMacro(client, now.name); });
      else p.runtime.mark('macro');
      setState({...fresh, total: fresh.macros.length, macros: fresh.macros.filter(m => !p.runtime.pending('macro', `delete:${m.slot}`))}); setPick(slot);
    }
    catch (e) { setError((e as Error).message); }
  };
  const kp = p.behaviors.find(b => b.alias === 'kp');
  const blank = (kind: 'tap' | 'down' | 'up'): MacroStep => ({kind, binding: {behaviorId: kp?.id ?? state.limits.keyPress, param1: 0x70004, param2: 0}});
  return (
    <>
      <AssignStage {...p} assign={assign} what={t('マクロ')} name={current?.name} behavior={rmacro} />
      <p className="text-help leading-relaxed text-muted">{t('1 つのキーで、決まった順番にキーを押します。')}<br />{t('手順を並べて作り、上の図でキーに割り当てます。')}</p>
      {error && <p className="text-sm text-accent-text">{error}</p>}
      <div className="flex flex-wrap items-start gap-6">
        <List>
          {state.macros.map(m => (
            <Row key={m.slot} on={m.slot === pick} onClick={() => setPick(m.slot)}>
              <span className="font-medium">{m.name}</span><span className="ml-auto text-help text-muted">{t`${m.size} バイト`}</span>
            </Row>
          ))}
          <Row add onClick={() => void add()} disabled={state.total >= state.limits.maxEntries}>{t`＋ マクロを追加（あと ${Math.max(0, state.limits.maxEntries - state.total)} 個）`}</Row>
          <span className="px-2 pt-1 text-help text-muted">{t`全体の容量：${state.limits.poolUsed} / ${state.limits.poolTotal} バイト`}</span>
          <div className="mt-2 flex flex-col gap-1.5 border-t border-line px-2 pt-3">
            <span className="text-help text-muted">{t('すべてのマクロ共通')}</span>
            <label className="flex flex-wrap items-center gap-2 text-[13px]">{t('1 回の押す長さ')}
              <Num value={state.limits.tapMs} min={1} max={1000} onCommit={async v => { const was = state.limits.tapMs, apply = async (ms: number) => { await setMacroTapMs(client, ms); p.runtime.change('macro', 'tapMs', ms, ms); p.runtime.reload(); };
                try { await setMacroTapMs(client, v); p.runtime.change('macro', 'tapMs', was, v); undoable(apply, was, v); await load(); } catch (e) { setError((e as Error).message); } }} /> ms
            </label>
            <span className="text-help leading-relaxed text-muted">{t('「押して離す」と「文字をまとめて入力」で、キーを押している時間です。')}</span>
          </div>
        </List>
        <Detail>
          {!current ? <p className="text-sm text-muted">{t('一覧からマクロを選んでください。')}</p> : !steps ? <Loading>{t('読み込んでいます…')}</Loading> : <>
            <Head actions={<TrashBtn onClick={async () => {
                  const {name, slot} = current, made = p.runtime.isNew('macro', slot);
                  if (!(await ask.confirm({title: t`マクロ「${name}」を削除しますか？`, body: made ? t('キーボードからすぐ消え、破棄では戻せません。割り当てたキーからも外します。') : t('「キーボードに保存」でキーボードから消えます（それまでは「破棄」で戻せます）。割り当てたキーからも外します。'), ok: t('削除する'), danger: true}))) return;
                  setPick(null);
                  // its keys first: a macro made later may get the same slot, and the keys would run it
                  unbind(p, rmacro, slot);
                  // made since the last save: delete it now (nothing to save), freeing its place
                  if (made) { try { await deleteMacro(client, name); p.runtime.dropped('macro', slot); history.forget(`macro:${slot}`); await load(); } catch (e) { setError((e as Error).message); } return; }
                  p.runtime.stage('macro', `delete:${slot}`, false, true, () => deleteMacro(client, name)); setState(s => s && {...s, macros: s.macros.filter(m => m.slot !== slot)});
                }} label={t('このマクロを削除')} />}>
              <NameTitle key={current.slot} name={current.name} maxBytes={state.limits.maxName} taken={state.macros.filter(m => m !== current).map(m => m.name)} onError={setError}
                onRename={async name => { const slot = current.slot, was = current.name;
                  const rename = async (from: string, to: string) => { await renameMacro(client, from, to); p.runtime.change('macro', `${slot}:name`, from, to); p.runtime.reload(); };
                  try { await renameMacro(client, was, name); p.runtime.change('macro', `${slot}:name`, was, name); history.record({undo: () => rename(name, was), redo: () => rename(was, name), tag: `macro:${slot}`}); setError(''); await load(); } catch (e) { setError((e as Error).message); } }} />
              <span className={`text-help ${size > state.limits.maxBytes || actions > MACRO_MAX_ACTIONS ? 'text-accent-text' : 'text-muted'}`}>{t`動作 ${actions} / ${MACRO_MAX_ACTIONS} 個・${size} / ${state.limits.maxBytes} バイト`}</span>
            </Head>
            <Section title={t('手順')}>
            <div className="flex flex-col gap-2">
              {steps.length === 0 && <p className="text-sm text-muted">{t('手順がありません。下のボタンで追加します。')}</p>}
              {steps.map((s, i) => (
                <StepRow key={i} index={i} step={s} count={steps.length} room={MACRO_MAX_ACTIONS - (actions - macroActions([s]))} {...p}
                  onChange={x => void commit(steps.map((o, j) => (j === i ? x : o)))}
                  onMove={d => { const next = [...steps]; const [x] = next.splice(i, 1); next.splice(i + d, 0, x); void commit(next); }}
                  onRemove={() => void commit(steps.filter((_, j) => j !== i))} />
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Pill add onClick={() => void commit([...steps, blank('tap')])}>{t('＋ 押して離す')}</Pill>
              <Pill add onClick={() => void commit([...steps, blank('down')])}>{t('＋ 押したまま')}</Pill>
              <Pill add onClick={() => void commit([...steps, blank('up')])}>{t('＋ 離す')}</Pill>
              <Pill add onClick={() => void commit([...steps, {kind: 'delay', ms: 30}])}>{t('＋ 待つ')}</Pill>
              <Pill add onClick={() => void commit([...steps, {kind: 'text', keys: packText('hello').keys}])}>{t('＋ 文字をまとめて入力')}</Pill>
            </div>
            <p className="text-help leading-relaxed text-muted">{t('「押したまま」は、「離す」まで押されたままです。')}<br />{t('例：Ctrl+C は「押したまま Ctrl → 押して離す C → 離す Ctrl」。')}</p>
            {held.length > 0 && (
              <p className="rounded-md border border-dashed border-[#D9930D] px-3 py-2 text-[13px] leading-relaxed">
                {t`${held.map(b => p.label(b)).join('・')} を押したままで終わります。別のマクロで離すまで、押されたままになります。`}
              </p>
            )}
            </Section>
            <Assign {...p} assign={assign} behavior={rmacro} what={t('マクロ')} />
          </>}
        </Detail>
      </div>
    </>
  );
}

function StepRow(p: Props & {index: number; step: MacroStep; count: number; /** The actions this step may be: what the others leave of the macro's. */ room: number; onChange: (s: MacroStep) => void; onMove: (d: -1 | 1) => void; onRemove: () => void}) {
  const [open, setOpen] = useState(false);
  const s = p.step;
  const names = {tap: t('押して離す'), down: t('押したまま'), up: t('離す'), delay: t('待つ'), text: t('文字をまとめて入力')};
  return (
    <div className="flex flex-col gap-2 rounded-md border border-line bg-panel px-3 py-2">
      <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
        <span className="w-5 text-help text-muted">{p.index + 1}</span>
        <span>{names[s.kind]}</span>
        {s.kind === 'delay' && <><Num value={s.ms} min={0} max={10000} onCommit={ms => p.onChange({kind: 'delay', ms})} /> ms</>}
        {s.kind === 'text' && <TextStep keys={s.keys} max={p.room} onChange={keys => p.onChange({kind: 'text', keys})} />}
        {(s.kind === 'tap' || s.kind === 'down' || s.kind === 'up') && <button onClick={() => setOpen(o => !o)}><Cap>{p.label(s.binding)}</Cap></button>}
        <span className="ml-auto flex gap-1">
          <IconBtn label={t('上へ')} disabled={p.index === 0} onClick={() => p.onMove(-1)}>↑</IconBtn>
          <IconBtn label={t('下へ')} disabled={p.index === p.count - 1} onClick={() => p.onMove(1)}>↓</IconBtn>
          <IconBtn label={t('この手順を消す')} onClick={p.onRemove}><Icon path={mdiTrashCanOutline} size={14} /></IconBtn>
        </span>
      </div>
      {open && (s.kind === 'tap' || s.kind === 'down' || s.kind === 'up') && (
        <KeyEditor title="" place="" code={p.code(s.binding)} binding={s.binding} behaviors={p.behaviors} layers={p.layers} notation={p.notation} entries={p.entries} compact
          onChange={b => p.onChange({kind: s.kind, binding: b})} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}
function TextStep({keys, max, onChange}: {keys: number[]; /** The characters that fit: a character is one of the macro's actions. */ max: number; onChange: (keys: number[]) => void}) {
  const [text, setText] = useState(unpackText(keys));
  const [bad, setBad] = useState<string[]>([]);
  const [long, setLong] = useState(false);
  useEffect(() => setText(unpackText(keys)), [keys]);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <input value={text} onChange={e => setText(e.target.value)} className="w-56 rounded border border-line bg-ground px-2 py-1"
        onBlur={() => { const r = packText(text), over = r.keys.length > max; setBad(r.rejected); setLong(over); if (!r.rejected.length && !over && r.keys.join() !== keys.join()) onChange(r.keys); }} aria-label={t('入力する文字')} />
      {bad.length > 0 && <span className="text-xs text-accent-text">{t`使えない文字：${[...new Set(bad)].join(' ')}（半角の英数字・記号だけ。US 配列で入力）`}</span>}
      {long && <span className="text-xs text-accent-text">{t`ここに入れられるのは ${max} 文字までです（1 つのマクロの動作は、ほかの手順と合わせて ${MACRO_MAX_ACTIONS} 個まで。文字は 1 文字で 1 個）。長い文は、マクロを分けてください`}</span>}
    </span>
  );
}

// ---------------- tap dances ----------------
function TapDances(p: Props & {onCount: (n: number) => void} & Want) {
  const ask = useAsk();
  const client = p.runtime.clients.tapdance;
  const [state, setState] = useState<{list: TapDance[]; limits: TapDanceLimits} | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [edit, setEdit] = useState<0 | 1 | 2 | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    if (!client) return;
    try { const read = await p.runtime.cached('tapdance:list', () => readTapDances(client)); setState({...read, list: read.list.filter(x => !p.runtime.pending('tapdance', `delete:${x.index}`))}); setError(''); } catch (e) { setError((e as Error).message); }
  }, [client]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load, p.runtime.version]);
  useEffect(() => { if (state) p.onCount(state.list.length); }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  const rtd = p.behaviors.find(b => runtimeEntryKind(b) === 'rtd');
  const assign = useAssign(p, rtd, pick);
  useEffect(() => {
    if (!state || !p.want) return;
    const {pick: want, layer} = p.want;
    if (want !== null && state.list.some(x => x.index === want)) setPick(want);
    if (layer < p.layers.length) assign.setLayer(layer);
    p.onWanted();
  }, [state, p.want]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!client) return <><Stage {...p} /><Unsupported what={t('タップダンス')} module="runtime-tapdance" feature="tapdance" /></>;
  if (!state) return error ? <><Stage {...p} /><p className="text-sm text-muted">{error}</p></> : <Stage {...p} waiting={p.waiting ?? t('タップダンスを読み込んでいます…')} hint={'\u00a0'} />;
  const current = state.list.find(t => t.index === pick) ?? null;
  const used = current ? current.taps.filter(Boolean).length : 0;
  const kp = p.behaviors.find(b => b.alias === 'kp');
  // The firmware refuses a tap count without the ones before it: the set ones are written first (in order),
  // then the cleared ones from the last.
  const writeTaps = async (index: number, from: Taps, to: Taps) => {
    const order = [0, 1, 2].filter(i => to[i]).concat([2, 1, 0].filter(i => !to[i]));
    for (const i of order) {
      if (JSON.stringify(from[i]) === JSON.stringify(to[i])) continue;
      await setTap(client, index, (i + 1) as 1 | 2 | 3, to[i] ?? {behaviorId: 0, param1: 0, param2: 0});
      p.runtime.change('tapdance', `${index}:${i}`, from[i], to[i]);
    }
  };
  const change = async (to: Taps) => {
    if (!current) return;
    const index = current.index, was = current.taps;
    const apply = async (x: Taps | null) => { if (!x) return; await writeTaps(index, was === x ? to : was, x); p.runtime.reload(); };
    try { await writeTaps(index, was, to); undoable(apply, was, to, `tapdance:${index}`); await load(); } catch (e) { setError((e as Error).message); }
  };
  const set = (count: 0 | 1 | 2, b: ZmkBinding) => current && change(current.taps.map((x, i) => (i === count ? b : x)) as Taps);
  /** Removing a tap count moves the later ones up (2 回 becomes 1 回). */
  const removeTap = (count: number) => { if (!current) return; setEdit(null); void change([...current.taps.filter((_, i) => i !== count), null] as Taps); };
  const add = async () => {
    try {
      const name = freeName(t('タップダンス'), (await p.runtime.cached('tapdance:list', () => readTapDances(client))).list.map(x => x.name));
      await createTapDance(client, name); const fresh = await readTapDances(client), index = fresh.list.find(t => t.name === name)?.index ?? null;
      if (index !== null) p.runtime.create('tapdance', index, () => deleteTapDance(client, index)); else p.runtime.mark('tapdance');
      setState({...fresh, list: fresh.list.filter(x => !p.runtime.pending('tapdance', `delete:${x.index}`))}); setPick(index);
    }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <>
      <AssignStage {...p} assign={assign} what={t('タップダンス')} name={current?.name} behavior={rtd} />
      <p className="text-help leading-relaxed text-muted">{t('同じキーを続けて押した回数で、動作を変えます。')}<br />{t('マクロと同じく、作ったあとで上の図でキーに割り当てます。')}</p>
      {error && <p className="text-sm text-accent-text">{error}</p>}
      <div className="flex flex-wrap items-start gap-6">
        <List>
          {state.list.map(td => (
            <Row key={td.index} on={td.index === pick} onClick={() => { setPick(td.index); setEdit(null); }}>
              <span className="font-medium">{td.name}</span>{td.broken ? <span className="ml-auto text-help text-[#D9930D]">{t('読めません')}</span> : <span className="ml-auto text-help text-muted">{t`${td.taps.filter(Boolean).length} 回`}</span>}
            </Row>
          ))}
          <Row add onClick={() => void add()} disabled={state.limits.used >= state.limits.maxEntries}>{t`＋ タップダンスを追加（あと ${Math.max(0, state.limits.maxEntries - state.limits.used)} 個）`}</Row>
          <span className="mt-2 border-t border-line px-2 pt-3 text-help leading-relaxed text-muted">{t`続けて押したとみなす間隔：${state.limits.intervalMs} ms`}<br />{t('すべてのタップダンス共通です。')}<br />
            {p.onTiming ? <button className="link" onClick={p.onTiming}>{t('判定時間')}</button> : t('判定時間')}{t('の画面で変えます。')}</span>
        </List>
        <Detail>
          {!current ? <p className="text-sm text-muted">{t('一覧からタップダンスを選んでください。')}</p> : <>
            <Head actions={<TrashBtn onClick={async () => {
                  const index = current.index, made = p.runtime.isNew('tapdance', index);
                  if (!(await ask.confirm({title: t`タップダンス「${current.name}」を削除しますか？`, body: made ? t('キーボードからすぐ消え、破棄では戻せません。割り当てたキーからも外します。') : t('「キーボードに保存」でキーボードから消えます（それまでは「破棄」で戻せます）。割り当てたキーからも外します。'), ok: t('削除する'), danger: true}))) return;
                  setPick(null);
                  unbind(p, rtd, index);
                  if (made) { try { await deleteTapDance(client, index); p.runtime.dropped('tapdance', index); history.forget(`tapdance:${index}`); await load(); } catch (e) { setError((e as Error).message); } return; }
                  p.runtime.stage('tapdance', `delete:${index}`, false, true, () => deleteTapDance(client, index)); setState(s => s && {...s, list: s.list.filter(x => x.index !== index)});
                }} label={t('このタップダンスを削除')} />}>
            <NameTitle key={current.index} name={current.name} maxBytes={state.limits.maxName} taken={state.list.filter(x => x !== current).map(x => x.name)} onError={setError}
              onRename={async name => { const index = current.index, was = current.name;
                const rename = async (to: string) => { await renameTapDance(client, index, to); p.runtime.change('tapdance', `${index}:name`, to, to); p.runtime.reload(); };
                try { await renameTapDance(client, index, name); p.runtime.change('tapdance', `${index}:name`, was, name); undoable(rename, was, name, `tapdance:${index}`); setError(''); await load(); } catch (e) { setError((e as Error).message); } }} />
            </Head>
            <Section title={t('押した回数ごとの動作')}>
            {current.broken ? (
              <p className="rounded-md border border-dashed border-[#D9930D] px-3 py-2 text-[13px] leading-relaxed">
                {t('このタップダンスは、いまの FW で読めません。前の FW の設定が残っているかもしれません。')}<br />
                {t('削除してから作り直し、「キーボードに保存」を押してください。')}
              </p>
            ) : <div className="flex flex-col gap-2">
              {current.taps.filter(Boolean).map((tap, i) => (
                <div key={i} className={`flex flex-col gap-2 rounded-md border bg-panel px-3 py-2 ${edit === i ? 'border-text' : 'border-line'}`}>
                  <div className="flex items-center gap-2.5 text-[13px]">
                    <button className="flex min-w-0 flex-1 items-center gap-2.5 text-left" aria-expanded={edit === i} onClick={() => setEdit(edit === i ? null : i as 0 | 1 | 2)}>
                      <span className="w-[60px] font-medium">{t`${i + 1} 回`}</span>
                      {tap && <Cap>{p.label(tap)}</Cap>}
                    </button>
                    {tap && <IconBtn label={t`${i + 1} 回を削除`} onClick={() => removeTap(i)}><Icon path={mdiTrashCanOutline} size={14} /></IconBtn>}
                  </div>
                  {edit === i && <KeyEditor title="" place="" code={p.code(tap ?? {behaviorId: kp?.id ?? 0, param1: 0x70004, param2: 0})} binding={tap ?? {behaviorId: kp?.id ?? 0, param1: 0x70004, param2: 0}}
                    behaviors={p.behaviors} layers={p.layers} notation={p.notation} entries={p.entries} compact onChange={b => void set(i as 0 | 1 | 2, b)} onClose={() => setEdit(null)} />}
                </div>
              ))}
              {used < 3 && <span><Pill add onClick={() => { void set(used as 0 | 1 | 2, {behaviorId: kp?.id ?? 0, param1: 0x70004, param2: 0}); setEdit(used as 0 | 1 | 2); }}>{t`＋ ${used + 1} 回を追加`}</Pill></span>}
            </div>}
            </Section>
            <Assign {...p} assign={assign} behavior={rtd} what={t('タップダンス')} />
          </>}
        </Detail>
      </div>
    </>
  );
}

/**
 * Where a macro / tap dance is bound, on the layer chosen in the keyboard at the top; clicking a key there binds it,
 * and clicking a key it is on takes it off: back to what the key did before (bound on this page), else
 * 下のレイヤーと同じ (&trans; &none on the first layer).
 */
/**
 * Take a deleted macro / tap dance off every key it is on, as 割り当てを外す does: the key goes back to what was
 * saved there, else &trans (&none on layer 0). The keyboard gives its number to the next one made, so the keys
 * would otherwise run that one.
 */
function unbind(p: Props, behavior: ZmkBehavior | undefined, param: number) {
  if (!behavior) return;
  const count = p.snapshot.layers[0]?.labels.length ?? 0;
  const writes = p.layers.flatMap((l, i) => {
    const empty = p.behaviors.find(x => x.alias === (i > 0 ? 'trans' : 'none'));
    if (!empty) return [];
    return Array.from({length: count}, (_, position) => position).flatMap(position => {
      const b = p.bindingAt(l.id, position);
      if (!b || b.behaviorId !== behavior.id || b.param1 !== param) return [];
      const was = p.savedAt(l.id, position), back = was && !(was.behaviorId === behavior.id && was.param1 === param) ? was : {behaviorId: empty.id, param1: 0, param2: 0};
      return [{layerId: l.id, position, binding: back}];
    });
  });
  if (writes.length) p.applyKeys(writes);
}

function useAssign(p: Props, behavior: ZmkBehavior | undefined, param: number | null) {
  const [layer, setLayer] = useState(0);
  const before = useRef(new Map<string, ZmkBinding>());
  const id = p.layers[layer]?.id ?? 0;
  const marked = new Set(param === null || !behavior ? [] : p.snapshot.keys.flatMap(k => { const b = p.bindingAt(id, k.position); return b && b.behaviorId === behavior.id && b.param1 === param ? [k.position] : []; }));
  const bind = behavior && param !== null ? (pos: number) => {
    const key = `${id}:${pos}`;
    if (marked.has(pos)) {
      const empty = p.behaviors.find(x => x.alias === (layer > 0 ? 'trans' : 'none'));
      const back = before.current.get(key) ?? (empty && {behaviorId: empty.id, param1: 0, param2: 0});
      before.current.delete(key);
      if (back) p.applyKey(id, pos, back);
      return;
    }
    const now = p.bindingAt(id, pos);
    if (now) before.current.set(key, now);
    p.applyKey(id, pos, {behaviorId: behavior.id, param1: param, param2: 0});
  } : undefined;
  return {layer, setLayer, marked, bind};
}
type Assigning = ReturnType<typeof useAssign>;

/** The keyboard at the top for macros / tap dances: the chosen one's keys are framed, and a click binds it there. */
function AssignStage(p: Props & {assign: Assigning; what: string; name?: string; behavior: ZmkBehavior | undefined}) {
  const a = p.assign;
  const hint = !p.name ? t`一覧から${p.what}を選ぶと、図のキーを押して割り当てられます。`
    : !p.behavior ? t`この FW のキーマップには、${p.what}を割り当てる動作がありません。`
    : t`レイヤーを選んで図のキーを押すと「${p.name}」を割り当てます（赤い枠が割り当て済み。もう一度押すと外します）。`;
  return <Stage {...p} layer={a.layer} onLayer={a.setLayer} marked={p.name ? a.marked : undefined} onSelect={p.name ? a.bind : undefined} hint={hint} />;
}

/** 割り当てるキー (in the detail): where the chosen one is bound on the layer shown at the top. */
function Assign(p: Props & {assign: Assigning; behavior: ZmkBehavior | undefined; what: string}) {
  const a = p.assign;
  const where = [...a.marked].map(pos => { const pl = keyPlace(p.snapshot.keys, pos); return t`${pl.half} 上から ${pl.row} 段目`; });
  return (
    <div className="flex flex-col gap-2.5 border-t border-line pt-4">
      <h3 className="text-[15px] font-bold">{t('割り当てるキー')}</h3>
      {!p.behavior ? <p className="text-sm text-muted">{t`この FW のキーマップには、${p.what}を割り当てる動作（${p.what === t('マクロ') ? '&rmacro' : '&rtd'}）がありません。FW のキーマップに読み込むと割り当てられます。`}</p> : <>
        <span className="text-[13px]">{t`レイヤー ${a.layer} ${p.layers[a.layer]?.name ?? ''}：`}{where.length ? where.join('、') : t('このレイヤーにはありません')}</span>
        <span className="text-help leading-relaxed text-muted">{t('上の図でレイヤーを選び、キーを押すと割り当てます。割り当て済みのキーをもう一度押すと外します。キーマップの画面でも、キーの役割から選べます。割り当ては、キーマップと一緒に「キーボードに保存」で確定します。')}</span>
      </>}
    </div>
  );
}

/**
 * The keyboard at the top of the コンボ・マクロ page, built like the keymap page's (layer row, a row of
 * guidance, the same drawing box), so the keyboard stays where it is when moving between the pages.
 */
/** Where each tab draws the keyboard: above the tabs (see ComboPage). */
const StageSlot = createContext<HTMLElement | null>(null);
function Stage(p: Props & {layer?: number; onLayer?: (i: number) => void; marked?: Set<number>; onSelect?: (pos: number) => void; combos?: {keys: number[]; label: string}[]; hint?: ReactNode}) {
  const layer = p.layer ?? 0;
  const slot = useContext(StageSlot);
  if (!slot) return null;
  return createPortal(
    <section className="flex flex-col gap-5 surface rounded-lg border border-line bg-panel px-4 py-5 sm:px-7 sm:py-6">
      <div className="flex min-h-[34px] flex-wrap items-center gap-3">
        <LayerBar layers={p.snapshot.layers} current={layer} onSelect={i => p.onLayer?.(i)} />
      </div>
      <div className={EDIT_KEYBOARD_AREA}>
        <Waiting text={p.waiting ?? null}><KeymapView snapshot={p.snapshot} layer={layer} hidden={p.hidden} decorations={p.view?.decorations} marked={p.marked} onSelect={p.onSelect} combos={p.combos} tiles={p.view?.tiles} colors={p.view?.colors} outside={p.view?.outside} /></Waiting>
      </div>
      {/* Under the keyboard, where キーマップ has its legend, so the keyboard sits at the same place. */}
      {p.hint && <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2.5 text-help text-muted">{p.hint}</div>}
    </section>, slot);
}

// ---------------- parts ----------------
/** "マクロ 3": the first numbered name not used yet (the keyboard needs a unique name to create one). */
const freeName = (base: string, used: string[]) => { let n = used.length + 1; while (used.includes(`${base} ${n}`)) n++; return `${base} ${n}`; };

/** The heading of a macro / tap dance. Click it (or the link beside it) to rename in place; Enter or leaving the field saves, Esc cancels. */
function NameTitle({name, maxBytes, taken, onRename, onError}: {name: string; maxBytes: number; taken: string[]; onRename: (name: string) => void; onError: (m: string) => void}) {
  const [editing, setEditing] = useState(false);
  const done = (value: string) => {
    setEditing(false);
    const v = value.trim();
    if (!v || v === name) return;
    if (nameBytes(v) > maxBytes) { onError(t`名前が長すぎます（${maxBytes} バイトまで。日本語は 1 文字 3 バイト）`); return; }
    if (taken.includes(v)) { onError(t`「${v}」はすでに使われています`); return; }
    onRename(v);
  };
  if (editing) return (
    <input autoFocus defaultValue={name} aria-label={t('名前')} onFocus={e => e.target.select()}
      onBlur={e => done(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditing(false); }}
      className="w-60 rounded-md border border-text bg-panel px-2.5 py-1 text-[17px] font-bold" />
  );
  return (
    <div className="flex items-baseline gap-2.5">
      <h2 className="cursor-text text-[17px] font-bold" onClick={() => setEditing(true)}>{name}</h2>
      <PencilBtn label={t('名前を変える')} onClick={() => setEditing(true)} />
    </div>
  );
}

/** The top of a detail: its name (and renaming) on the left, deleting on the right, a line below. */
function Head({actions, children}: {actions: ReactNode; children: ReactNode}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line pb-4">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">{children}</div>
      <div className="ml-auto flex items-center gap-2.5">{actions}</div>
    </div>
  );
}
/** A part of a detail, under its heading (like 割り当てるキー). */
function Section({title, children}: {title: string; children: ReactNode}) {
  return <div className="flex flex-col gap-3"><h3 className="text-[15px] font-bold">{title}</h3>{children}</div>;
}
type Taps = TapDance['taps'];
function Icon({path, size = 16}: {path: string; size?: number}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="flex-none"><path d={path} fill="currentColor" /></svg>;
}
/** Renaming, next to the name. */
function PencilBtn({label, onClick}: {label: string; onClick: () => void}) {
  return <Tip label={label}><button aria-label={label} onClick={onClick} className="flex size-7 items-center justify-center self-center rounded-md text-muted hover:bg-ground hover:text-text"><Icon path={mdiPencilOutline} /></button></Tip>;
}
/** Deleting the one shown (at the top right of the detail). */
function TrashBtn({label, onClick}: {label: string; onClick: () => void}) {
  return <Tip label={label}><button aria-label={label} onClick={onClick} className="flex size-8 items-center justify-center rounded-md border border-line bg-panel text-accent-text hover:border-text"><Icon path={mdiTrashCanOutline} /></button></Tip>;
}
function Unsupported({what, module, feature}: {what: string; module: string; feature: FwFeature}) {
  return <p className="text-sm text-muted"><NeedsFw feature={feature} className="" what={t`この FW では${what}を変えられません。`} fallback={t`この FW では${what}を変えられません（${module} が必要です）。`} /></p>;
}
function List({children}: {children: ReactNode}) {
  return <section className="flex max-w-[360px] flex-[1_1_300px] flex-col gap-1 surface rounded-lg border border-line bg-panel p-3">{children}</section>;
}
function Detail({children}: {children: ReactNode}) {
  return <section className="flex min-w-0 flex-[999_1_520px] flex-col gap-[22px] surface rounded-lg border border-line bg-panel px-4 py-5 sm:px-7 sm:py-6">{children}</section>;
}
function Row({on, add, disabled, onClick, children}: {on?: boolean; add?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode}) {
  return (
    <button onClick={onClick} disabled={disabled}
      className={`flex w-full items-center gap-2.5 rounded-md border px-3 py-2.5 text-left text-[13px] disabled:opacity-40 ${add ? 'add justify-center border-dashed' : on ? 'border-text bg-ground' : 'border-transparent hover:border-line'}`}>{children}</button>
  );
}
function Cap({accent, children}: {accent?: boolean; children: ReactNode}) {
  return <span className={`inline-flex h-7 min-w-7 items-center justify-center rounded border px-1.5 text-[13px] font-medium ${accent ? 'border-[var(--combo-text)] text-[var(--combo-text)]' : 'border-line bg-panel'}`}>{children}</span>;
}
function Pill({on, add, onClick, children}: {on?: boolean; add?: boolean; onClick: () => void; children: ReactNode}) {
  return <button onClick={onClick} className={`rounded-full border px-3 py-1 text-xs ${on ? 'border-text bg-text text-ground' : `border-line bg-panel hover:border-text ${add ? 'add' : ''}`}`}>{children}</button>;
}
function Button({danger, onClick, children}: {danger?: boolean; onClick: () => void; children: ReactNode}) {
  return <button onClick={onClick} className={`rounded-md border border-line bg-panel px-3.5 py-2 text-[13px] hover:border-text ${danger ? 'text-accent-text' : ''}`}>{children}</button>;
}
function IconBtn({label, disabled, onClick, children}: {label: string; disabled?: boolean; onClick: () => void; children: ReactNode}) {
  return <Tip label={label}><span className="inline-flex"><button aria-label={label} disabled={disabled} onClick={onClick} className="inline-flex size-7 items-center justify-center rounded border border-line text-xs disabled:opacity-30 hover:border-text">{children}</button></span></Tip>;
}
function Field({label, children}: {label: ReactNode; children: ReactNode}) {
  return <div className="flex flex-col gap-2"><span className="text-help leading-relaxed text-muted">{label}</span>{children}</div>;
}
function Info({text}: {text: string}) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative">
      <button aria-label={t('くわしく')} onClick={() => setOpen(o => !o)} className="size-5 rounded-full border border-line text-[11px] font-bold text-muted">i</button>
      {open && <span role="tooltip" className="absolute bottom-7 left-1/2 z-20 w-72 -translate-x-1/2 rounded-md border border-line bg-panel p-3 text-xs leading-relaxed shadow-lg">{text}</span>}
    </span>
  );
}
function Num({value, min, max, onCommit}: {value: number; min: number; max: number; onCommit: (v: number) => void}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => { const v = Math.round(Number(text)); if (!Number.isFinite(v)) { setText(String(value)); return; } const c = Math.min(max, Math.max(min, v)); setText(String(c)); if (c !== value) onCommit(c); };
  return <input type="number" value={text} min={min} max={max} onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') commit(); }}
    className="w-[70px] rounded-md border border-line bg-panel px-2 py-1 text-right" />;
}
