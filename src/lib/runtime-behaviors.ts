import type {SettingsClient, ZmkBinding} from '@4mplelab/keebline-zmk';
import {t} from './i18n.ts';
import {TAP_DANCE_NAME_MAX_BYTES} from './name-limits.ts';

/*
 * Combos, macros and tap dances made at runtime (cormoran's runtime-combo / runtime-macro / runtime-tapdance).
 * Changes are sent with persist: false so they work on the keyboard at once ("キーボードで試す"),
 * and are kept only after `save` — together with the keymap, from the save bar.
 */

const b = (x?: Record<string, number>): ZmkBinding => ({behaviorId: x?.behaviorId ?? 0, param1: (x?.param1 ?? 0) >>> 0, param2: (x?.param2 ?? 0) >>> 0});
const wire = (x: ZmkBinding) => ({behaviorId: x.behaviorId, param1: x.param1 >>> 0, param2: x.param2 >>> 0});

// ---- combos ----
export interface Combo {
  index: number; name: string; keys: number[]; binding: ZmkBinding; layerMask: number; enabled: boolean;
  timeoutMs: number; requirePriorIdleMs: number; slowRelease: 0 | 1 | 2; source: number;
}
export interface ComboSettings {timeoutMs: number; slowRelease: boolean; maxCombo: number; requirePriorIdleMs: number}

export async function readComboSettings(c: SettingsClient): Promise<ComboSettings> {
  const r = await c.call({getGlobalSettings: {}});
  return r.value.settings as ComboSettings;
}

/**
 * Every combo, one by one: ListCombos answers at most 16 and runtime-combo d9490e7 writes past its
 * reply when more exist, so it is never used.
 */
export async function readCombos(c: SettingsClient, max: number): Promise<Combo[]> {
  const list: Combo[] = [];
  const from = (x: Record<string, any>): Combo => ({index: x.index, name: x.name, keys: x.keyPositions, binding: b(x.behavior), layerMask: x.layerMask, enabled: x.enabled,
    timeoutMs: x.timeoutMs, requirePriorIdleMs: x.requirePriorIdleMs, slowRelease: x.slowReleaseOverride, source: x.source});
  // Up to 16 combos fit in ListCombos' reply, so one call is enough (and safe) then.
  // A deleted combo stays on the keyboard as a disabled slot (so a default combo of the keymap stays off), not
  // as an empty one: it is not listed, and its slot is free for a new combo.
  if (max <= 16) return ((await c.call({listCombos: {}})).value?.combos ?? []).filter((x: {source: number; enabled: boolean}) => x.source !== 0 && x.enabled).map(from);
  for (let index = 0; index < max; index++) {
    let r;
    try { r = await c.call({getCombo: {index}}); } catch (e) { if ((e as {unlockRequired?: boolean}).unlockRequired) throw e; continue; }
    const x = r.value?.combo;
    if (!x || x.source === 0 || !x.enabled) continue;
    list.push({index: x.index, name: x.name, keys: x.keyPositions, binding: b(x.behavior), layerMask: x.layerMask, enabled: x.enabled,
      timeoutMs: x.timeoutMs, requirePriorIdleMs: x.requirePriorIdleMs, slowRelease: x.slowReleaseOverride, source: x.source});
  }
  return list;
}

export async function writeCombo(c: SettingsClient, x: Combo) {
  await c.call({setCombo: {index: x.index, keyPositions: x.keys, behavior: wire(x.binding), layerMask: x.layerMask >>> 0, enabled: x.enabled,
    persist: false, timeoutMs: x.timeoutMs, requirePriorIdleMs: x.requirePriorIdleMs, slowReleaseOverride: x.slowRelease}});
}
export const nameCombo = (c: SettingsClient, index: number, name: string) => c.call({setComboName: {index, name, persist: false}});
export const deleteCombo = (c: SettingsClient, index: number) => c.call({deleteCombo: {index, persist: false}});
export const setComboTimeout = (c: SettingsClient, timeoutMs: number) => c.call({setTimeoutMs: {timeoutMs, persist: false}});
export const setComboPriorIdle = (c: SettingsClient, requirePriorIdleMs: number) => c.call({setRequirePriorIdleMs: {requirePriorIdleMs, persist: false}});

