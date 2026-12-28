import type {SettingsClient, ZmkBehavior, ZmkBinding} from '@4mplelab/keebline-zmk';
import type {RawLayer} from './use-editor';
import {
  createMacro, createTapDance, deleteMacro, deleteTapDance, readCombos, readComboSettings, readMacro, readMacros, readTapDances, setComboTimeout, setTap, setTapInterval,
  writeCombo, writeMacroSteps, type Combo, type MacroStep,
} from './runtime-behaviors.ts';
import {listProcessors, pointerSetters, type Processor} from './pointer.ts';
import {readClicks, readRotations, readSensors, writeClicks, writeRotation, type Rotation} from './encoder.ts';
import {
  readConnection, readDevice, readHoldTapBackup, restoreConnection, restoreDevice, restoreHoldTaps, sameValues,
  type ConnectionBackup, type DeviceBackup, type HoldTapBackup, type SettingsApply, type SettingsSources,
} from './backup-settings.ts';
import {t} from './i18n.ts';

/*
 * Backup file (JSON). Behavior ids are local to one firmware build, so bindings are stored with the
 * behavior's alias / name and mapped back to the ids of the keyboard being restored.
 * Layers keep their id (the number keys like &mo use), so layers can be added and keys pointed at them.
 */
export const FORMAT = '4mple-keeb-studio-backup';
/** A binding by behavior alias / name. `macro`: a runtime macro by name (its slot is looked up when restoring). */
export type Portable = {behavior: string; param1: number; param2: number; macro?: string};
export interface Backup {
  format: typeof FORMAT; version: 1; createdAt: string; keyboard: {id?: string; deviceName: string};
  /** `id`: the layer's id on the keyboard it was taken from (files from before 2026-12-14 have none: matched by order). */
  keymap?: {layers: {id?: number; name: string; bindings: Portable[]}[]};
  combos?: (Omit<Combo, 'binding' | 'source' | 'index'> & {binding: Portable})[];
  macros?: {name: string; steps: (MacroStep extends infer S ? S extends {binding: ZmkBinding} ? Omit<S, 'binding'> & {binding: Portable} : S : never)[]}[];
  tapdances?: {name: string; taps: (Portable | null)[]}[];
  timing?: {comboMs?: number; tapMs?: number};
  holdTaps?: HoldTapBackup;
  pointer?: Omit<Processor, 'id'>[];
  /** `clicks`: the encoder's turn sensitivity (detents per action), when the firmware has it. */
  encoders?: {sensor: number; clicks?: number; layers: {layer: number; cw: Portable & {tapMs: number}; ccw: Portable & {tapMs: number}}[]}[];
  /** The trackball sensor's Y speed against X, each half's (the PAW3222 driver's custom setting). */
  ballRatio?: {source: number; value: number}[];
  /** How much sideways wobble is taken out of near-vertical movements (percent), by the trackball's processor. */
  ballStraighten?: {name: string; value: number}[];
  /** The module saved in each socket (keyboard.json slot id → module type). */
  sockets?: {slot: string; type: string}[];
  connection?: ConnectionBackup;
  device?: DeviceBackup;
  appearance?: unknown;
}
export type Part = 'keymap' | 'runtime' | 'timing' | 'modules' | 'connection' | 'device' | 'appearance';
export const ALL_PARTS: Part[] = ['keymap', 'runtime', 'timing', 'modules', 'connection', 'device', 'appearance'];

const key = (b: ZmkBehavior) => b.alias || b.name;
export const out = (behaviors: ZmkBehavior[]) => (x: ZmkBinding): Portable => ({behavior: key(behaviors.find(b => b.id === x.behaviorId) ?? {id: 0, name: '', alias: '', metadata: []}), param1: x.param1 >>> 0, param2: x.param2 >>> 0});
/** Back to this keyboard's ids; null when the firmware has no such behavior. */
export const into = (behaviors: ZmkBehavior[], macroSlots?: Map<string, number>) => (x: Portable): ZmkBinding | null => {
  if (!x.behavior) return {behaviorId: 0, param1: 0, param2: 0};
  const b = behaviors.find(b => key(b) === x.behavior) ?? behaviors.find(b => b.name === x.behavior || b.alias === x.behavior);
  if (!b) return null;
  if (x.macro !== undefined) { const slot = macroSlots?.get(x.macro); return slot === undefined ? (macroSlots ? null : {behaviorId: b.id, param1: 0, param2: 0}) : {behaviorId: b.id, param1: slot, param2: 0}; }
  return {behaviorId: b.id, param1: x.param1 >>> 0, param2: x.param2 >>> 0};
};

