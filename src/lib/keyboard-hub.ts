import type {ZmkBehavior} from '@4mplelab/keebline-zmk';
import {collect, FORMAT, type Backup, type Portable, type Sources} from './backup.ts';
import {readMacros, readTapDances, runtimeEntryKind} from './runtime-behaviors.ts';
import {t} from './i18n.ts';

/*
 * KeyboardHub keymap JSON (https://abyss.keyboard-hub.com/schemas/keymap/v1.json): the file DYA Studio saves
 * and reads ("ファイルに保存" / "ファイルから適用"), and that Abyss shares. Bindings are written by meaning
 * ({type: "key", usage: 4}), not by behavior number, so they carry over between firmware builds.
 * The ZMK side follows @keyboard-hub/adapter-zmk's MAPPING.md. Not in the format: tap dances, hold-tap
 * timing, combo names / layers, the macro tap length — those stay as they are on the keyboard.
 */
export const KH_SCHEMA = 'https://abyss.keyboard-hub.com/schemas/keymap/v1.json';

type Mod = 'LCTRL' | 'LSHIFT' | 'LALT' | 'LGUI' | 'RCTRL' | 'RSHIFT' | 'RALT' | 'RGUI';
type Page = 'keyboard' | 'consumer';
export type KhBinding =
  | {type: 'key'; usage: number; usagePage?: Page; mods?: Mod[]}
  | {type: 'mt'; mod: Mod; usage: number; usagePage?: Page}
  | {type: 'lt'; layer: number; usage: number; usagePage?: Page}
  | {type: 'mo' | 'tog' | 'to' | 'sl'; layer: number}
  | {type: 'mouse_button'; button: number}
  | {type: 'mouse_move' | 'mouse_scroll'; direction: 'up' | 'down' | 'left' | 'right'; speed?: number}
  | {type: 'bluetooth'; action: 'clear' | 'next' | 'previous' | 'select' | 'clear_all' | 'disconnect'; profile?: number}
  | {type: 'output'; action: string}
  | {type: 'key_toggle' | 'sticky_key'; usage: number; usagePage?: Page; mods?: Mod[]}
  | {type: 'caps_word' | 'key_repeat' | 'grave_escape' | 'bootloader' | 'reset' | 'trans' | 'none'}
  | {type: 'macro'; macro: string}
  | {type: 'raw'; zmk?: string; label?: string};
type KhStep = {action: 'tap' | 'down' | 'up'; binding: KhBinding; tapTime?: number} | {action: 'delay'; delayTime: number};
type Dialect = {zmk?: Record<string, Record<string, unknown>>};
type KhModule =
  | {name: string; type: 'trackball'; scaleX?: number; scaleY?: number; rotation?: number; invertX?: boolean; invertY?: boolean; tempLayer?: number; activeLayers?: number[]; firmwareDialect?: Dialect}
  | {name: string; type: 'rotary_encoder'; clockwise?: KhBinding; counterClockwise?: KhBinding; firmwareDialect?: Dialect}
  | {name: string; type: string; firmwareDialect?: Dialect};
export interface KhKeymap {
  $schema: string; keyboard: string; name: string; description?: string; layout?: 'us' | 'jis';
  layers: {name: string; bindings: KhBinding[]; modules?: KhModule[]}[];
  modules?: KhModule[]; combos?: {positions: number[]; binding: KhBinding}[]; macros?: {name: string; bindings: KhStep[]}[];
}

// dt-bindings/zmk: modifier bits in the top byte of a key value, and the behaviors' constants.
const MODS: Mod[] = ['LCTRL', 'LSHIFT', 'LALT', 'LGUI', 'RCTRL', 'RSHIFT', 'RALT', 'RGUI'];
const BT = ['clear', 'next', 'previous', 'select', 'clear_all', 'disconnect'] as const;
const OUT: Record<number, string> = {0: 'toggle', 1: 'usb', 2: 'bluetooth', 3: 'none'};
const MOUSE_BITS = [1, 2, 4, 8, 16]; // button 1..5
const MOVE = 600, SCROLL = 10; // the speeds ZMK's MOVE_* / SCRL_* use