/** Problems that keep a combo from working, in plain words (empty when fine). */
export function comboProblems(x: Combo, all: Combo[], maxKeys = 4): string[] {
  const out: string[] = [];
  if (x.keys.length < 2) out.push(t('キーを 2 つ以上選んでください'));
  if (x.keys.length > maxKeys) out.push(t`同時に押すキーは ${maxKeys} 個までです`);
  if (!x.binding.behaviorId) out.push(t('押したときの動作を選んでください'));
  const dup = duplicateOf(x, all);
  if (dup) out.push(dup);
  return out;
}

/** The message for another combo with the same keys on a shared layer (allowed to send, but warned). */
export function duplicateOf(x: Combo, all: Combo[]): string | null {
  const same = all.find(o => o.index !== x.index && o.keys.length === x.keys.length && o.keys.every(k => x.keys.includes(k)) && (o.layerMask & x.layerMask || !o.layerMask || !x.layerMask));
  return same ? t`同じキーの組み合わせのコンボがほかにあります（${same.name || t`コンボ ${same.index}`}）` : null;
}

// ---- macros ----
export type MacroStep =
  | {kind: 'tap' | 'down' | 'up'; binding: ZmkBinding}
  | {kind: 'delay'; ms: number}
  | {kind: 'text'; keys: number[]};
export interface MacroSummary {slot: number; name: string; size: number; unsaved: boolean}
export interface MacroLimits {maxBytes: number; maxName: number; tapMs: number; maxEntries: number; poolTotal: number; poolUsed: number; keyPress: number}

export async function readMacros(c: SettingsClient): Promise<{macros: MacroSummary[]; limits: MacroLimits}> {
  const [list, global] = [await c.call({listMacros: {}}), await c.call({getMacroGlobalSettings: {}})];
  const g = global.value.settings;
  return {
    macros: (list.value.macros ?? []).map((m: Record<string, unknown>) => ({slot: m.slot, name: m.name, size: m.encodedSize, unsaved: m.hasUnsavedChanges})),
    limits: {maxBytes: list.value.maxMacroBytes, maxName: list.value.maxNameLength, tapMs: g.tapMs, maxEntries: g.maxEntries, poolTotal: g.poolBytesTotal, poolUsed: g.poolBytesUsed, keyPress: g.keyPressBehaviorId},
  };
}
export async function readMacro(c: SettingsClient, slot: number): Promise<{name: string; steps: MacroStep[]; size: number}> {
  const m = (await c.call({getMacro: {slot}})).value.macro;
  return {name: m.name, size: m.encodedSize, steps: (m.steps ?? []).map(fromWire)};
}
function fromWire(s: Record<string, any>): MacroStep {
  if (s.delay) return {kind: 'delay', ms: s.delay.delayMs};
  if (s.keyTapSequence) return {kind: 'text', keys: [...(s.keyTapSequence.packedKeys ?? [])]};
  const kind = (['tap', 'down', 'up'] as const).find(k => s[k]) ?? 'tap';
  return {kind, binding: b(s[kind])};
}
function toWire(s: MacroStep) {
  if (s.kind === 'delay') return {delay: {delayMs: s.ms}};
  if (s.kind === 'text') return {keyTapSequence: {packedKeys: Uint8Array.from(s.keys)}};
  return {[s.kind]: wire(s.binding)};
}
/**
 * Replaces the macro's steps (the firmware has no insert or move, so the whole list is written). Emptied first: the
 * keyboard checks the macro's size after every request, and old steps beside new ones can be more than it holds
 * though the new ones alone fit (two long text steps changing places).
 */
export async function writeMacroSteps(c: SettingsClient, slot: number, steps: MacroStep[]) {
  await c.call({setMacroStepCount: {slot, stepCount: 0, persist: false}});
  if (steps.length) await c.call({setMacroStepCount: {slot, stepCount: steps.length, persist: false}});
  for (const [stepIndex, s] of steps.entries()) await c.call({setMacroStep: {slot, stepIndex, step: toWire(s), persist: false}});
}
export const createMacro = (c: SettingsClient, name: string) => c.call({createMacro: {name, persist: false}});
export const renameMacro = (c: SettingsClient, oldName: string, newName: string) => c.call({renameMacro: {oldName, newName, persist: false}});
/** Deleting a macro is immediate on the keyboard (runtime-macro has no undo for it). */
export const deleteMacro = (c: SettingsClient, name: string) => c.call({deleteMacro: {name}});
export const setMacroTapMs = (c: SettingsClient, tapMs: number) => c.call({setTapMs: {tapMs, persist: false}});