export interface Sources extends SettingsSources {
  deviceName: string; definitionId?: string; layers: RawLayer[]; behaviors: ZmkBehavior[];
  combo: SettingsClient | null; macro: SettingsClient | null; tapdance: SettingsClient | null;
  pointer: SettingsClient | null; encoder: SettingsClient | null; sensors: number[]; appearance?: unknown;
  /** The module saved in each socket (ZeroShift), and the one picked on the screen and not saved yet. */
  sockets?: {slot: string; savedType: string | null; picked?: string; /** Its half is not connected: nothing can be saved to it. */ missing?: boolean}[];
  /** An encoder's turn / detents changed on the screen and not written yet (useModuleSettings): shown over the keyboard's, like `pending`. */
  turn?: (sensor: number, layer: number, direction: 'cw' | 'ccw') => (ZmkBinding & {tapMs: number}) | undefined;
  clicks?: (sensor: number) => number | undefined;
}
/** A macro (slot) or tap dance (index) removed on コンボ・マクロ: still on the keyboard until 「キーボードに保存」, and not shown. */
const removed = (s: Pick<Sources, 'pending'>, kind: 'macro' | 'tapdance', id: number) => !!s.pending?.(kind, `delete:${id}`);
/** The macros / tap dances as コンボ・マクロ lists them (the keyboard's, without the ones removed there). */
export const shownMacros = async (s: Pick<Sources, 'macro' | 'pending'>) => (s.macro ? (await readMacros(s.macro)).macros.filter(m => !removed(s, 'macro', m.slot)) : []);
export const shownTapDances = async (s: Pick<Sources, 'tapdance' | 'pending'>) => (s.tapdance ? (await readTapDances(s.tapdance)).list.filter(x => !removed(s, 'tapdance', x.index)) : []);

export async function collect(s: Sources, parts: Set<Part>): Promise<Backup> {
  const o = out(s.behaviors);
  const b: Backup = {format: FORMAT, version: 1, createdAt: new Date().toISOString(), keyboard: {id: s.definitionId, deviceName: s.deviceName}};
  if (parts.has('keymap')) b.keymap = {layers: s.layers.map(l => ({id: l.id, name: l.name, bindings: l.bindings.map(o)}))};
  if (parts.has('runtime')) {
    if (s.combo) { const g = await readComboSettings(s.combo); b.combos = (await readCombos(s.combo, g.maxCombo)).map(({index: _i, source: _s, binding, ...c}) => ({...c, binding: o(binding)})); }
    if (s.macro) {
      b.macros = [];
      for (const m of await shownMacros(s)) b.macros.push({name: m.name, steps: (await readMacro(s.macro, m.slot)).steps.map(x => ('binding' in x ? {...x, binding: o(x.binding)} : x)) as never});
    }
    if (s.tapdance) b.tapdances = (await shownTapDances(s)).filter(t => !t.broken).map(t => ({name: t.name, taps: t.taps.map(x => (x ? o(x) : null))}));
  }
  if (parts.has('timing')) {
    b.timing = {comboMs: s.combo ? (await readComboSettings(s.combo)).timeoutMs : undefined, tapMs: s.tapdance ? (await readTapDances(s.tapdance)).limits.intervalMs : undefined};
    if (s.holdTap) b.holdTaps = await readHoldTapBackup(s.holdTap);
  }
  if (parts.has('modules')) {
    if (s.pointer) b.pointer = (await listProcessors(s.pointer)).map(({id: _id, ...p}) => p);
    if (s.encoder) {
      // Only the sensors the firmware has: LisM's firmware has one (both halves' encoders), its definition names two slots.
      const has = await readSensors(s.encoder).catch(() => null);
      const clicks = await readClicks(s.encoder).catch(() => new Map<number, number>());
      // As モジュール shows them: a turn or the detents changed there and not written yet, else the keyboard's.
      const turn = (sensor: number, r: Rotation, dir: 'cw' | 'ccw') => { const x = s.turn?.(sensor, r.layer, dir) ?? r[dir]; return {...o(x), tapMs: x.tapMs}; };
      b.encoders = []; for (const sensor of s.sensors.filter(x => !has || has.includes(x))) b.encoders.push({sensor, clicks: clicks.has(sensor) ? s.clicks?.(sensor) ?? clicks.get(sensor) : undefined, layers: (await readRotations(s.encoder, sensor)).map(r => ({layer: r.layer, cw: turn(sensor, r, 'cw'), ccw: turn(sensor, r, 'ccw')}))}); }
    // The ball's ratio as its slider shows it: the one kept for 「キーボードに保存」, else the keyboard's. (It is tried on
    // the keyboard at once, so they are the same — unless the try got lost: the save still writes the kept one.)
    if (s.paw) { const r = (await s.paw.list().catch(() => [])).flatMap(i => (i.key === 'y_percent' && typeof i.value === 'number' ? [{source: i.source, value: (s.pending?.('device', `paw:y_percent:${i.source}`) as number | undefined) ?? i.value}] : [])); if (r.length) b.ballRatio = r; }
    if (s.straighten) { const r = (await s.straighten.list().catch(() => [])).flatMap(i => (i.source === 0 && typeof i.value === 'number' ? [{name: i.key, value: (s.pending?.('device', `straighten:${i.key}`) as number | undefined) ?? i.value}] : [])); if (r.length) b.ballStraighten = r; }
    if (s.sockets) b.sockets = s.sockets.flatMap(x => { const type = x.picked ?? x.savedType; return type ? [{slot: x.slot, type}] : []; });
  }
  if (parts.has('connection')) b.connection = await readConnection(s);
  if (parts.has('device')) b.device = await readDevice(s);
  if (parts.has('appearance')) b.appearance = s.appearance;
  return b;
}

