import type {SettingsClient, ZmkBehavior, ZmkBinding} from '@4mplelab/keebline-zmk';
import type {RawLayer} from './use-editor';
import {
  createMacro, createTapDance, readCombos, readComboSettings, readMacro, readMacros, readTapDances, setComboTimeout, setTap, setTapInterval,
  writeCombo, writeMacroSteps, type Combo, type MacroStep,
} from './runtime-behaviors.ts';
import {listProcessors, pointerSetters, type Processor} from './pointer.ts';
import {readRotations, readSensors, writeRotation} from './encoder.ts';
import {t} from './i18n.ts';

/*
 * Backup file (JSON). Behavior ids are local to one firmware build, so bindings are stored with the
 * behavior's alias / name and mapped back to the ids of the keyboard being restored.
 */
export const FORMAT = '4mple-keeb-studio-backup';
/** A binding by behavior alias / name. `macro`: a runtime macro by name (its slot is looked up when restoring). */
export type Portable = {behavior: string; param1: number; param2: number; macro?: string};
export interface Backup {
  format: typeof FORMAT; version: 1; createdAt: string; keyboard: {id?: string; deviceName: string};
  keymap?: {layers: {name: string; bindings: Portable[]}[]};
  combos?: (Omit<Combo, 'binding' | 'source' | 'index'> & {binding: Portable})[];
  macros?: {name: string; steps: (MacroStep extends infer S ? S extends {binding: ZmkBinding} ? Omit<S, 'binding'> & {binding: Portable} : S : never)[]}[];
  tapdances?: {name: string; taps: (Portable | null)[]}[];
  timing?: {comboMs?: number; tapMs?: number};
  pointer?: Omit<Processor, 'id'>[];
  encoders?: {sensor: number; layers: {layer: number; cw: Portable & {tapMs: number}; ccw: Portable & {tapMs: number}}[]}[];
  appearance?: unknown;
}
export type Part = 'keymap' | 'runtime' | 'timing' | 'modules' | 'appearance';

const key = (b: ZmkBehavior) => b.alias || b.name;
const out = (behaviors: ZmkBehavior[]) => (x: ZmkBinding): Portable => ({behavior: key(behaviors.find(b => b.id === x.behaviorId) ?? {id: 0, name: '', alias: '', metadata: []}), param1: x.param1 >>> 0, param2: x.param2 >>> 0});
/** Back to this keyboard's ids; null when the firmware has no such behavior. */
export const into = (behaviors: ZmkBehavior[], macroSlots?: Map<string, number>) => (x: Portable): ZmkBinding | null => {
  if (!x.behavior) return {behaviorId: 0, param1: 0, param2: 0};
  const b = behaviors.find(b => key(b) === x.behavior) ?? behaviors.find(b => b.name === x.behavior || b.alias === x.behavior);
  if (!b) return null;
  if (x.macro !== undefined) { const slot = macroSlots?.get(x.macro); return slot === undefined ? (macroSlots ? null : {behaviorId: b.id, param1: 0, param2: 0}) : {behaviorId: b.id, param1: slot, param2: 0}; }
  return {behaviorId: b.id, param1: x.param1 >>> 0, param2: x.param2 >>> 0};
};

export interface Sources {
  deviceName: string; definitionId?: string; layers: RawLayer[]; behaviors: ZmkBehavior[];
  combo: SettingsClient | null; macro: SettingsClient | null; tapdance: SettingsClient | null;
  pointer: SettingsClient | null; encoder: SettingsClient | null; sensors: number[]; appearance?: unknown;
}