/**
 * The keys a 押したまま (down) leaves pressed: no later 離す (up) of the same binding. The macro plays all at once
 * on the key press (nothing on release), so these stay pressed until another macro releases them.
 */
export function heldAtEnd(steps: MacroStep[]): ZmkBinding[] {
  const same = (a: ZmkBinding, b: ZmkBinding) => a.behaviorId === b.behaviorId && a.param1 === b.param1 && a.param2 === b.param2;
  const held: ZmkBinding[] = [];
  for (const s of steps) {
    if (s.kind === 'down' && !held.some(h => same(h, s.binding))) held.push(s.binding);
    if (s.kind === 'up') { const i = held.findIndex(h => same(h, s.binding)); if (i >= 0) held.splice(i, 1); }
  }
  return held;
}

/** The actions the steps play as, which lib/name-limits' MACRO_MAX_ACTIONS bounds: a step is one, a text step one for each character (an empty one still is a step). */
export const macroActions = (steps: MacroStep[]) => steps.reduce((n, s) => n + (s.kind === 'text' ? Math.max(1, s.keys.length) : 1), 0);

/**
 * Encoded size of the steps, as runtime-macro stores them (README "Binary Format"): a version byte, then
 * per step an opcode and base-128 varints. Used to warn before the keyboard refuses a macro.
 */
export function macroBytes(steps: MacroStep[]): number {
  const v = (n: number) => { let len = 1; n >>>= 0; while (n >= 0x80) { n >>>= 7; len++; } return len; };
  return 1 + steps.reduce((sum, s) => sum + 1 + (s.kind === 'delay' ? v(s.ms) : s.kind === 'text' ? v(s.keys.length) + s.keys.length
    : v(s.binding.behaviorId) + v(s.binding.param1) + v(s.binding.param2)), 0);
}

/** Text → packed key bytes (bit 7 = left shift, bits 0–6 = HID usage), US layout. Unsupported characters are returned. */
export function packText(text: string): {keys: number[]; rejected: string[]} {
  const keys: number[] = [], rejected: string[] = [];
  for (const ch of text) { const k = ascii[ch]; if (k === undefined) rejected.push(ch); else keys.push(k); }
  return {keys, rejected};
}
export function unpackText(keys: number[]): string {
  return keys.map(k => Object.entries(ascii).find(([, v]) => v === k)?.[0] ?? '?').join('');
}
const ascii: Record<string, number> = (() => {
  const t: Record<string, number> = {}, S = 0x80;
  for (let i = 0; i < 26; i++) { t[String.fromCharCode(97 + i)] = 4 + i; t[String.fromCharCode(65 + i)] = S | 4 + i; }
  '1234567890'.split('').forEach((d, i) => { t[d] = 0x1e + i; });
  '!@#$%^&*()'.split('').forEach((d, i) => { t[d] = S | 0x1e + i; });
  Object.assign(t, {'\n': 0x28, '\t': 0x2b, ' ': 0x2c, '-': 0x2d, '_': S | 0x2d, '=': 0x2e, '+': S | 0x2e, '[': 0x2f, '{': S | 0x2f, ']': 0x30, '}': S | 0x30,
    '\\': 0x31, '|': S | 0x31, ';': 0x33, ':': S | 0x33, "'": 0x34, '"': S | 0x34, '`': 0x35, '~': S | 0x35, ',': 0x36, '<': S | 0x36, '.': 0x37, '>': S | 0x37, '/': 0x38, '?': S | 0x38});
  return t;
})();

// ---- tap dances ----
/**
 * `broken`: the keyboard could not read it (the firmware's message). A saved tap dance whose behaviors this firmware
 * does not have, e.g. left from another firmware: listed with its name and no taps, so the others still load.
 */
export interface TapDance {index: number; name: string; taps: [ZmkBinding | null, ZmkBinding | null, ZmkBinding | null]; broken?: string}
export interface TapDanceLimits {intervalMs: number; maxEntries: number; used: number; maxName: number}