export function parse(text: string): Backup {
  let b: Backup;
  try { b = JSON.parse(text); } catch { throw Error(t('ファイルを読めません（JSON ではありません）')); }
  if (b?.format !== FORMAT || b.version !== 1) throw Error(t('4mple Keeb Studio のバックアップのファイルではありません'));
  return b;
}

/** The layer of this keyboard each layer of the file goes to: the same id, else (files without ids) the same order. */
const matchLayers = (b: Backup, layers: RawLayer[]) => {
  const used = new Set<number>();
  return (b.keymap?.layers ?? []).map((l, i) => {
    const x = l.id !== undefined ? layers.find(y => y.id === l.id) : layers[i];
    if (!x || used.has(x.id)) return undefined;
    used.add(x.id); return x;
  });
};

/** What restoring would change, in plain words, before anything is sent. */
export function preview(b: Backup, s: Sources): {lines: string[]; missing: string[]} {
  const lines: string[] = [], missing = new Set<string>(), i = into(s.behaviors);
  if (b.keymap) {
    const targets = matchLayers(b, s.layers), added = targets.filter(x => !x).length;
    let n = 0;
    b.keymap.layers.forEach((l, li) => l.bindings.forEach((x, p) => {
      const y = i(x), cur = targets[li]?.bindings[p];
      if (!y) missing.add(x.behavior); else if (!targets[li] || (cur && (cur.behaviorId !== y.behaviorId || cur.param1 !== y.param1 || cur.param2 !== y.param2))) n++;
    }));
    lines.push(t`キーマップ：${n} か所が変わります` + (added ? t`（レイヤーを ${added} 個足します）` : ''));
  }
  if (b.combos) lines.push(t`コンボ：${b.combos.length} 個（いまのコンボは置き換えます）`);
  if (b.macros) lines.push(t`マクロ：${b.macros.length} 個（同じ名前のものは上書き）`);
  if (b.tapdances) lines.push(t`タップダンス：${b.tapdances.length} 個（同じ名前のものは上書き）`);
  if (b.timing || b.holdTaps) lines.push(t('判定時間'));
  if (b.pointer || b.encoders || b.sockets || b.ballRatio || b.ballStraighten) lines.push(t('モジュールとポインターの設定'));
  if (b.connection) lines.push(t('接続の設定（BLE の登録は戻りません）'));
  if (b.connection?.radio) lines.push(t('電波（送信出力・Bluetooth の名前）'));
  if (b.device?.power) lines.push(t('省電力'));
  if (b.device?.led) lines.push('LED');
  if (b.device?.pro) lines.push(t('LisM Pro の設定'));
  return {lines, missing: [...missing]};
}