export async function collect(s: Sources, parts: Set<Part>): Promise<Backup> {
  const o = out(s.behaviors);
  const b: Backup = {format: FORMAT, version: 1, createdAt: new Date().toISOString(), keyboard: {id: s.definitionId, deviceName: s.deviceName}};
  if (parts.has('keymap')) b.keymap = {layers: s.layers.map(l => ({name: l.name, bindings: l.bindings.map(o)}))};
  if (parts.has('runtime')) {
    if (s.combo) { const g = await readComboSettings(s.combo); b.combos = (await readCombos(s.combo, g.maxCombo)).map(({index: _i, source: _s, binding, ...c}) => ({...c, binding: o(binding)})); }
    if (s.macro) {
      const {macros} = await readMacros(s.macro); b.macros = [];
      for (const m of macros) b.macros.push({name: m.name, steps: (await readMacro(s.macro, m.slot)).steps.map(x => ('binding' in x ? {...x, binding: o(x.binding)} : x)) as never});
    }
    if (s.tapdance) b.tapdances = (await readTapDances(s.tapdance)).list.filter(t => !t.broken).map(t => ({name: t.name, taps: t.taps.map(x => (x ? o(x) : null))}));
  }
  if (parts.has('timing')) b.timing = {comboMs: s.combo ? (await readComboSettings(s.combo)).timeoutMs : undefined, tapMs: s.tapdance ? (await readTapDances(s.tapdance)).limits.intervalMs : undefined};
  if (parts.has('modules')) {
    if (s.pointer) b.pointer = (await listProcessors(s.pointer)).map(({id: _id, ...p}) => p);
    if (s.encoder) {
      // Only the sensors the firmware has: LisM's firmware has one (both halves' encoders), its definition names two slots.
      const has = await readSensors(s.encoder).catch(() => null);
      b.encoders = []; for (const sensor of s.sensors.filter(x => !has || has.includes(x))) b.encoders.push({sensor, layers: (await readRotations(s.encoder, sensor)).map(r => ({layer: r.layer, cw: {...o(r.cw), tapMs: r.cw.tapMs}, ccw: {...o(r.ccw), tapMs: r.ccw.tapMs}}))}); }
  }
  if (parts.has('appearance')) b.appearance = s.appearance;
  return b;
}

export function parse(text: string): Backup {
  let b: Backup;
  try { b = JSON.parse(text); } catch { throw Error(t('ファイルを読めません（JSON ではありません）')); }
  if (b?.format !== FORMAT || b.version !== 1) throw Error(t('4mple Keeb Studio のバックアップのファイルではありません'));
  return b;
}

/** What restoring would change, in plain words, before anything is sent. */
export function preview(b: Backup, s: Sources): {lines: string[]; missing: string[]} {
  const lines: string[] = [], missing = new Set<string>(), i = into(s.behaviors);
  if (b.keymap) {
    let n = 0;
    b.keymap.layers.forEach((l, li) => l.bindings.forEach((x, p) => { const y = i(x); const cur = s.layers[li]?.bindings[p]; if (!y) missing.add(x.behavior); else if (cur && (cur.behaviorId !== y.behaviorId || cur.param1 !== y.param1 || cur.param2 !== y.param2)) n++; }));
    lines.push(t`キーマップ：${n} か所が変わります` + (b.keymap.layers.length > s.layers.length ? t`（ファイルのレイヤー ${b.keymap.layers.length} 個のうち、キーボードにある ${s.layers.length} 個まで）` : ''));
  }
  if (b.combos) lines.push(t`コンボ：${b.combos.length} 個（いまのコンボは置き換えます）`);
  if (b.macros) lines.push(t`マクロ：${b.macros.length} 個（同じ名前のものは上書き）`);
  if (b.tapdances) lines.push(t`タップダンス：${b.tapdances.length} 個（同じ名前のものは上書き）`);
  if (b.timing) lines.push(t('判定時間'));
  if (b.pointer || b.encoders) lines.push(t('モジュールとポインターの設定'));
  return {lines, missing: [...missing]};
}

export interface Apply {applyMany: (w: {layerId: number; position: number; binding: ZmkBinding}[]) => Promise<boolean>; renameLayer: (id: number, name: string) => Promise<unknown>; mark: (k: 'combo' | 'macro' | 'tapdance') => void;
  /** The trackball's settings, tried at once and kept until 「キーボードに保存」 (useModuleSettings). */
  pointer?: (requests: Record<string, unknown>[]) => Promise<void>;
  /** An encoder turn, kept until 「キーボードに保存」 (useModuleSettings). */
  turn?: (sensor: number, layer: number, direction: 'cw' | 'ccw', binding: ZmkBinding, tapMs: number) => Promise<void>;
}

/**
 * Writes the backup to the keyboard. Everything waits for 「キーボードに保存」 (the module settings too, through
 * `a.pointer` / `a.turn`; without them, as for a preset applied elsewhere, they are saved at once).
 */