export async function readTapDances(c: SettingsClient): Promise<{list: TapDance[]; limits: TapDanceLimits}> {
  const g = (await c.call({getGlobal: {}})).value;
  const entries: {index: number; name: string}[] = [];
  let after: number | undefined;
  for (let page = 0; page < 16; page++) {
    const r = (await c.call({list: after === undefined ? {} : {afterId: after, hasAfterId: true}})).value;
    entries.push(...(r.entries ?? []));
    if (!r.hasMore) break;
    after = r.nextAfterId;
  }
  const list: TapDance[] = [];
  for (const e of entries) {
    let s;
    try { s = (await c.call({get: {index: e.index}})).value; }
    catch (err) { if ((err as {unlockRequired?: boolean}).unlockRequired) throw err; list.push({index: e.index, name: e.name, taps: [null, null, null], broken: (err as Error).message}); continue; }
    const cfg = s.config ?? {};
    const one = (x?: Record<string, number>) => (x && x.behaviorId ? b(x) : null);
    list.push({index: e.index, name: s.name || e.name, taps: [one(cfg.singleBinding), one(cfg.doubleBinding), one(cfg.tripleBinding)]});
  }
  return {list, limits: {intervalMs: g.intervalMs, maxEntries: g.maxEntries, used: g.usedEntries, maxName: Math.min(g.maxNameLength, TAP_DANCE_NAME_MAX_BYTES)}};
}
export const setTap = (c: SettingsClient, index: number, tapCount: 1 | 2 | 3, x: ZmkBinding) => c.call({set: {index, tapCount, binding: wire(x), persist: false}});
export const createTapDance = (c: SettingsClient, name: string) => c.call({create: {name, persist: false}});
export const renameTapDance = (c: SettingsClient, index: number, name: string) => c.call({rename: {index, name, persist: false}});
/** Deleting a tap dance is immediate on the keyboard. */
export const deleteTapDance = (c: SettingsClient, index: number) => c.call({delete: {index}});
export const setTapInterval = (c: SettingsClient, intervalMs: number) => c.call({setInterval: {intervalMs, persist: false}});

/** Save or drop what was sent with persist: false. */
export const saveRequest = {combo: {save: {}}, macro: {saveMacros: {}}, tapdance: {save: {}}, holdTap: {save: {}}, statusLed: {save: {}}} as const;
export const discardRequest = {combo: {discard: {}}, macro: {discardMacros: {}}, tapdance: {discard: {}}, holdTap: {discard: {}}, statusLed: {discard: {}}} as const;

// ---- hold-taps (4mplelab/zmk-feature-runtime-hold-tap) ----
/** flavor: 0 hold-preferred, 1 balanced, 2 tap-preferred, 3 tap-unless-interrupted (ZMK's order). */
export interface HoldTapParams {
  tappingTermMs: number; quickTapMs: number; requirePriorIdleMs: number; flavor: number;
  retroTap: boolean; holdWhileUndecided: boolean; holdWhileUndecidedLinger: boolean; holdTriggerOnRelease: boolean;
}
export interface HoldTap {name: string; current: HoldTapParams; defaults: HoldTapParams}
export interface HoldTaps {list: HoldTap[]; unsaved: boolean; minMs: number; maxMs: number}
const holdTaps = (v: Record<string, any>): HoldTaps => ({list: v.holdTaps ?? [], unsaved: !!v.hasUnsavedChanges, minMs: v.minMs, maxMs: v.maxMs});
export const readHoldTaps = async (c: SettingsClient) => holdTaps((await c.call({list: {}})).value);
export const setHoldTap = async (c: SettingsClient, name: string, params: HoldTapParams) => holdTaps((await c.call({set: {name, params, persist: false}})).value);
export const resetHoldTap = async (c: SettingsClient, name: string) => holdTaps((await c.call({reset: {name, persist: false}})).value);

/** Which behavior a key uses for runtime tap dances / macros (&rtd / &rmacro). The firmware may report only its name. */
export const runtimeEntryKind = (b: {alias?: string; name: string} | undefined): 'rtd' | 'rmacro' | null =>
  !b ? null : b.alias === 'rtd' || (/tap.?dance/i.test(b.name) && /runtime/i.test(b.name)) ? 'rtd' : b.alias === 'rmacro' || /runtime.?macro/i.test(b.name) ? 'rmacro' : null;