export interface Apply extends Omit<SettingsApply, 'mark'> {
  applyMany: (w: {layerId: number; position: number; binding: ZmkBinding}[]) => Promise<boolean>; renameLayer: (id: number, name: string) => Promise<unknown>;
  mark: (k: 'combo' | 'macro' | 'tapdance' | 'holdTap' | 'statusLed') => void;
  /** A macro (slot) or tap dance (index) made by the restore: 破棄 deletes it again (Runtime.create). */
  create?: (k: 'macro' | 'tapdance', id: number, remove: () => Promise<unknown>) => void;
  /** Adds a layer at the end (kept until 「キーボードに保存」); null when the keyboard has no room. */
  addLayer?: () => Promise<RawLayer | null>;
  moveLayer?: (from: number, to: number) => Promise<unknown>;
  /** The trackball's settings, tried at once and kept until 「キーボードに保存」 (useModuleSettings). */
  pointer?: (requests: Record<string, unknown>[]) => Promise<void>;
  /** An encoder turn, kept until 「キーボードに保存」 (useModuleSettings). */
  turn?: (sensor: number, layer: number, direction: 'cw' | 'ccw', binding: ZmkBinding, tapMs: number) => Promise<void>;
  /** An encoder's turn sensitivity, kept until 「キーボードに保存」 (useModuleSettings); `kept`: what the keyboard has. */
  clicks?: (sensor: number, value: number, kept: number) => void;
  /** A macro (slot) or tap dance (index) removed on the screen is written again: it is not removed any more (Runtime.unstage). */
  undelete?: (k: 'macro' | 'tapdance', id: number) => void;
  /** Picks a socket's module (saved with 「キーボードに保存」), leaving its keys as restored. */
  pickModule?: (slot: string, type: string) => void;
}

const sameBinding = (a: ZmkBinding, b: ZmkBinding | null | undefined) => (b ? a.behaviorId === b.behaviorId && a.param1 >>> 0 === b.param1 >>> 0 && a.param2 >>> 0 === b.param2 >>> 0 : !a.behaviorId);
const LAYER_KEYS = ['mo', 'tog', 'to', 'sl', 'lt'];
/** Layer numbers in keys, the trackball and the encoders, from the file's layer ids to this keyboard's. */
export function relayer(b: Backup, ids: Map<number, number>): Backup {
  if (![...ids].some(([a, c]) => a !== c)) return b;
  const id = (n: number) => ids.get(n) ?? n;
  const k = <T extends Portable | null>(x: T): T => (x && LAYER_KEYS.includes(x.behavior) ? {...x, param1: id(x.param1)} : x);
  const mask = (m: number) => [...Array(32).keys()].reduce((r, i) => (m & (1 << i) ? r | (1 << id(i)) : r), 0) >>> 0;
  return {
    ...b,
    keymap: b.keymap && {layers: b.keymap.layers.map(l => ({...l, bindings: l.bindings.map(k)}))},
    combos: b.combos?.map(c => ({...c, binding: k(c.binding), layerMask: c.layerMask ? mask(c.layerMask) : c.layerMask})),
    macros: b.macros?.map(m => ({...m, steps: m.steps.map(x => ('binding' in x ? {...x, binding: k(x.binding as Portable)} : x)) as never})),
    tapdances: b.tapdances?.map(d => ({...d, taps: d.taps.map(k)})),
    // activeLayers counts layers by their place in the list (lib/pointer), which the restore keeps: not renumbered.
    pointer: b.pointer?.map(p => ({...p, tempLayerLayer: id(p.tempLayerLayer)})),
    encoders: b.encoders?.map(e => ({...e, layers: e.layers.map(l => ({layer: id(l.layer), cw: k(l.cw), ccw: k(l.ccw)}))})),
  };
}

/**
 * Writes the backup to the keyboard. Everything waits for 「キーボードに保存」 (the module settings too, through
 * `a.pointer` / `a.turn`; without them, as for a preset applied elsewhere, they are saved at once).
 */