/** How each binding type is found among the firmware's behaviors: aliases first, then display names. */
const FIND: Record<string, {alias: string[]; name?: RegExp}> = {
  key: {alias: ['kp'], name: /^key press$/i}, mt: {alias: ['mt'], name: /mod.?tap/i}, lt: {alias: ['lt'], name: /layer.?tap/i},
  mo: {alias: ['mo'], name: /momentary layer/i}, tog: {alias: ['tog'], name: /toggle layer/i}, to: {alias: ['to'], name: /^to layer/i}, sl: {alias: ['sl'], name: /sticky layer/i},
  mouse_button: {alias: ['mkp'], name: /mouse (button|key)/i}, mouse_move: {alias: ['mmv'], name: /mouse move/i}, mouse_scroll: {alias: ['msc'], name: /mouse scroll/i},
  bluetooth: {alias: ['bt'], name: /^bluetooth$/i}, output: {alias: ['out'], name: /output/i}, caps_word: {alias: ['caps_word'], name: /caps.?word/i},
  key_repeat: {alias: ['key_repeat'], name: /key.?repeat/i}, key_toggle: {alias: ['kt'], name: /key toggle/i}, sticky_key: {alias: ['sk'], name: /sticky key/i},
  grave_escape: {alias: ['gresc'], name: /grave/i}, bootloader: {alias: ['bootloader'], name: /bootloader/i}, reset: {alias: ['sys_reset'], name: /^(sys_)?reset$/i},
  trans: {alias: ['trans'], name: /^transparent$/i}, none: {alias: ['none'], name: /^none$/i},
};
const typeOf = (b: ZmkBehavior): string | undefined =>
  Object.keys(FIND).find(k => FIND[k].alias.includes(b.alias)) ?? Object.keys(FIND).find(k => FIND[k].name?.test(b.name));
const find = (behaviors: ZmkBehavior[], type: string) =>
  behaviors.find(b => FIND[type]?.alias.includes(b.alias)) ?? behaviors.find(b => FIND[type]?.name?.test(b.name));
const key = (b: ZmkBehavior) => b.alias || b.name;

const signed16 = (v: number) => { const u = v & 0xffff; return u > 0x7fff ? u - 0x10000 : u; };
const usageOf = (v: number) => { const page = (v >>> 16) & 0xff; return {usage: v & 0xffff, usagePage: (page === 0x0c ? 'consumer' : 'keyboard') as Page}; };
const valueOf = (usage: number, page?: Page, mods: Mod[] = []) =>
  ((mods.reduce((m, x) => m | (1 << MODS.indexOf(x)), 0) << 24) | ((page === 'consumer' ? 0x0c : 0x07) << 16) | (usage & 0xffff)) >>> 0;
const modOf = (usage: number): Mod | undefined => (usage >= 0xe0 && usage <= 0xe7 ? MODS[usage - 0xe0] : undefined);
const modsOf = (v: number) => MODS.filter((_, i) => (v >>> 24) & (1 << i));

// ---------------- export: this keyboard → KeyboardHub ----------------