export async function restore(b: Backup, s: Sources, a: Apply) {
  let i = into(s.behaviors);
  if (b.macros && s.macro) {
    for (const m of b.macros) {
      let slot = (await readMacros(s.macro)).macros.find(x => x.name === m.name)?.slot;
      if (slot === undefined) { await createMacro(s.macro, m.name); slot = (await readMacros(s.macro)).macros.find(x => x.name === m.name)?.slot; }
      if (slot === undefined) continue;
      const steps: MacroStep[] = m.steps.flatMap((x): MacroStep[] => {
        if (!('binding' in x)) return [x as MacroStep];
        const y = i(x.binding as Portable);
        return y ? [{kind: (x as {kind: 'tap' | 'down' | 'up'}).kind, binding: y}] : [];
      });
      await writeMacroSteps(s.macro, slot, steps);
    }
    a.mark('macro');
  }
  if (b.tapdances && s.tapdance) {
    for (const t of b.tapdances) {
      let index = (await readTapDances(s.tapdance)).list.find(x => x.name === t.name)?.index;
      if (index === undefined) { await createTapDance(s.tapdance, t.name); index = (await readTapDances(s.tapdance)).list.find(x => x.name === t.name)?.index; }
      if (index === undefined) continue;
      for (const [n, x] of t.taps.entries()) { const y = x && i(x); if (y) await setTap(s.tapdance, index, (n + 1) as 1 | 2 | 3, y); }
    }
    a.mark('tapdance');
  }
  // Macros first, so keys and combos bound to a macro by name find its slot.
  if (s.macro && [b.keymap?.layers.flatMap(l => l.bindings), b.combos?.map(c => c.binding)].flat(2).some(x => x?.macro !== undefined))
    i = into(s.behaviors, new Map((await readMacros(s.macro)).macros.map(m => [m.name, m.slot] as const)));
  if (b.combos && s.combo) {
    const g = await readComboSettings(s.combo), current = await readCombos(s.combo, g.maxCombo);
    for (const c of current) await s.combo.call({deleteCombo: {index: c.index, persist: false}});
    for (const [index, c] of b.combos.slice(0, g.maxCombo).entries()) { const y = i(c.binding); if (y) await writeCombo(s.combo, {...c, index, binding: y, source: 3}); if (c.name) await s.combo.call({setComboName: {index, name: c.name, persist: false}}); }
    a.mark('combo');
  }
  if (b.keymap) {
    const writes = b.keymap.layers.slice(0, s.layers.length).flatMap((l, li) => l.bindings.flatMap((x, position) => {
      const y = i(x), layerId = s.layers[li].id, cur = s.layers[li].bindings[position];
      return y && cur && (cur.behaviorId !== y.behaviorId || cur.param1 !== y.param1 || cur.param2 !== y.param2) ? [{layerId, position, binding: y}] : [];
    }));
    if (writes.length && !(await a.applyMany(writes))) throw Error(t('キーマップを書き換えられませんでした'));
    for (const [li, l] of b.keymap.layers.slice(0, s.layers.length).entries()) if (l.name !== s.layers[li].name) await a.renameLayer(s.layers[li].id, l.name);
  }
  if (b.timing) {
    if (b.timing.comboMs && s.combo) { await setComboTimeout(s.combo, b.timing.comboMs); a.mark('combo'); }
    if (b.timing.tapMs && s.tapdance) { await setTapInterval(s.tapdance, b.timing.tapMs); a.mark('tapdance'); }
  }
  if (b.pointer && s.pointer) {
    const live = await listProcessors(s.pointer);
    for (const p of b.pointer) {
      const t = live.find(x => x.name === p.name); if (!t) continue;
      for (const r of [...pointerSetters.scale(t.id, p.scaleMultiplier, p.scaleDivisor), ...pointerSetters.activeLayers(t.id, p.activeLayers), ...pointerSetters.invert(t.id, p.xInvert, p.yInvert),
        ...pointerSetters.snap(t.id, p.axisSnapMode), ...pointerSetters.tempLayer(t.id, p.tempLayerEnabled), ...pointerSetters.tempLayerLayer(t.id, p.tempLayerLayer),
        ...pointerSetters.tempLayerOn(t.id, p.tempLayerActivationDelayMs), ...pointerSetters.tempLayerOff(t.id, p.tempLayerDeactivationDelayMs)]) {
        if (a.pointer) await a.pointer([r]); else await s.pointer.call(r);
      }
    }
  }
  if (b.encoders && s.encoder) {
    for (const e of b.encoders) for (const l of e.layers) for (const dir of ['cw', 'ccw'] as const) {
      const y = i(l[dir]); if (!y) continue;
      if (a.turn) await a.turn(e.sensor, l.layer, dir, y, l[dir].tapMs); else await writeRotation(s.encoder, e.sensor, l.layer, dir, y, l[dir].tapMs);
    }
  }
}