export async function restore(file: Backup, s: Sources, a: Apply) {
  // Layers first: the file's layers missing here are added, then put in the file's order.
  const layers = [...s.layers], targets = matchLayers(file, layers);
  if (file.keymap) {
    for (const [li] of file.keymap.layers.entries()) {
      if (targets[li] || !a.addLayer) continue;
      const made = await a.addLayer();
      if (!made) throw Error(t('レイヤーを足せませんでした（キーボードのレイヤーがいっぱいです）'));
      layers.push(made); targets[li] = made;
    }
    if (a.moveLayer) for (const [li, x] of targets.entries()) {
      const from = x ? layers.findIndex(y => y.id === x.id) : -1;
      if (from < 0 || from === li || li >= layers.length) continue;
      await a.moveLayer(from, li);
      const [m] = layers.splice(from, 1); layers.splice(li, 0, m);
    }
  }
  // A file without layer ids (a KeyboardHub keymap; a backup from before layers could be added or moved) names a
  // layer by its place in the file, which was its id then: the same renumbering, from the place.
  const ids = new Map<number, number>();
  file.keymap?.layers.forEach((l, li) => { if (targets[li]) ids.set(l.id ?? li, targets[li]!.id); });
  const b = relayer(file, ids);
  // A layer's order number in the file (connections remember layers by it) → its order here.
  const order = (n: number) => { const x = targets[n]; const at = x ? layers.findIndex(y => y.id === x.id) : -1; return at < 0 ? n : at; };

  let i = into(s.behaviors);
  // The file's macros are made first, so anything bound to a macro by name (a key, a combo, a tap dance, an encoder,
  // another macro's step) finds its slot.
  const slots = new Map<string, number>();
  // A kind is marked as changed before its first write, not after the last: when a request fails partway (no answer,
  // no room), what went through before it is on the keyboard — and listed, so 破棄 takes it back.
  if (b.macros && s.macro) {
    for (const m of b.macros) {
      let slot = (await readMacros(s.macro)).macros.find(x => x.name === m.name)?.slot;
      if (slot === undefined) {
        a.mark('macro');
        await createMacro(s.macro, m.name); slot = (await readMacros(s.macro)).macros.find(x => x.name === m.name)?.slot;
        // 破棄 removes it by the name it has then (it may have been renamed on the screen since), as コンボ・マクロ does.
        const c = s.macro, made = slot;
        if (made !== undefined) a.create?.('macro', made, async () => { const now = (await readMacros(c)).macros.find(x => x.slot === made); if (now) await deleteMacro(c, now.name); });
      // Removed on the screen and still on the keyboard: the file has it, so it stays.
      } else if (removed(s, 'macro', slot)) a.undelete?.('macro', slot);
      if (slot !== undefined) slots.set(m.name, slot);
    }
  }
  const named = [b.keymap?.layers.flatMap(l => l.bindings), b.combos?.map(c => c.binding), b.tapdances?.flatMap(d => d.taps),
    b.macros?.flatMap(m => m.steps.map(x => ('binding' in x ? x.binding as Portable : null))), b.encoders?.flatMap(e => e.layers.flatMap(l => [l.cw, l.ccw]))];
  // (Not one removed on the screen: it goes with 「キーボードに保存」, and its key would be left running nothing.)
  if (s.macro && named.flat(2).some(x => x?.macro !== undefined))
    i = into(s.behaviors, new Map((await shownMacros(s)).map(m => [m.name, m.slot] as const)));
  if (b.macros && s.macro) {
    for (const m of b.macros) {
      const slot = slots.get(m.name);
      if (slot === undefined) continue;
      const steps: MacroStep[] = m.steps.flatMap((x): MacroStep[] => {
        if (!('binding' in x)) return [x as MacroStep];
        const y = i(x.binding as Portable);
        return y ? [{kind: (x as {kind: 'tap' | 'down' | 'up'}).kind, binding: y}] : [];
      });
      // The same steps are not written again (and not counted as a change to save).
      if (JSON.stringify((await readMacro(s.macro, slot)).steps) === JSON.stringify(steps)) continue;
      a.mark('macro');
      await writeMacroSteps(s.macro, slot, steps);
    }
  }
  if (b.tapdances && s.tapdance) {
    for (const t of b.tapdances) {
      let cur = (await readTapDances(s.tapdance)).list.find(x => x.name === t.name);
      if (!cur) {
        a.mark('tapdance');
        await createTapDance(s.tapdance, t.name); cur = (await readTapDances(s.tapdance)).list.find(x => x.name === t.name);
        const c = s.tapdance, made = cur?.index;
        if (made !== undefined) a.create?.('tapdance', made, () => deleteTapDance(c, made));
      } else if (removed(s, 'tapdance', cur.index)) a.undelete?.('tapdance', cur.index);
      if (!cur) continue;
      for (const [n, x] of t.taps.slice(0, 3).entries()) {
        // null: that many taps do nothing. Cleared where the keyboard has one (as the screen clears it).
        const y = x ? i(x) : cur.taps[n] ? {behaviorId: 0, param1: 0, param2: 0} : null;
        if (y && !sameBinding(y, cur.taps[n])) { a.mark('tapdance'); await setTap(s.tapdance, cur.index, (n + 1) as 1 | 2 | 3, y); }
      }
    }
  }
  if (b.combos && s.combo) {
    const g = await readComboSettings(s.combo), current = await readCombos(s.combo, g.maxCombo);
    // A combo whose behavior this firmware lacks is left out before the others are counted and placed: an empty
    // place would read back as a shorter list, and the same file would be written again each time.
    const want = b.combos.flatMap(c => { const y = i(c.binding); return y ? [{...c, binding: y}] : []; }).slice(0, g.maxCombo);
    const plain = (c: Omit<Combo, 'source' | 'index'>) => JSON.stringify([c.name ?? '', c.keys, [c.binding.behaviorId, c.binding.param1 >>> 0, c.binding.param2 >>> 0], c.layerMask >>> 0, !!c.enabled, c.timeoutMs, c.requirePriorIdleMs, c.slowRelease]);
    // The list the keyboard already has (the same combos in the same order) is left alone.
    if (current.length !== want.length || current.some((c, n) => plain(c) !== plain(want[n]))) {
      a.mark('combo');
      for (const c of current) await s.combo.call({deleteCombo: {index: c.index, persist: false}});
      for (const [index, c] of want.entries()) { await writeCombo(s.combo, {...c, index, source: 3}); if (c.name) await s.combo.call({setComboName: {index, name: c.name, persist: false}}); }
    }
  }
  if (b.keymap) {
    const writes = b.keymap.layers.flatMap((l, li) => {
      const x = targets[li];
      return !x ? [] : l.bindings.flatMap((p, position) => {
        const y = i(p), cur = x.bindings[position];
        return y && cur && (cur.behaviorId !== y.behaviorId || cur.param1 !== y.param1 || cur.param2 !== y.param2) ? [{layerId: x.id, position, binding: y}] : [];
      });
    });
    if (writes.length && !(await a.applyMany(writes))) throw Error(t('キーマップを書き換えられませんでした'));
    // (A layer the file has no name for keeps this keyboard's: a name cannot be taken away, lib/use-editor.)
    for (const [li, l] of b.keymap.layers.entries()) { const x = targets[li]; if (x && l.name && l.name !== x.name) await a.renameLayer(x.id, l.name); }
  }
  if (b.timing) {
    if (b.timing.comboMs && s.combo && (await readComboSettings(s.combo)).timeoutMs !== b.timing.comboMs) { a.mark('combo'); await setComboTimeout(s.combo, b.timing.comboMs); }
    if (b.timing.tapMs && s.tapdance && (await readTapDances(s.tapdance)).limits.intervalMs !== b.timing.tapMs) { a.mark('tapdance'); await setTapInterval(s.tapdance, b.timing.tapMs); }
  }
  if (b.holdTaps && s.holdTap) await restoreHoldTaps(b.holdTaps, s.holdTap, a);
  // (Picking the saved module again takes the pick back: useModuleChanges counts only what differs from it.)
  if (b.sockets && a.pickModule) for (const x of b.sockets) { const cur = s.sockets?.find(y => y.slot === x.slot); if (cur && !cur.missing && (cur.picked ?? cur.savedType) !== x.type) a.pickModule(x.slot, x.type); }
  if (b.pointer && s.pointer) {
    const live = await listProcessors(s.pointer);
    for (const p of b.pointer) {
      const t = live.find(x => x.name === p.name); if (!t) continue;
      // Only what differs from the keyboard, and a processor's requests together (each one is a round trip, slow over Bluetooth).
      const requests = [
        ...(p.scaleMultiplier !== t.scaleMultiplier || p.scaleDivisor !== t.scaleDivisor ? pointerSetters.scale(t.id, p.scaleMultiplier, p.scaleDivisor) : []),
        ...(p.activeLayers >>> 0 !== t.activeLayers >>> 0 ? pointerSetters.activeLayers(t.id, p.activeLayers) : []),
        ...(p.xInvert !== t.xInvert || p.yInvert !== t.yInvert ? pointerSetters.invert(t.id, p.xInvert, p.yInvert) : []),
        ...(p.axisSnapMode !== t.axisSnapMode ? pointerSetters.snap(t.id, p.axisSnapMode) : []), ...(p.tempLayerEnabled !== t.tempLayerEnabled ? pointerSetters.tempLayer(t.id, p.tempLayerEnabled) : []),
        ...(p.tempLayerLayer !== t.tempLayerLayer ? pointerSetters.tempLayerLayer(t.id, p.tempLayerLayer) : []),
        ...(p.tempLayerActivationDelayMs !== t.tempLayerActivationDelayMs ? pointerSetters.tempLayerOn(t.id, p.tempLayerActivationDelayMs) : []),
        ...(p.tempLayerDeactivationDelayMs !== t.tempLayerDeactivationDelayMs ? pointerSetters.tempLayerOff(t.id, p.tempLayerDeactivationDelayMs) : []),
        // The ball's direction, where both the file and this firmware have it.
        ...(p.rotationDegrees !== undefined && t.rotationDegrees !== undefined && p.rotationDegrees !== t.rotationDegrees ? pointerSetters.rotation(t.id, p.rotationDegrees) : []),
        ...(p.xySwapEnabled !== undefined && t.xySwapEnabled !== undefined && p.xySwapEnabled !== t.xySwapEnabled ? pointerSetters.swap(t.id, p.xySwapEnabled) : [])];
      if (!requests.length) continue;
      if (a.pointer) await a.pointer(requests); else for (const r of requests) await s.pointer.call(r);
    }
  }
  if (b.encoders && s.encoder) {
    const has = await readClicks(s.encoder).catch(() => new Map<number, number>());
    // Kept until 「キーボードに保存」 (the keyboard's value again is nothing to save); without the screen, written when it differs.
    for (const e of b.encoders) if (e.clicks && has.has(e.sensor)) { if (a.clicks) a.clicks(e.sensor, e.clicks, has.get(e.sensor)!); else if (has.get(e.sensor) !== e.clicks) await writeClicks(s.encoder, e.sensor, e.clicks); }
    for (const e of b.encoders) for (const l of e.layers) for (const dir of ['cw', 'ccw'] as const) {
      const y = i(l[dir]); if (!y) continue;
      if (a.turn) await a.turn(e.sensor, l.layer, dir, y, l[dir].tapMs); else await writeRotation(s.encoder, e.sensor, l.layer, dir, y, l[dir].tapMs);
    }
  }
  if (b.ballStraighten && s.straighten && a.stage) {
    const store = s.straighten, now = await store.list().catch(() => []);
    for (const x of b.ballStraighten) {
      const cur = now.find(i => i.key === x.name && i.source === 0)?.value;
      if (cur === undefined) continue;
      // As the ball's ratio below.
      a.stage('device', `straighten:${x.name}`, cur, x.value, {store: 'straighten', key: x.name, source: 0});
      if (cur !== x.value) await store.write(x.name, 0, x.value, false);
    }
  }
  if (b.ballRatio && s.paw && a.stage) {
    const store = s.paw, now = await store.list().catch(() => []);
    for (const x of b.ballRatio) {
      const cur = now.find(i => i.key === 'y_percent' && i.source === x.source)?.value;
      if (cur === undefined) continue;
      // As the slider: tried on the keyboard at once (in memory) and kept for 「キーボードに保存」; 破棄 puts the saved one back.
      // (Kept before it is tried, as the kinds above are marked: a try with no answer may have arrived.)
      a.stage('device', `paw:y_percent:${x.source}`, cur, x.value, {store: 'paw', key: 'y_percent', source: x.source});
      if (cur !== x.value) await store.write('y_percent', x.source, x.value, false);
    }
  }
  if (b.connection && a.stage) await restoreConnection(b.connection, s, a.stage, order);
  if (b.device) await restoreDevice(b.device, s, a);
}