/** The keyboard's keymap, combos, macros and module settings as a KeyboardHub keymap. */
export async function exportKeyboardHub(s: Sources, name: string, layout: 'us' | 'jis'): Promise<KhKeymap> {
  const b = await collect(s, new Set(['keymap', 'runtime', 'modules']));
  const macroNames = new Map(s.macro ? (await readMacros(s.macro)).macros.map(m => [m.slot, m.name] as const) : []);
  const tapNames = new Map(s.tapdance ? (await readTapDances(s.tapdance)).list.map(x => [x.index, x.name] as const) : []);
  const byKey = new Map(s.behaviors.map(x => [key(x), x]));
  const conv = (p: Portable): KhBinding => toKh(p, byKey.get(p.behavior), macroNames, tapNames);
  const layers: KhKeymap['layers'] = (b.keymap?.layers ?? []).map(l => ({name: l.name, bindings: l.bindings.map(conv)}));
  for (const e of b.encoders ?? []) for (const r of e.layers) {
    const l = layers[r.layer]; if (!l) continue;
    (l.modules ??= []).push({name: `encoder-${e.sensor}`, type: 'rotary_encoder', clockwise: conv(r.cw), counterClockwise: conv(r.ccw),
      firmwareDialect: {zmk: {cormoran_rsr: {sensorIndex: e.sensor, ...(r.cw.tapMs ? {clockwiseTapMs: r.cw.tapMs} : {}), ...(r.ccw.tapMs ? {counterClockwiseTapMs: r.ccw.tapMs} : {})}}}});
  }
  return {
    $schema: KH_SCHEMA, keyboard: s.deviceName.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, layout, layers,
    modules: (b.pointer ?? []).map((p, id) => ({
      name: p.name, type: 'trackball', scaleX: p.scaleDivisor ? p.scaleMultiplier / p.scaleDivisor : p.scaleMultiplier, scaleY: p.scaleDivisor ? p.scaleMultiplier / p.scaleDivisor : p.scaleMultiplier,
      invertX: p.xInvert, invertY: p.yInvert, ...(p.tempLayerEnabled ? {tempLayer: p.tempLayerLayer} : {}),
      ...(p.activeLayers ? {activeLayers: Array.from({length: 32}, (_, i) => i).filter(i => (p.activeLayers >>> i) & 1)} : {}),
      firmwareDialect: {zmk: {cormoran_rip: {processorId: id, scaleMultiplier: p.scaleMultiplier, scaleDivisor: p.scaleDivisor, axisSnapMode: p.axisSnapMode, xyToScrollEnabled: p.xyToScrollEnabled,
        tempLayerActivationDelayMs: p.tempLayerActivationDelayMs, tempLayerDeactivationDelayMs: p.tempLayerDeactivationDelayMs}}},
    })),
    combos: (b.combos ?? []).filter(c => c.enabled && c.keys.length >= 2).map(c => ({positions: c.keys, binding: conv(c.binding)})),
    macros: (b.macros ?? []).map(m => ({name: m.name, bindings: m.steps.flatMap((x): KhStep[] => {
      if (x.kind === 'delay') return [{action: 'delay', delayTime: x.ms}];
      // Typed text: each character one key tap (bit 7 = with Shift), as KeyboardHub has no text step.
      if (x.kind === 'text') return x.keys.map(k => ({action: 'tap' as const, binding: {type: 'key' as const, usage: k & 0x7f, ...(k & 0x80 ? {mods: ['LSHIFT' as Mod]} : {})}}));
      return [{action: x.kind, binding: conv(x.binding as Portable)}];
    })})),
  };
}

export function toKh(p: Portable, b: ZmkBehavior | undefined, macros: Map<number, string>, taps: Map<number, string>): KhBinding {
  const kind = runtimeEntryKind(b);
  if (kind === 'rmacro' && macros.has(p.param1)) return {type: 'macro', macro: macros.get(p.param1)!};
  const raw = (): KhBinding => ({type: 'raw', zmk: `&${b?.alias || (b?.name ?? 'behavior').toLowerCase().replace(/[^a-z0-9]+/g, '_')}${[p.param1, p.param2].filter((v, i) => v || i === 0 && b?.metadata.some(m => m.param1.length)).map(v => ` ${v}`).join('')}`,
    label: kind === 'rtd' ? taps.get(p.param1) : kind === 'rmacro' ? macros.get(p.param1) : b?.name});
  switch (b && typeOf(b)) {
    case 'key': { const u = usageOf(p.param1), mods = modsOf(p.param1); return {type: 'key', ...u, ...(mods.length ? {mods} : {})}; }
    case 'key_toggle': case 'sticky_key': { const u = usageOf(p.param1), mods = modsOf(p.param1); return {type: typeOf(b!) as 'key_toggle', ...u, ...(mods.length ? {mods} : {})}; }
    case 'mt': { const mod = modOf(p.param1 & 0xffff); return mod ? {type: 'mt', mod, ...usageOf(p.param2)} : raw(); }
    case 'lt': return {type: 'lt', layer: p.param1, ...usageOf(p.param2)};
    case 'mo': case 'tog': case 'to': case 'sl': return {type: typeOf(b!) as 'mo', layer: p.param1};
    case 'mouse_button': { const n = MOUSE_BITS.indexOf(p.param1); return n >= 0 ? {type: 'mouse_button', button: n + 1} : raw(); }
    case 'mouse_move': case 'mouse_scroll': {
      const x = signed16(p.param1 >>> 16), y = signed16(p.param1), scroll = typeOf(b!) === 'mouse_scroll';
      if (!x === !y) return raw();
      // ZMK: X right +, Y down + for moves; for scrolls Y up +.
      const direction = x ? (x > 0 ? 'right' : 'left') : scroll ? (y > 0 ? 'up' : 'down') : (y > 0 ? 'down' : 'up');
      return {type: scroll ? 'mouse_scroll' : 'mouse_move', direction, speed: Math.abs(x || y)};
    }
    case 'bluetooth': { const action = BT[p.param1]; return action ? {type: 'bluetooth', action, ...(['clear', 'select', 'disconnect'].includes(action) ? {profile: p.param2} : {})} : raw(); }
    case 'output': return OUT[p.param1] ? {type: 'output', action: OUT[p.param1]} : raw();
    case 'caps_word': case 'key_repeat': case 'grave_escape': case 'bootloader': case 'reset': case 'trans': case 'none': return {type: typeOf(b!) as 'none'};
    default: return raw();
  }
}

// ---------------- import: KeyboardHub → a backup for this keyboard ----------------

export function isKeyboardHub(v: unknown): v is KhKeymap {
  return !!v && typeof v === 'object' && Array.isArray((v as KhKeymap).layers) && (String((v as KhKeymap).$schema ?? '').includes('keyboard-hub') || 'keyboard' in (v as object));
}

/**
 * A backup of this keyboard made from a KeyboardHub keymap, to go through the usual preview and restore.
 * `notes` lists what could not be carried over.
 */
export function fromKeyboardHub(doc: KhKeymap, s: Sources): {backup: Backup; notes: string[]} {
  const notes = new Set<string>();
  const conv = (x: KhBinding | undefined): Portable | null => {
    if (!x) return null;
    const r = fromKh(x, s.behaviors);
    if (!r) notes.add(x.type === 'raw' ? (x.label || x.zmk || 'raw') : x.type);
    return r;
  };
  const trans = find(s.behaviors, 'trans');
  const keep = (x: Portable | null): Portable => x ?? {behavior: trans ? key(trans) : '', param1: 0, param2: 0};
  const backup: Backup = {format: FORMAT, version: 1, createdAt: new Date().toISOString(), keyboard: {deviceName: s.deviceName},
    keymap: {layers: doc.layers.map(l => ({name: l.name, bindings: l.bindings.map(x => keep(conv(x)))}))}};
  if (doc.combos) backup.combos = doc.combos.flatMap(c => { const b = conv(c.binding); return b ? [{name: '', keys: c.positions, binding: b, layerMask: 0, enabled: true, timeoutMs: 0, requirePriorIdleMs: 0, slowRelease: 0}] : []; });
  type Step = {kind: 'delay'; ms: number} | {kind: 'tap' | 'down' | 'up'; binding: Portable};
  if (doc.macros) backup.macros = doc.macros.map(m => ({name: m.name, steps: m.bindings.flatMap((x): Step[] => {
    if (x.action === 'delay') return [{kind: 'delay', ms: x.delayTime}];
    const b = conv(x.binding);
    return b ? [{kind: x.action, binding: b}] : [];
  })})) as Backup['macros'];
  const encoders = new Map<number, NonNullable<Backup['encoders']>[number]>();
  doc.layers.forEach((l, layer) => (l.modules ?? []).forEach(m => {
    if (m.type !== 'rotary_encoder') return;
    const e = m as Extract<KhModule, {type: 'rotary_encoder'}>, d = e.firmwareDialect?.zmk?.cormoran_rsr ?? {};
    const sensor = Number(d.sensorIndex ?? s.sensors[0] ?? 0), cw = conv(e.clockwise), ccw = conv(e.counterClockwise);
    if (!cw || !ccw) return;
    if (!encoders.has(sensor)) encoders.set(sensor, {sensor, layers: []});
    encoders.get(sensor)!.layers.push({layer, cw: {...cw, tapMs: Number(d.clockwiseTapMs ?? 0)}, ccw: {...ccw, tapMs: Number(d.counterClockwiseTapMs ?? 0)}});
  }));
  if (encoders.size) backup.encoders = [...encoders.values()].filter(e => s.sensors.includes(e.sensor));
  const balls = (doc.modules ?? []).filter(m => m.type === 'trackball') as Extract<KhModule, {type: 'trackball'}>[];
  if (balls.length) backup.pointer = balls.map(m => {
    const d = m.firmwareDialect?.zmk?.cormoran_rip ?? {}, [mul, div] = d.scaleMultiplier ? [Number(d.scaleMultiplier), Number(d.scaleDivisor ?? 1)] : fraction(m.scaleX ?? 1);
    return {name: m.name, scaleMultiplier: mul, scaleDivisor: div, xInvert: !!m.invertX, yInvert: !!m.invertY,
      tempLayerEnabled: m.tempLayer !== undefined, tempLayerLayer: m.tempLayer ?? 0,
      tempLayerActivationDelayMs: Number(d.tempLayerActivationDelayMs ?? 0), tempLayerDeactivationDelayMs: Number(d.tempLayerDeactivationDelayMs ?? 0),
      activeLayers: (m.activeLayers ?? []).reduce((v, i) => (v | (1 << i)) >>> 0, 0), axisSnapMode: Number(d.axisSnapMode ?? 0), xyToScrollEnabled: !!d.xyToScrollEnabled};
  });
  return {backup, notes: [...notes]};
}

function fromKh(x: KhBinding, behaviors: ZmkBehavior[]): Portable | null {
  if (x.type === 'macro') { const b = behaviors.find(y => runtimeEntryKind(y) === 'rmacro'); return b ? {behavior: key(b), param1: 0, param2: 0, macro: x.macro} : null; }
  if (x.type === 'raw') {
    // "&alias 1 2": usable when this firmware has a behavior of that alias.
    const m = /^&(\S+)((?:\s+-?\d+){0,2})\s*$/.exec(x.zmk ?? '');
    const b = m && behaviors.find(y => y.alias === m[1]);
    if (!m || !b) return null;
    const [p1 = 0, p2 = 0] = m[2].trim().split(/\s+/).filter(Boolean).map(Number);
    return {behavior: key(b), param1: p1 >>> 0, param2: p2 >>> 0};
  }
  const b = find(behaviors, x.type);
  if (!b) return null;
  const at = (param1: number, param2 = 0): Portable => ({behavior: key(b), param1: param1 >>> 0, param2: param2 >>> 0});
  switch (x.type) {
    case 'key': case 'key_toggle': case 'sticky_key': return at(valueOf(x.usage, x.usagePage, x.mods));
    case 'mt': return at(valueOf(0xe0 + MODS.indexOf(x.mod)), valueOf(x.usage, x.usagePage));
    case 'lt': return at(x.layer, valueOf(x.usage, x.usagePage));
    case 'mo': case 'tog': case 'to': case 'sl': return at(x.layer);
    case 'mouse_button': return MOUSE_BITS[x.button - 1] ? at(MOUSE_BITS[x.button - 1]) : null;
    case 'mouse_move': case 'mouse_scroll': {
      const scroll = x.type === 'mouse_scroll', v = x.speed ?? (scroll ? SCROLL : MOVE);
      const dx = x.direction === 'right' ? v : x.direction === 'left' ? -v : 0;
      const dy = x.direction === 'up' ? (scroll ? v : -v) : x.direction === 'down' ? (scroll ? -v : v) : 0;
      return at(((dx & 0xffff) << 16 | (dy & 0xffff)) >>> 0);
    }
    case 'bluetooth': return at(BT.indexOf(x.action), x.profile ?? 0);
    case 'output': { const n = Number(Object.keys(OUT).find(k => OUT[Number(k)] === x.action)); return Number.isNaN(n) ? null : at(n); }
    default: return at(0);
  }
}

/** A decimal scale as multiplier / divisor (the trackball's settings take whole numbers). */
function fraction(v: number): [number, number] {
  for (const div of [1, 2, 3, 4, 5, 8, 10, 16, 20, 25, 50, 100]) { const mul = v * div; if (Math.abs(mul - Math.round(mul)) < 1e-6) return [Math.round(mul), div]; }
  return [Math.round(v * 100), 100];
}

/** Plain words for the preview: what the KeyboardHub file does not carry, so those stay as they are. */
export const notCarried = () => [t('タップダンス・判定時間・コンボの名前と使うレイヤー・マクロの押す長さは、この形式に入らないため変わりません。')];
