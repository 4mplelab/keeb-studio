import type {Snapshot} from '@4mplelab/keebline';
import type {ZmkBinding} from '@4mplelab/keebline-zmk';
import {textResult, type ToolInfo, type ToolResult} from '../../mcp/core/protocol.ts';
import {collect, FORMAT, into, out, restore, shownMacros, shownTapDances, type Apply, type Backup, type Part, type Portable, type Sources} from './backup.ts';
import {shownPower} from './backup-settings.ts';
import {bindingProblem, exportKeyboardHub, fromKhExact, namedBehaviors, toKhExact, typeOf, type KhBinding, type KhExact} from './keyboard-hub.ts';
import {heldAtEnd, macroActions, macroBytes, packText, readCombos, readComboSettings, readHoldTaps, readMacros, readTapDances, runtimeEntryKind, unpackText, type MacroStep} from './runtime-behaviors.ts';
import {listProcessors} from './pointer.ts';
import {readProfiles} from './device.ts';
import {JIS_MAP, readLayoutShift, SWAP_MAP} from './layout-shift.ts';
import {NAME_MAX_BYTES, TX_LEVELS} from './ble-radio.ts';
import {COMBO_NAME_MAX_BYTES, COMBO_NAME_MAX_CHARS, MACRO_MAX_ACTIONS, nameBytes, PROFILE_NAME_MAX_BYTES} from './name-limits.ts';
import {unlockReach} from './unlock.ts';
import type {Change, RawLayer} from './use-editor.ts';

/*
 * The tools an AI can use (MCP, through a relay: lib/ai-link). The same list for every relay — Cloudflare, this
 * computer, a desktop app or WebMCP. What they say is for the AI, so it is in English.
 * Every change goes where the screen's changes go: tried on the keyboard at once, kept until the user presses
 * 「キーボードに保存」 (no tool saves), and taken back by 破棄 or undo.
 */
export interface ToolContext {
  snapshot: Snapshot | null;
  /** The connection: connecting / ready / locked / … (null: not connected). */
  state: string | null;
  transport: string | null;
  /** The keyboard's model in this app's definitions (LisM, LisM Pro…). */
  model?: string;
  /** Set once the keyboard is unlocked and read (what バックアップ uses). */
  sources: Sources | null;
  layout: 'us' | 'jis';
  /** The sample keyboard (キーボードなしで試す): the tools work, and say it is a sample. */
  demo?: boolean;
  /** Set with `sources`: how the tools change the keyboard (the functions the backup restore uses). */
  edit?: AiEdit | null;
}
export interface AiEdit {
  apply: Apply;
  removeLayer: (index: number) => Promise<unknown>;
  /** 破棄 (the save button's menu): every unsaved change, of every page. Resolves false when the keymap could not be put back. */
  discard: () => Promise<boolean | void>;
  /** What is not saved yet: the keys, and the rest in the save bar's words. */
  unsaved: () => {keys: Change[]; other: string[]; fromKeyboard: boolean};
  /** Shows 「AI が変更しました」 on the screen. */
  notify: () => void;
  /** The longest layer name the keyboard takes, in bytes of UTF-8 (0: no limit known). */
  maxLayerName?: number;
  /** The module types a socket can have (the keyboard definition's), when the keyboard has sockets. */
  moduleTypes?: string[];
}

type Args = Record<string, unknown>;
interface Tool extends ToolInfo { run(ctx: ToolContext, args: Args): Promise<ToolResult> | ToolResult }

const NOT_CONNECTED = 'No keyboard is connected in Keeb Studio. Ask the user to connect the keyboard (the 接続 / Connect button), then try again.';
const LOCKED = 'The keyboard is locked. Ask the user to unlock ZMK Studio on the keyboard (press its unlock key), then try again.';
const READING = 'The keyboard is unlocked, but Keeb Studio has not read its keymap yet. Try again in a few seconds; if this goes on, ask the user to look at Keeb Studio (connecting the keyboard again reads it again).';
const DEMO = 'This is Keeb Studio\'s sample keyboard: it cannot be changed. Ask the user to connect a real keyboard.';
const NOT_SAVED = 'the user saves it with 「キーボードに保存」, or takes every unsaved change back with 破棄 (Discard, in the save button\'s menu).';
const SAVED_BY_USER = `It is tried on the keyboard now and not saved: ${NOT_SAVED}`;
/**
 * Settings whose firmware modules save every write at once: Keeb Studio keeps a change to them on its screen and
 * writes it when the user saves, so until then the keyboard still works the old way.
 */
const KEPT = ['encoders', 'sockets', 'connection', 'device.power', 'device.pro'];
const KEPT_HELP = `${KEPT.join(', ')} are kept on Keeb Studio's screen and start working on the keyboard only when the user saves; everything else is tried on the keyboard at once.`;
/** What was asked cannot be done as given (not a failure of the keyboard): thrown before anything is written. */
class Refused extends Error {}
const json = (v: unknown) => textResult(JSON.stringify(v));
const fail = (text: string) => textResult(text, true);
const connected = (c: ToolContext) => !!c.snapshot && (c.state === 'ready' || c.state === 'locked');
const isDemo = (c: ToolContext) => !!(c.demo || c.snapshot?.demo);
const DEMO_READ = 'This is Keeb Studio\'s sample keyboard: these tools read only its layers (list_layers) and key positions with their labels (get_key_positions), not its keymap or settings. Ask the user to connect a real keyboard.';
/** Why the keymap cannot be read (or changed) now, or null. */
const blocked = (c: ToolContext, change = false) =>
  !connected(c) ? NOT_CONNECTED : isDemo(c) ? (change ? DEMO : !c.sources ? DEMO_READ : null) : !c.sources || (change && !c.edit) ? (c.state === 'ready' ? READING : LOCKED) : null;
/** A layer index or key position as given: a whole number, or -1 (null or "" would otherwise count as 0). */
const indexOf = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : -1);
const noLayer = (v: unknown, count: number) => `No layer ${JSON.stringify(v)}: layers are whole numbers 0 to ${count - 1} (the index in list_layers).`;
const PARTLY = 'get_changes lists what is not saved, and discard_changes takes it all back.';

/**
 * What the tools leave to the user, on purpose or because they cannot: given with get_keyboard, so the AI can say
 * why and where the user does it (Keeb Studio's page names, in Japanese as on the screen).
 */
export const LIMITS = [
  {what: 'Save to the keyboard', why: 'The user checks the changes before saving them.', user: 'Press 「キーボードに保存」 at the top right; 「変更を見る」 in its menu lists the changes.'},
  {what: 'Connect the keyboard, or unlock it', why: 'The browser and ZMK Studio need the user to do it.', user: 'Connect from Keeb Studio\'s start screen; unlock by pressing the keyboard\'s Studio unlock key.'},
  {what: 'Update the firmware', why: 'It cannot be undone, and the keyboard restarts.', user: 'The 「本体」 page, 「FW（ファームウェア）」.'},
  {what: 'Pair, or remove a Bluetooth pairing', why: 'It cannot be undone, and the other device must be paired again.', user: 'The 「接続」 page (「登録を解除」).'},
  {what: 'Remove a macro or a tap dance', why: 'Keys bound to it would be left broken; the screen takes it off those keys too.', user: 'The 「コンボ・マクロ」 page.'},
  {what: 'How long a macro presses each key; putting a setting back to the firmware\'s value', why: 'These tools do not have them.', user: 'The 「コンボ・マクロ」 page (the press length); the 「判定時間」 and 「LED」 pages (back to the firmware\'s value).'},
  {what: 'The trackpad\'s settings, and Keeb Studio\'s own look (theme, key colours, notation)', why: 'They are not keyboard settings these tools reach.', user: 'The 「トラックパッド」 and 「設定」 pages.'},
  {what: 'Behaviors the firmware does not have, or more layers than it has room for', why: 'Only a new firmware build adds them.', user: 'Build the firmware with them (zmk-config).'},
  {what: 'See what the user types', why: 'Keystrokes are not given to the AI.', user: '—'},
];

const noArgs = {type: 'object' as const, properties: {}, additionalProperties: false};
const READ = {readOnlyHint: true, openWorldHint: false};
const WRITE = {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false};
const BINDING = {type: 'object', description: 'A KeyboardHub binding (see list_behaviors), e.g. {"type":"key","usage":4} for A.'};
const LAYER = {type: 'integer', minimum: 0, description: 'The layer\'s index (list_layers).'};

/**
 * Whether Studio Unlock can still be pressed after a change (`layers`: the keymap as it will be; the combos and tap
 * dances as the keyboard has them now). Saved without it, the keyboard cannot be unlocked again without a settings
 * reset. The user is asked when saving (as for changes made on the screen); the AI is told here, so it can put it back.
 */
async function unlockCheck(s: Sources, layers: RawLayer[]): Promise<string | null> {
  const combos = s.combo ? await readCombos(s.combo, (await readComboSettings(s.combo)).maxCombo).catch(() => undefined) : undefined;
  const tapDances = s.tapdance ? await shownTapDances(s).catch(() => undefined) : undefined;
  const r = unlockReach(layers, s.behaviors, {combos, tapDances});
  if (!r || r.state === 'reachable') return null;
  return `WARNING: after this change no key can press Studio Unlock${r.state === 'unreachable' ? ` (it is on layer "${r.layer}", but no layer key leads there from the base layer)` : ''}. If the user saves it, the keyboard cannot be unlocked next time, and only a firmware that resets the settings brings it back. Put a Studio Unlock key back (or a way to its layer) unless the user really wants this, and tell the user.`;
}

/**
 * What the screen checks before writing (コンボ・マクロ), for settings the AI sends: errors stop the change before
 * anything is written; warnings are allowed, as on the screen, and told to the AI.
 */
async function checkSettings(b: Backup, given: Args, s: Sources, c: ToolContext): Promise<{errors: string[]; warnings: string[]}> {
  const errors: string[] = [], warnings: string[] = [], zmk = into(s.behaviors), keyCount = c.snapshot!.keys.length;
  const bytes = nameBytes;
  /** A whole number from min to max, or an error naming it. `also`: other values allowed (-1 for off…). */
  const int = (what: string, v: unknown, min: number, max: number, also: number[] = []) => {
    if (v === undefined) return;
    if (!(typeof v === 'number' && Number.isInteger(v) && ((v >= min && v <= max) || also.includes(v)))) errors.push(`${what}: a whole number from ${min} to ${max}${also.length ? ` (or ${also.join(', ')})` : ''}, not ${JSON.stringify(v)}.`);
  };
  const oneOf = (what: string, v: unknown, list: readonly unknown[]) => { if (v !== undefined && !list.includes(v)) errors.push(`${what}: one of ${list.join(', ')}, not ${JSON.stringify(v)}.`); };
  const bool = (what: string, v: unknown) => { if (v !== undefined && typeof v !== 'boolean') errors.push(`${what}: true or false, not ${JSON.stringify(v)}.`); };
  /** A field an entry must give: int and oneOf pass a missing one (for the fields that may be left out), and it would be written as 0 or skipped. */
  const must = (what: string, v: unknown) => { if (v === undefined) errors.push(`${what}: missing.`); };
  /** A setting that is not there would be dropped without a word: only these names. */
  const only = (what: string, v: unknown, keys: readonly string[]) => {
    const extra = Object.keys((v ?? {}) as object).filter(k => !keys.includes(k));
    if (extra.length) errors.push(`${what}: no setting named ${extra.join(', ')} (it has ${keys.join(', ')}).`);
  };
  const layerIds = s.layers.map(l => l.id), lastLayer = s.layers.length - 1;
  // A binding that runs a macro names it: the macro must be on the keyboard, or made by this same change.
  const used = [b.combos?.map(x => x.binding), b.tapdances?.flatMap(d => (Array.isArray(d.taps) ? d.taps : [])), b.encoders?.flatMap(e => (e.layers ?? []).flatMap(l => [l.cw, l.ccw])),
    b.macros?.flatMap(m => (Array.isArray(m.steps) ? m.steps : []).map(x => ('binding' in x ? x.binding as Portable : null)))].flat(2).flatMap(x => (x?.macro !== undefined ? [x.macro] : []));
  if (used.length) {
    const have = new Set([...(await shownMacros(s)).map(m => m.name), ...(b.macros ?? []).map(m => m.name)]);
    for (const name of new Set(used)) if (!have.has(name)) errors.push(`No macro named "${name}" (list_behaviors lists them; apply_settings makes one with macros).`);
  }
  if (b.combos) {
    if (!s.combo) errors.push('combos: this firmware has no runtime combos.');
    else {
      const max = (await readComboSettings(s.combo)).maxCombo;
      if (b.combos.length > max) errors.push(`combos: the keyboard has room for ${max} combos, not ${b.combos.length}.`);
    }
    b.combos.forEach((c, i) => {
      int(`combos[${i}].timeoutMs`, c.timeoutMs, 0, 2000); int(`combos[${i}].requirePriorIdleMs`, c.requirePriorIdleMs, 0, 2000);
      int(`combos[${i}].slowRelease`, c.slowRelease, 0, 2); int(`combos[${i}].layerMask`, c.layerMask, 0, 0xffffffff);
      only(`combos[${i}]`, c, ['name', 'keys', 'binding', 'layerMask', 'enabled', 'timeoutMs', 'requirePriorIdleMs', 'slowRelease']); bool(`combos[${i}].enabled`, c.enabled);
      if (typeof c.name !== 'string' || c.name.length > COMBO_NAME_MAX_CHARS || bytes(c.name) > COMBO_NAME_MAX_BYTES) errors.push(`combos[${i}].name: up to ${COMBO_NAME_MAX_CHARS} characters (and ${COMBO_NAME_MAX_BYTES} bytes: a Japanese character is 3).`);
      if (new Set(c.keys).size !== c.keys.length) errors.push(`combos[${i}]: the same key twice.`);
      if (c.keys.length > 4) errors.push(`combos[${i}]: at most 4 keys pressed together.`);
      if (c.keys.some(k => !(Number.isInteger(k) && k >= 0 && k < keyCount))) errors.push(`combos[${i}]: key positions are 0 to ${keyCount - 1}.`);
      const j = b.combos!.findIndex((o, n) => n < i && o.keys.length === c.keys.length && o.keys.every(k => c.keys.includes(k)) && (!o.layerMask || !c.layerMask || (o.layerMask & c.layerMask)));
      if (j >= 0) warnings.push(`combos[${i}] has the same keys as combos[${j}] on a shared layer: only one of them runs.`);
    });
  }
  if (b.macros) {
    if (!s.macro) errors.push('macros: this firmware has no runtime macros.');
    else {
      const {limits, macros: have} = await readMacros(s.macro);
      const made = new Set(b.macros.map(m => m.name).filter(n => !have.some(x => x.name === n))).size;
      if (made && have.length + made > limits.maxEntries) errors.push(`macros: the keyboard has room for ${limits.maxEntries} macros (it has ${have.length}), so ${made} more do not fit.`);
      for (const m of b.macros) {
        only(`macro "${m.name}"`, m, ['name', 'steps']);
        if (typeof m.name !== 'string' || !m.name || bytes(m.name) > limits.maxName) errors.push(`macro ${JSON.stringify(m.name)}: a name of 1 to ${limits.maxName} bytes (UTF-8; a Japanese character is 3).`);
        const stepOk = (x: {kind?: string; binding?: unknown; ms?: unknown}) => (x?.kind === 'delay' ? Number.isInteger(x.ms) && (x.ms as number) >= 0 && (x.ms as number) <= 10000 : x?.kind === 'text' ? true : ['tap', 'down', 'up'].includes(x?.kind ?? '') && !!x.binding);
        if (!Array.isArray(m.steps) || !m.steps.every(stepOk)) { errors.push(`macro "${m.name}": each step is {"kind":"tap"|"down"|"up","binding":…}, {"kind":"delay","ms":…} (0 to 10000) or {"kind":"text","text":"…"}.`); continue; }
        const steps = m.steps.map(x => ('binding' in x ? {...x, binding: zmk(x.binding as Portable) ?? {behaviorId: 0, param1: 0, param2: 0}} : x)) as MacroStep[];
        if (macroBytes(steps) > limits.maxBytes) errors.push(`macro "${m.name}": too long (${macroBytes(steps)} of ${limits.maxBytes} bytes): use fewer steps.`);
        // (The keyboard would refuse it as "pool full", which sends one looking at the other macros.)
        if (macroActions(steps) > MACRO_MAX_ACTIONS) errors.push(`macro "${m.name}": a macro runs up to ${MACRO_MAX_ACTIONS} actions — a step is one, a text step one for each character — and this one has ${macroActions(steps)}: shorten it, or split it into two macros (a key runs one macro).`);
        const held = heldAtEnd(steps).length;
        if (held) warnings.push(`macro "${m.name}" ends with ${held} key(s) still held (a down with no up): they stay pressed until another macro releases them. Add the up steps unless that is meant.`);
      }
    }
  }
  if (b.tapdances) {
    if (!s.tapdance) errors.push('tapdances: this firmware has no runtime tap dances.');
    else {
      const {limits, list: have} = await readTapDances(s.tapdance);
      const made = new Set(b.tapdances.map(d => d.name).filter(n => !have.some(x => x.name === n))).size;
      if (made && limits.used + made > limits.maxEntries) errors.push(`tapdances: the keyboard has room for ${limits.maxEntries} tap dances (it has ${limits.used}), so ${made} more do not fit.`);
      for (const d of b.tapdances) {
        only(`tap dance "${d.name}"`, d, ['name', 'taps']);
        if (typeof d.name !== 'string' || !d.name || bytes(d.name) > limits.maxName) errors.push(`tap dance ${JSON.stringify(d.name)}: a name of 1 to ${limits.maxName} bytes (UTF-8; a Japanese character is 3).`);
        if (!Array.isArray(d.taps) || d.taps.length > 3) errors.push(`tap dance "${d.name}": taps is a list of up to 3 (1, 2 and 3 taps).`);
      }
    }
  }
  // The rest: the limits the screens have (判定時間・モジュール・接続・本体・LED). Staged settings are written only on
  // 「キーボードに保存」, so a bad value would fail there, long after the AI was told it worked.
  if (b.timing) { only('timing', b.timing, ['comboMs', 'tapMs']); int('timing.comboMs', b.timing.comboMs, 10, 200); int('timing.tapMs', b.timing.tapMs, 50, 600); }
  // Hold-taps and pointers: what the AI gave is checked (the fields filled in are the keyboard's own).
  if (Array.isArray(given.holdTaps) && s.holdTap) {
    const {minMs, maxMs, list} = await readHoldTaps(s.holdTap);
    for (const h of given.holdTaps as {name: string; params?: Record<string, unknown>}[]) {
      const p = h.params ?? {}, at = `holdTaps "${h.name}"`;
      only(at, h, ['name', 'params']); only(`${at}.params`, p, Object.keys(list.find(x => x.name === h.name)?.current ?? p));
      for (const k of ['retroTap', 'holdWhileUndecided', 'holdWhileUndecidedLinger', 'holdTriggerOnRelease']) bool(`${at}.${k}`, p[k]);
      int(`${at}.tappingTermMs`, p.tappingTermMs, minMs, maxMs); int(`${at}.quickTapMs`, p.quickTapMs, 0, maxMs, [-1]);
      int(`${at}.requirePriorIdleMs`, p.requirePriorIdleMs, 0, maxMs, [-1]); int(`${at}.flavor`, p.flavor, 0, 3);
    }
  }
  const processors = Array.isArray(given.pointer) && s.pointer ? await listProcessors(s.pointer) : [];
  for (const sent of (Array.isArray(given.pointer) ? given.pointer : []) as Record<string, unknown>[]) {
    const at = `pointer "${sent.name}"`, cur = processors.find(x => x.name === sent.name) as Record<string, unknown> | undefined;
    // Only what would change is checked: an entry sent back as it was read is fine as it is (a layer since removed…).
    const p = Object.fromEntries(Object.entries(sent).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(cur?.[k])));
    // rotationDegrees and xySwapEnabled are written only where the firmware reports them.
    for (const k of ['rotationDegrees', 'xySwapEnabled']) if (p[k] !== undefined && cur && cur[k] === undefined) errors.push(`${at}.${k}: this firmware does not have it.`);
    for (const k of ['xInvert', 'yInvert', 'tempLayerEnabled', 'xySwapEnabled']) bool(`${at}.${k}`, p[k]);
    const fixed = Object.keys(p).filter(k => k !== 'name' && !POINTER_FIELDS.includes(k));
    if (fixed.length) errors.push(`${at}: ${fixed.join(', ')} cannot be changed here (only ${POINTER_FIELDS.join(', ')}).`);
    int(`${at}.scaleMultiplier`, p.scaleMultiplier, 1, 10000); int(`${at}.scaleDivisor`, p.scaleDivisor, 1, 10000); int(`${at}.axisSnapMode`, p.axisSnapMode, 0, 2);
    int(`${at}.activeLayers`, p.activeLayers, 0, 0xffffffff); oneOf(`${at}.tempLayerLayer (a layer id)`, p.tempLayerLayer, layerIds);
    int(`${at}.tempLayerActivationDelayMs`, p.tempLayerActivationDelayMs, 0, 2000); int(`${at}.tempLayerDeactivationDelayMs`, p.tempLayerDeactivationDelayMs, 50, 5000);
    // As the screen's slider; 270 is what an older version wrote for −90.
    int(`${at}.rotationDegrees`, p.rotationDegrees, -180, 180, [270]);
  }
  for (const e of b.encoders ?? []) {
    // The firmware takes 1 to 8 (ZMK_RUNTIME_SENSOR_ROTATE_MAX_CLICKS); it is written on 「キーボードに保存」, so a larger one would fail there.
    int(`encoder ${e.sensor}.clicks`, e.clicks, 1, 8);
    must('encoders: sensor', e.sensor);
    for (const l of e.layers ?? []) { must(`encoder ${e.sensor}: layer`, l.layer); oneOf(`encoder ${e.sensor}: layer (a layer id)`, l.layer, layerIds); int(`encoder ${e.sensor}.tapMs`, l.cw.tapMs, 0, 1000); int(`encoder ${e.sensor}.tapMs`, l.ccw.tapMs, 0, 1000); }
    only(`encoder ${e.sensor}`, e, ['sensor', 'clicks', 'layers']);
    for (const l of e.layers ?? []) only(`encoder ${e.sensor}: a layer's turn`, l, ['layer', 'cw', 'ccw']);
  }
  // What the keyboard has now: an entry for something it does not have would be skipped without a word.
  const need = new Set<Part>([...(b.connection ? ['connection' as const] : []), ...(b.device ? ['device' as const] : []), ...(b.ballRatio || b.ballStraighten || b.encoders ? ['modules' as const] : [])]);
  const now = need.size ? await collect(s, need) : null;
  const has = (what: string, there: unknown) => { if (!there) errors.push(`${what}: this keyboard's firmware does not have it.`); return !!there; };
  if (b.timing?.comboMs !== undefined) has('timing.comboMs', s.combo);
  if (b.timing?.tapMs !== undefined) has('timing.tapMs', s.tapdance);
  if (b.encoders && has('encoders', s.encoder)) for (const e of b.encoders) {
    oneOf('encoders: sensor', e.sensor, (now?.encoders ?? []).map(x => x.sensor));
    if (e.clicks !== undefined && now?.encoders?.find(x => x.sensor === e.sensor)?.clicks === undefined) errors.push(`encoder ${e.sensor}.clicks: this firmware cannot change it.`);
  }
  if (b.ballRatio && has('ballRatio', s.paw)) for (const r of b.ballRatio) oneOf('ballRatio: source', r.source, (now?.ballRatio ?? []).map(x => x.source));
  if (b.ballStraighten && has('ballStraighten', s.straighten)) for (const r of b.ballStraighten) oneOf('ballStraighten: name', r.name, (now?.ballStraighten ?? []).map(x => x.name));
  if (b.sockets) has('sockets', c.edit?.apply.pickModule && s.sockets?.length);
  for (const r of b.ballRatio ?? []) { only('ballRatio', r, ['source', 'value']); must('ballRatio: source', r.source); must('ballRatio: value', r.value); int('ballRatio.value', r.value, 17, 600); }
  for (const r of b.ballStraighten ?? []) { only('ballStraighten', r, ['name', 'value']); must('ballStraighten: name', r.name); must('ballStraighten: value', r.value); int('ballStraighten.value', r.value, 0, 100); }
  for (const x of b.sockets ?? []) {
    only('sockets', x, ['slot', 'type']); must('sockets: slot', x.slot); must('sockets: type', x.type);
    oneOf('sockets: slot', x.slot, (s.sockets ?? []).map(y => y.slot));
    if (s.sockets?.find(y => y.slot === x.slot)?.missing) errors.push(`socket ${x.slot}: its half of the keyboard is not connected: ask the user to switch it on.`);
    if (c.edit?.moduleTypes) oneOf(`socket ${x.slot}: type`, x.type, c.edit.moduleTypes);
  }
  if (b.connection && has('connection', now?.connection)) {
    const n = b.connection, cur = now!.connection!;
    only('connection', n, ['endpoints', 'osLayers', 'overrides', 'names', 'priority', 'radio']); only('connection.radio', n.radio, ['txPowerDbm', 'name']);
    const maps = s.layoutShift ? (await readLayoutShift(s.layoutShift)).maps : [];
    for (const e of n.endpoints ?? []) {
      only('connection.endpoints', e, ['usb', 'profile', 'layer', 'maps']);
      if (e.layer !== undefined) { has('connection.endpoints: layer', s.defaultLayer); if (e.layer === -2 && !s.osDetection) errors.push('connection.endpoints: layer -2 (the OS\'s layer) needs OS detection, which this firmware does not have.'); }
      if (e.maps !== undefined && has('connection.endpoints: maps', s.layoutShift)) {
        if (!Array.isArray(e.maps)) errors.push('connection.endpoints: maps is a list of map names.');
        else for (const m of e.maps) oneOf('connection.endpoints: maps', m, maps);
      }
      if (!cur.endpoints.some(x => x.usb === !!e.usb && (x.usb || x.profile === e.profile))) errors.push(`connection.endpoints: no connection ${JSON.stringify({usb: !!e.usb, profile: e.profile})} (the keyboard has ${cur.endpoints.map(x => (x.usb ? 'USB' : `profile ${x.profile}`)).join(', ')}).`);
    }
    for (const o of n.osLayers ?? []) if (!(cur.osLayers ?? []).some(x => x.os === o.os)) errors.push(`connection.osLayers: this firmware has no layer setting for os ${o.os}.`);
    for (const o of n.overrides ?? []) if (!(cur.overrides ?? []).some(x => x.profile === o.profile)) errors.push(`connection.overrides: no Bluetooth profile ${o.profile}.`);
    // Written on 「キーボードに保存」, so a longer one would fail there.
    for (const x of n.names ?? []) if (typeof x.name !== 'string' || !x.name || bytes(x.name) > PROFILE_NAME_MAX_BYTES) errors.push(`connection.names: a name of 1 to ${PROFILE_NAME_MAX_BYTES} bytes (UTF-8; a Japanese character is 3).`);
    // Only a profile with a device registered has a name: the others would be skipped without a word.
    if (n.names?.length && has('connection.names', s.ble)) {
      const registered = (await readProfiles(s.ble!)).profiles.filter(p => !p.open).map(p => p.index);
      for (const x of n.names) if (!registered.includes(x.profile)) errors.push(`connection.names: profile ${x.profile} has no device registered, so there is no name to set (${registered.length ? `registered: profile ${registered.join(', ')}` : 'none is registered'}; the user pairs devices).`);
    }
    if (n.priority !== undefined) has('connection.priority', cur.priority !== undefined);
    if (n.radio) has('connection.radio', cur.radio);
    for (const e of n.endpoints ?? []) int('connection.endpoints: layer (an index)', e.layer, 0, lastLayer, [-1, -2]);
    for (const o of n.osLayers ?? []) only('connection.osLayers', o, ['os', 'value']);
    for (const o of n.overrides ?? []) only('connection.overrides', o, ['profile', 'os']);
    for (const o of n.names ?? []) only('connection.names', o, ['profile', 'name']);
    for (const o of n.osLayers ?? []) must('connection.osLayers: value', o.value);
    for (const o of n.overrides ?? []) must('connection.overrides: os', o.os);
    for (const o of n.osLayers ?? []) { int('connection.osLayers: os', o.os, 0, 5); int('connection.osLayers: value (a layer index)', o.value, 0, lastLayer, [-1]); }
    for (const o of n.overrides ?? []) int('connection.overrides: os', o.os, 0, 6);
    oneOf('connection.priority', n.priority, [0, 1]);
    oneOf('connection.radio.txPowerDbm', n.radio?.txPowerDbm, TX_LEVELS);
    if (n.radio?.name !== undefined && (typeof n.radio.name !== 'string' || nameBytes(n.radio.name) > NAME_MAX_BYTES)) errors.push(`connection.radio.name: up to ${NAME_MAX_BYTES} bytes (UTF-8; a Japanese character is 3), or "" for the firmware's own name.`);
  }
  if (b.device) only('device', b.device, ['power', 'led', 'pro']);
  if (b.device?.led && has('device.led', now?.device?.led)) {
    for (const k of Object.keys(b.device.led)) if (!(k in now!.device!.led!)) errors.push(`device.led.${k}: no such setting (see get_settings).`);
    // As the LED page keeps them: とても少ない < 少ない < 多い, and a colour for every layer the firmware has.
    const led = {...now!.device!.led!, ...b.device.led};
    const changed = (k: string) => (['Critical', 'Low', 'High'] as const).some(x => { const key = `${k}${x}` as keyof typeof led; return key in b.device!.led! && led[key] !== now!.device!.led![key]; });
    for (const k of ['battery', 'charge'] as const) if (changed(k) && !(led[`${k}Critical`] < led[`${k}Low`] && led[`${k}Low`] < led[`${k}High`])) errors.push(`device.led: ${k}Critical < ${k}Low < ${k}High (now ${led[`${k}Critical`]}, ${led[`${k}Low`]}, ${led[`${k}High`]}).`);
    const colors = now!.device!.led!.layerColors?.length;
    if (b.device.led.layerColors !== undefined && Array.isArray(b.device.led.layerColors) && b.device.led.layerColors.length !== colors) errors.push(`device.led.layerColors: ${colors} colours, one for each layer place (as read).`);
  }
  if (b.device?.pro && has('device.pro', now?.device?.pro)) for (const x of b.device.pro) {
    const cur = now!.device!.pro!.find(i => i.key === x.key && i.source === x.source);
    if (!cur) errors.push(`device.pro: no setting ${JSON.stringify(x.key)} on source ${x.source} (see get_settings).`);
    else if (typeof cur.value !== typeof x.value) errors.push(`device.pro ${x.key}: a ${typeof cur.value}, as read.`);
    else if (x.key === 'battery_type') oneOf('device.pro battery_type', x.value, [0, 1]);
    else if (x.key === 'hall_delay_ms') int('device.pro hall_delay_ms', x.value, 200, 10000);
    else if (x.key === 'hall_fade_ms') int('device.pro hall_fade_ms', x.value, 0, 3000);
    else if (x.key === 'hall_color') int('device.pro hall_color', x.value, 0, 0xffffff);
  }
  if (b.device?.power) {
    const p = b.device.power;
    only('device.power', (given.device as {power?: object}).power, ['idleMs', 'sleepMs', 'source']);
    int('device.power.idleMs', p.idleMs, 5000, 3600000); int('device.power.sleepMs', p.sleepMs, 0, 86400000);
    if (p.sleepMs && p.idleMs >= p.sleepMs) errors.push('device.power: sleepMs must be longer than idleMs (or 0: never sleep).');
  }
  for (const [k, v] of Object.entries(b.device?.led ?? {})) {
    const at = `device.led.${k}`;
    if (k === 'layerColors') { if (!Array.isArray(v) || v.some(x => !(Number.isInteger(x) && x >= 0 && x <= 0xffffff))) errors.push(`${at}: a list of colours (0xRRGGBB numbers).`); }
    else if (/Color/.test(k)) int(at, v, 0, 0xffffff);
    else if (k === 'brightness' || k === 'steadyBrightness') int(at, v, 1, 100);
    else if (/^(battery|charge)(High|Low|Critical)$/.test(k)) int(at, v, 0, 100);
    else if (k === 'chargeMode') int(at, v, 0, 2);
    else if (k === 'layerMode') int(at, v, 0, 3);
    else if (k === 'showMs' || k === 'connShowMs') int(at, v, 500, 5000);
    else if (k === 'layerShowMs' || k === 'criticalMs') int(at, v, 50, 2000);
    else if (k === 'criticalBlinks') int(at, v, 1, 10);
    else if (k === 'criticalRepeatMin') int(at, v, 0, 1440);
    else if (typeof v !== 'boolean') errors.push(`${at}: true or false.`);
  }
  return {errors, warnings};
}

/**
 * The entries the AI sent with only what should change (a hold-tap's tapping term, the trackball's speed, the idle
 * time) get the rest from the keyboard: the firmware takes each of them whole, and a field left out would be sent
 * as 0 or false. A name the keyboard does not have is an error (the restore would skip it without a word).
 */
async function fillIn(parts: Args, s: Sources) {
  for (const k of ['combos', 'macros', 'tapdances', 'holdTaps', 'pointer', 'encoders', 'ballRatio', 'ballStraighten', 'sockets']) {
    if (parts[k] !== undefined && !(Array.isArray(parts[k]) && (parts[k] as unknown[]).every(x => x && typeof x === 'object'))) throw new Refused(`${k}: a list of entries, as get_settings gives it.`);
  }
  for (const k of ['timing', 'connection', 'device']) if (parts[k] !== undefined && (!parts[k] || typeof parts[k] !== 'object' || Array.isArray(parts[k]))) throw new Refused(`${k}: an object, as get_settings gives it.`);
  for (const m of (parts.macros ?? []) as {name?: string; steps?: unknown}[]) if (!Array.isArray(m.steps) || m.steps.some(x => !x || typeof x !== 'object')) throw new Refused(`macro "${m.name}": steps is a list of steps (see get_settings' notes).`);
  for (const d of (parts.tapdances ?? []) as {name?: string; taps?: unknown}[]) if (!Array.isArray(d.taps)) throw new Refused(`tap dance "${d.name}": taps is a list of up to 3 (1, 2 and 3 taps).`);
  // An encoder given for its clicks alone has no turns to change.
  if (parts.encoders) parts.encoders = (parts.encoders as {layers?: unknown}[]).map(e => {
    if (e.layers !== undefined && !(Array.isArray(e.layers) && e.layers.every(l => l && typeof l === 'object'))) throw new Refused('encoders: layers is a list of {layer, cw, ccw}.');
    return {...e, layers: e.layers ?? []};
  });
  const connection = parts.connection as Record<string, unknown> | undefined;
  if (connection) {
    for (const k of ['endpoints', 'osLayers', 'overrides', 'names']) if (connection[k] !== undefined && !Array.isArray(connection[k])) throw new Refused(`connection.${k}: a list.`);
    // The restore finds a connection by usb: true / false and its profile.
    parts.connection = {...connection, endpoints: ((connection.endpoints ?? []) as {usb?: boolean; profile?: number}[]).map(e => ({...e, usb: !!e.usb, profile: e.usb ? 0 : e.profile}))};
  }
  if (Array.isArray(parts.holdTaps)) {
    if (!s.holdTap) throw new Refused('holdTaps: this firmware cannot change hold-tap timing.');
    const now = (await readHoldTaps(s.holdTap)).list;
    parts.holdTaps = (parts.holdTaps as {name: string; params?: object}[]).map(h => {
      const cur = now.find(x => x.name === h?.name);
      if (!cur) throw new Refused(`No hold-tap named "${h?.name}": the keyboard has ${now.map(x => x.name).join(', ')}.`);
      if (h.params !== undefined && (!h.params || typeof h.params !== 'object' || Array.isArray(h.params))) throw new Refused(`holdTaps "${cur.name}": params is an object of the settings to change.`);
      return {name: cur.name, params: {...cur.current, ...(h.params ?? {})}};
    });
  }
  if (Array.isArray(parts.pointer)) {
    if (!s.pointer) throw new Refused('pointer: this firmware has no pointer settings.');
    const now = await listProcessors(s.pointer);
    parts.pointer = (parts.pointer as {name: string}[]).map(p => {
      const cur = now.find(x => x.name === p?.name);
      if (!cur) throw new Refused(`No pointer named "${p?.name}": the keyboard has ${now.map(x => x.name).join(', ')}.`);
      const {id: _id, ...rest} = cur;
      return {...rest, ...p};
    });
  }
  const device = parts.device as {power?: object} | undefined;
  if (device?.power) {
    if (!s.activity) throw new Refused('device.power: this firmware has no power saving settings.');
    // The time not given stays as 本体 shows it (also one changed there and not saved yet).
    parts.device = {...device, power: {...(await shownPower(s)), ...device.power}};
  }
}

/** The pointer settings the restore writes (lib/backup); the firmware reports more (inertia, snap thresholds…), which only show. */
const POINTER_FIELDS = ['scaleMultiplier', 'scaleDivisor', 'activeLayers', 'xInvert', 'yInvert', 'axisSnapMode', 'tempLayerEnabled', 'tempLayerLayer',
  'tempLayerActivationDelayMs', 'tempLayerDeactivationDelayMs', 'rotationDegrees', 'xySwapEnabled'];

/** A macro's typed text, as text for the AI ({kind: "text", text}) and as key bytes for the keyboard ({kind: "text", keys}). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const macroText = (b: any, f: (step: any, macro: string) => any) =>
  (Array.isArray(b.macros) ? {...b, macros: b.macros.map((m: {name: string; steps: {kind?: string}[]}) => (Array.isArray(m?.steps) ? {...m, steps: m.steps.map(x => (x?.kind === 'text' ? f(x, m.name) : x))} : m))} : b);
const textShown = (x: {keys: number[]}) => ({kind: 'text', text: unpackText(x.keys)});
const textPacked = (x: {text?: unknown}, macro: string) => {
  if (typeof x.text !== 'string') throw new Refused(`macro "${macro}": a text step is {"kind":"text","text":"…"}.`);
  const {keys, rejected} = packText(x.text);
  if (rejected.length) throw new Refused(`macro "${macro}": a text step can type only US-layout ASCII (letters, digits, symbols, space, \\n, \\t), not ${[...new Set(rejected)].join(' ')}. Use tap steps with bindings for other keys.`);
  return {kind: 'text', keys};
};

/** How the connection settings are written (zmk-feature-default-layer, os-detection, layout-shift; lib/backup-settings). */
const CONNECTION_HELP = 'endpoints are the connections — {usb: true} for USB, or a Bluetooth profile ({usb: false, profile: 0} is BT 1); '
  + 'layer: the layer turned on when the keyboard switches to it, as a layer index (-1: leave the layers as they are, -2: the layer of its OS, from osLayers); '
  + `maps: the layout shift maps on for it — "${JIS_MAP}" (the keymap's US symbols come out right on a computer set to a JIS keyboard) and "${SWAP_MAP}" (Ctrl and Cmd / Win swapped); the list replaces the ones on, so give every map to keep and [] for none. `
  + 'An endpoint may give only layer or only maps. Layers here are by index, so moving or removing a layer changes which layer they mean. '
  + 'osLayers: the layer for each OS (an index, or -1: do not switch), os 1 Windows, 2 macOS, 3 Linux, 4 iOS, 5 Android, 0 when the OS cannot be told. '
  + 'overrides: a Bluetooth profile\'s OS set by hand, os 0 or 1 detect (not set), 2 Windows, 3 macOS, 4 Linux, 5 iOS, 6 Android (a different numbering). '
  + 'names: the profiles\' names (only registered ones; up to 31 bytes, a Japanese character is 3). priority: 0 USB first, 1 Bluetooth first. radio: txPowerDbm (8, 4, 0, -4 or -8) and the Bluetooth name (up to 16 bytes; "": the firmware\'s own name). Pairing a device is the user\'s (see get_keyboard\'s cannot).';

/** What each part of the settings means (given with get_settings, so it is read when it is needed). */
const NOTES: Record<string, string> = {
  combos: 'keys: the positions pressed together (2 to 4). layerMask: bit i is the layer with id i; 0 is every layer. timeoutMs: 0 uses timing.comboMs, else up to 2000. requirePriorIdleMs: 0 is off. slowRelease: 0 as the firmware is set, 1 on (ends when every key is released), 2 off. name is optional (up to 32 characters and 63 bytes; a Japanese character is 3 bytes). Only combos that are on are listed; enabled: false turns one off, which is the same as leaving it out. apply_settings replaces the whole list.',
  macros: 'steps run in order when the key is pressed: {"kind":"tap"|"down"|"up","binding":…}, {"kind":"delay","ms":…} (up to 10000), {"kind":"text","text":"…"} (typed as US-layout keys). A macro runs up to 64 actions: a step is one, a text step one for each character — a longer text takes two macros. A down without a later up of the same binding stays held. Written by name; a macro cannot be removed here.',
  tapdances: 'taps: what 1, 2 and 3 taps do (null: nothing). Written by name: a tap given as null is cleared, and a shorter list leaves the later taps as they are. A tap dance cannot be removed here. A key runs one as raw, {"type":"raw","zmk":"&<alias> <index>"} (list_behaviors gives the alias and each index).',
  timing: 'comboMs: how close together keys count as a combo (10 to 200). tapMs: the time between taps of a tap dance (50 to 600).',
  holdTaps: 'One per hold-tap behavior, for every key that uses it (mod_tap is &mt, layer_tap is &lt); a hold-tap not listed here cannot be changed. tappingTermMs: held this long is a hold. flavor: 0 hold-preferred, 1 balanced, 2 tap-preferred, 3 tap-unless-interrupted. quickTapMs and requirePriorIdleMs: -1 or 0 is off. apply_settings takes only the params to change. hold-trigger-key-positions cannot be changed.',
  pointer: 'The trackball\'s processors, by name. Speed is scaleMultiplier / scaleDivisor. activeLayers: the layers the processor works on — bit i is the layer at index i (its place in list_layers, not its id); 0 is every layer, bit 31 alone is none. activeLayersTop true: it works while the highest layer on is one of them; otherwise while any of them is on. tempLayerLayer: a layer id (the auto mouse layer, with tempLayerEnabled; tempLayerActivationDelayMs 0 to 2000, tempLayerDeactivationDelayMs 50 to 5000). axisSnapMode: 0 off, 1 X only, 2 Y only. rotationDegrees: -180 to 180, by 1 (clockwise on the screen); the screen gives the same half\'s scroll processor the same angle. apply_settings takes only the fields to change, and only these can be changed: ' + POINTER_FIELDS.join(', ') + ' (the others are only shown).',
  encoders: 'sensor: the encoder. layers: what a turn does on a layer, layer being a layer id; cw and ccw are bindings with tapMs (0: the behavior\'s own), or null: not set on that layer (the layer below\'s is used). Give both cw and ccw. clicks: detents per action (1 to 8; 1: every detent).',
  ballRatio: 'The trackball\'s vertical speed against horizontal, in percent (17 to 600; 100 is equal), for each half (source 0: the half connected to the computer).',
  ballStraighten: 'How much sideways wobble is taken out of near-vertical movements of a trackball, in percent (0 to 100; 0 is off; the screen offers 0, 40, 60 and 80), by the name of its pointer processor. The stronger, the harder it is to move at a slight angle from vertical.',
  sockets: 'The module in each socket (slot). A socket not listed: its half of the keyboard is not connected. Changing it is for after the user swaps the module; that half then restarts. The socket\'s keys are not changed with it: set them with set_keys.',
  connection: CONNECTION_HELP,
  device: 'power: idleMs before power saving (5000 to 3600000), sleepMs before sleep (0: never; else longer than idleMs). led: colours are 0xRRGGBB numbers (0: off), brightness in percent; battery and charge levels in percent, Critical < Low < High; chargeMode 0 off, 1 colour by battery level, 2 one colour; layerMode 0 off, 1 on while on the layer, 2 shown for a moment, 3 blinks the layer number; layerColors: one colour for each layer by index (its place in list_layers), the whole list. '
    + 'pro: LisM Pro\'s own settings by key, for each half (source 0: the half connected to the computer, 1: the other) — hall_sleep (power off while the halves\' backs are held together), hall_delay_ms (200 to 10000), hall_fade_ms (the LED\'s fade before it, 0 to 3000; 0: none), hall_color, touch_wake (the side touch keys wake it): give both halves the same; touch_enabled (the side touch keys, source 0 only); battery_type (the AAAA cell: 0 alkaline, 1 NiMH, each half its own). '
    + 'apply_settings takes only the fields to change.',
};

/** Why a layer name cannot be used, or null. */
const badLayerName = (c: ToolContext, name: string) => {
  const max = c.edit?.maxLayerName ?? 0;
  return max && nameBytes(name) > max ? `A layer name has at most ${max} bytes (UTF-8; a Japanese character is 3).` : null;
};

/** Bindings both ways, between this keyboard's behavior ids and KeyboardHub (macros and tap dances by name). */
export async function converter(s: Sources) {
  // As コンボ・マクロ lists them: one removed there goes with 「キーボードに保存」, so it is not one to run.
  const macros = await shownMacros(s);
  const taps = new Map((await shownTapDances(s)).map(x => [x.index, x.name] as const));
  const names = new Map(macros.map(m => [m.slot, m.name] as const));
  const byKey = new Map(s.behaviors.map(b => [b.alias || b.name, b]));
  const portable = out(s.behaviors), back = into(s.behaviors, new Map(macros.map(m => [m.name, m.slot] as const)));
  const ids = s.layers.map(l => l.id);
  const kh = (p: Portable): KhBinding => toKhExact(p, byKey.get(p.behavior), s.behaviors, names, taps, ids);
  /** KeyboardHub → a portable binding, or an error saying what this firmware lacks. */
  const fromAi = (x: unknown): Portable => {
    const bad = bindingProblem(x, ids);
    if (bad) throw new Refused(`Not a binding: ${JSON.stringify(x)} — ${bad}.`);
    const p = fromKhExact(x as KhExact, s.behaviors);
    if (!p) throw new Refused(`This firmware has no behavior for ${JSON.stringify(x)} (see list_behaviors).`);
    return p;
  };
  return {
    kh, toKh: (b: ZmkBinding) => kh(portable(b)), portable: fromAi,
    zmk: (x: unknown): ZmkBinding => {
      const p = fromAi(x), b = back(p);
      if (!b) throw new Refused(p.macro !== undefined ? `No macro named "${p.macro}".` : `This firmware has no behavior for ${JSON.stringify(x)}.`);
      return b;
    },
  };
}

/**
 * An encoder turn not set on a layer (the layer below's is used) has no behavior: null for the AI, and written back
 * as that (which also clears a turn).
 */
const UNSET: Portable = {behavior: '', param1: 0, param2: 0};
const turnShown = (kh: (p: Portable) => KhBinding) => (x: Portable & {tapMs?: number}) => (x.behavior ? {...kh(x), tapMs: x.tapMs ?? 0} : null);
const turnRead = (portable: (x: unknown) => Portable) => (x: {tapMs?: number} | null) => (x === null ? {...UNSET, tapMs: 0} : {...portable(x), tapMs: x?.tapMs ?? 0});

/** Every binding of a backup's settings through `f` (an encoder turn keeps its tapMs, through `turn`). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapBindings(b: any, f: (x: any) => any, turn: (x: any) => any = x => ({...f(x), tapMs: x.tapMs ?? 0})): any {
  return {
    ...b,
    ...(b.combos ? {combos: b.combos.map((c: {binding: unknown}) => ({...c, binding: f(c.binding)}))} : {}),
    ...(b.macros ? {macros: b.macros.map((m: {steps: object[]}) => ({...m, steps: m.steps.map(x => ('binding' in x ? {...x, binding: f(x.binding)} : x))}))} : {}),
    ...(b.tapdances ? {tapdances: b.tapdances.map((d: {taps: unknown[]}) => ({...d, taps: d.taps.map(x => (x ? f(x) : null))}))} : {}),
    ...(b.encoders ? {encoders: b.encoders.map((e: {layers: {cw: {tapMs?: number}; ccw: {tapMs?: number}}[]}) => ({...e, layers: e.layers.map(l => ({...l, cw: turn(l.cw), ccw: turn(l.ccw)}))}))} : {}),
  };
}

const SETTINGS = ['combos', 'macros', 'tapdances', 'timing', 'modules', 'connection', 'device'] as const;
type Setting = typeof SETTINGS[number];
const PART: Record<Setting, Part> = {combos: 'runtime', macros: 'runtime', tapdances: 'runtime', timing: 'timing', modules: 'modules', connection: 'connection', device: 'device'};
/** The backup's fields each setting is kept in. */
const FIELDS: Record<Setting, (keyof Backup)[]> = {
  combos: ['combos'], macros: ['macros'], tapdances: ['tapdances'], timing: ['timing', 'holdTaps'],
  modules: ['pointer', 'encoders', 'ballRatio', 'ballStraighten', 'sockets'], connection: ['connection'], device: ['device'],
};
const ALL_FIELDS = Object.values(FIELDS).flat();

const BINDINGS_HELP = 'Bindings are KeyboardHub bindings (https://abyss.keyboard-hub.com/schemas/keymap/v1.json), written by meaning: '
  + '{"type":"key","usage":4} is A (usage: the HID usage, e.g. 224–231 are LCTRL LSHIFT LALT LGUI RCTRL RSHIFT RALT RGUI; usagePage "consumer" for media keys; mods ["LSHIFT",…] for a modified key); '
  + '{"type":"mt","mod":"LCTRL","usage":41} (hold: the modifier, tap: the key); {"type":"lt","layer":1,"usage":44} (hold: the layer, tap: the key); {"type":"mo"|"tog"|"to"|"sl","layer":2}; '
  + 'modifiers are LCTRL LSHIFT LALT LGUI RCTRL RSHIFT RALT RGUI (not LCTL or LSFT); mt and lt take no mods: a tap with a modifier, or a hold of two modifiers, is read and written as raw; '
  + '{"type":"key_toggle"|"sticky_key","usage":225}; {"type":"mouse_button","button":1} (1 left, 2 right, 3 middle, 4, 5); {"type":"mouse_move"|"mouse_scroll","direction":"up"|"down"|"left"|"right","speed":…} (speed optional); '
  + '{"type":"bluetooth","action":"select"|"disconnect","profile":0} (profile 0 is BT 1) or action "next"|"previous"|"clear" (clears the profile in use, whatever profile is given)|"clear_all"; {"type":"output","action":"toggle"|"usb"|"bluetooth"|"none"}; '
  + '{"type":"trans"} (the layer below shows through); {"type":"none"}; {"type":"caps_word"|"key_repeat"|"grave_escape"|"bootloader"|"reset"}; {"type":"macro","macro":"its name"}; '
  + 'and any other behavior as {"type":"raw","zmk":"&alias param1 param2"} with the numbers as read (a tap dance is its behavior\'s alias and the tap dance\'s index). '
  + 'A binding with a wrong or missing value is refused, not guessed. '
  + 'A binding read with "behavior" (e.g. {"type":"mt",…,"behavior":"mtls"}) uses another behavior of that type: keep the field to stay on it, and add it to use that behavior (list_behaviors names them). '
  + 'The "layer" in a binding is the layer\'s id (list_layers), not its index.';

const TOOLS: Tool[] = [
  // ---------------- read ----------------
  {
    name: 'get_keyboard',
    title: 'Keyboard',
    description: 'What is connected to Keeb Studio: whether a keyboard is connected, its name and model, firmware, how it is connected (USB or BLE), whether it is unlocked, and how many layers it has. demo: true means the app\'s sample keyboard, not a real one. cannot: what these tools do not do, why, and where the user does it instead — when asked for one of them, tell the user that.',
    inputSchema: noArgs, annotations: READ,
    run(c) {
      if (!connected(c)) return json({connected: false, note: NOT_CONNECTED, cannot: LIMITS});
      const s = c.snapshot!;
      return json({connected: true, ...(isDemo(c) ? {demo: true, note: 'This is Keeb Studio\'s sample keyboard (no real keyboard is connected). It cannot be changed.'} : {}), name: s.deviceName, model: c.model ?? null, firmware: s.firmware ?? null, connection: c.transport, unlocked: c.state === 'ready', layers: s.layers.length, keys: s.keys.length, cannot: LIMITS});
    },
  },
  {
    name: 'list_layers',
    title: 'Layers',
    description: 'The layers of the connected keyboard\'s keymap: index (0 is the base layer), id (what a binding like {"type":"mo","layer":id} uses) and name. Works while locked.',
    inputSchema: noArgs, annotations: READ,
    run(c) {
      if (!connected(c)) return fail(NOT_CONNECTED);
      return json(c.snapshot!.layers.map((l, index) => ({index, id: l.id, name: l.name})));
    },
  },
  {
    name: 'get_key_positions',
    title: 'Key positions',
    description: 'Where each key is, to find a key the user describes ("the left thumb key"): position (the number set_keys takes), side (left or right half), row (from the top) and column (from the left, on that half), x / y / width / height in keys (1 = one key wide; y grows downward), rotation in degrees when tilted, and what the key does on the base layer (label). Works while locked.',
    inputSchema: noArgs, annotations: READ,
    run(c) {
      if (!connected(c)) return fail(NOT_CONNECTED);
      const s = c.snapshot!, keys = s.keys;
      // ZMK's physical layouts: 100 is one key. Rows are matched to half a key, as 割り当て's 左手 2 段目 does (lib/key-place).
      const cx = (k: typeof keys[number]) => k.x + k.width / 2, cy = (k: typeof keys[number]) => Math.round((k.y + k.height / 2) / 50);
      const xs = keys.map(cx), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
      const rows = [...new Set(keys.map(cy))].sort((a, b) => a - b);
      const u = (v: number) => Math.round(v) / 100;
      return json(keys.map((k, position) => {
        const left = cx(k) < mid, row = keys.filter(x => cy(x) === cy(k) && (cx(x) < mid) === left).sort((a, b) => cx(a) - cx(b));
        return {position, side: left ? 'left' : 'right', row: rows.indexOf(cy(k)) + 1, column: row.indexOf(k) + 1,
          x: u(k.x), y: u(k.y), width: u(k.width), height: u(k.height), ...(k.r ? {rotation: k.r / 100} : {}), label: s.layers[0]?.labels[position] ?? ''};
      }));
    },
  },
  {
    name: 'get_keymap',
    title: 'Keymap',
    description: 'The keymap in KeyboardHub keymap JSON (https://abyss.keyboard-hub.com/schemas/keymap/v1.json). Without layer: every layer with its id, its name and each key\'s binding in position order (a binding\'s "layer" is a layer id, not the place in this list), plus a summary of combos, macros and modules (to change those, read them with get_settings: apply_settings takes that form, not this one; in the modules summary activeLayers counts layers by index and tempLayer is a layer id). With layer (an index): only that layer, much shorter. Needs the keyboard unlocked.',
    inputSchema: {type: 'object', properties: {layer: LAYER}, additionalProperties: false}, annotations: READ,
    async run(c, a) {
      const why = blocked(c); if (why) return fail(why);
      const s = c.sources!;
      // null is how some clients leave a field out.
      if (a.layer === undefined || a.layer === null) return json(await exportKeyboardHub(s, s.deviceName, c.layout, true));
      const n = indexOf(a.layer), l = s.layers[n];
      if (!l) return fail(noLayer(a.layer, s.layers.length));
      const cv = await converter(s);
      return json({index: n, id: l.id, name: l.name, bindings: l.bindings.map(cv.toKh)});
    },
  },
  {
    name: 'list_behaviors',
    title: 'Behaviors',
    description: 'What a key can do on this firmware: each behavior (alias, name, the KeyboardHub type it is written as, or raw; behavior: the field to add to that type to use this one, when the type alone means another), the macros and tap dances, and how to write a binding. Read it before set_keys or apply_settings. Needs the keyboard unlocked.',
    inputSchema: noArgs, annotations: READ,
    async run(c) {
      const why = blocked(c); if (why) return fail(why);
      const s = c.sources!;
      const params = (b: typeof s.behaviors[number], n: 'param1' | 'param2') => [...new Set(b.metadata.flatMap(m => m[n].map(p => p.name)).filter(Boolean))];
      const named = namedBehaviors(s.behaviors);
      const macros = (await shownMacros(s)).map(m => m.name);
      const tapdances = (await shownTapDances(s)).map(x => ({index: x.index, name: x.name}));
      return json({
        howToWrite: BINDINGS_HELP,
        behaviors: s.behaviors.map(b => ({alias: b.alias, name: b.name, type: typeOf(b) ?? (runtimeEntryKind(b) === 'rmacro' ? 'macro' : 'raw'), ...(named.has(b.alias || b.name) ? {behavior: b.alias || b.name} : {}), param1: params(b, 'param1'), param2: params(b, 'param2')})),
        macros, tapdances,
        ...(tapdances.length ? {tapdanceNote: 'A key runs a tap dance as raw: {"type":"raw","zmk":"&<the tap dance behavior\'s alias> <index>"}.'} : {}),
      });
    },
  },
  {
    name: 'get_settings',
    title: 'Settings',
    description: 'The keyboard\'s other settings, in the form apply_settings takes: combos, macros, tapdances, timing (combo and tap dance time; holdTaps: each hold-tap\'s timing), modules (pointer: the trackball; encoders; ballRatio; ballStraighten; sockets: the module in each socket), connection (per connection: the layer it starts on, the OS, layout shift; BLE names; USB or BLE first; radio — e.g. a layer for the Mac and another for the iPad) and device (power saving, LED, LisM Pro\'s settings). notes: what the fields of each part mean, their units and limits — read them before changing a part, as numbering differs between parts (layers by id or by index). Bindings are KeyboardHub bindings. Ask only for the parts needed: it is shorter. It gives what Keeb Studio\'s screens show: changes not saved yet are in it (get_changes lists them), also those kept on the screen until the user saves. Needs the keyboard unlocked.',
    inputSchema: {type: 'object', properties: {parts: {type: 'array', items: {type: 'string', enum: [...SETTINGS]}, description: 'Which settings (all when left out).'}}, additionalProperties: false},
    annotations: READ,
    async run(c, a) {
      const why = blocked(c); if (why) return fail(why);
      // A name that is not a part is told, not left out: the answer would read as if the keyboard had no such setting.
      const asked = a.parts ?? [], parts = `combos, macros, tapdances, timing (with holdTaps), modules (pointer, encoders, ballRatio, ballStraighten, sockets), connection, device (power, led, pro)`;
      if (!Array.isArray(asked)) return fail(`parts: a list of names, not ${JSON.stringify(asked)}. The parts are ${parts}.`);
      const unknown = asked.filter(p => !(SETTINGS as readonly unknown[]).includes(p));
      if (unknown.length) return fail(`parts: ${unknown.map(p => JSON.stringify(p)).join(', ')} ${unknown.length > 1 ? 'are' : 'is'} not a part. The parts are ${parts}.`);
      const s = c.sources!, want: Setting[] = asked.length ? SETTINGS.filter(p => asked.includes(p)) : [...SETTINGS];
      const [b, cv] = await Promise.all([collect(s, new Set(want.map(p => PART[p]))), converter(s)]);
      // An encoder has a row for every layer the firmware has room for: only this keymap's are shown.
      if (b.encoders) b.encoders = b.encoders.map(e => ({...e, layers: e.layers.filter(l => s.layers.some(x => x.id === l.layer))}));
      if (b.device?.power) b.device = {...b.device, power: {idleMs: b.device.power.idleMs, sleepMs: b.device.power.sleepMs}};
      const shown = macroText(mapBindings(b, cv.kh, turnShown(cv.kh)), textShown), fields = want.flatMap(p => FIELDS[p]).filter(f => shown[f] !== undefined);
      const types = c.edit?.moduleTypes?.length ? ` type is one of: ${c.edit.moduleTypes.join(', ')}.` : '';
      return json({...Object.fromEntries(fields.map(f => [f, shown[f]])), notes: Object.fromEntries(fields.filter(f => NOTES[f]).map(f => [f, NOTES[f] + (f === 'sockets' ? types : '')]))});
    },
  },
  {
    name: 'get_changes',
    title: 'Unsaved changes',
    description: 'What has changed and is not saved yet, by the AI or on the screen: each changed key (layer index, position, before and after) and the other changes as the save bar lists them. Needs the keyboard unlocked.',
    inputSchema: noArgs, annotations: READ,
    async run(c) {
      const why = blocked(c, true); if (why) return fail(why);
      const s = c.sources!, u = c.edit!.unsaved(), cv = await converter(s);
      return json({
        unsaved: u.keys.length > 0 || u.other.length > 0 || u.fromKeyboard,
        keys: u.keys.map(k => ({layer: s.layers.findIndex(l => l.id === k.layerId), position: k.position, before: cv.toKh(k.before), after: cv.toKh(k.after)})),
        other: u.other,
        ...(u.fromKeyboard ? {note: 'The keyboard also had unsaved changes from before Keeb Studio read it; those are not listed.'} : {}),
      });
    },
  },

  // ---------------- change (kept until the user saves) ----------------
  {
    name: 'set_keys',
    title: 'Set keys',
    description: `Sets what keys do: each item is a layer (index), a position (get_key_positions) and a binding. All of them are one step (one undo). ${SAVED_BY_USER} Needs the keyboard unlocked.`,
    inputSchema: {type: 'object', required: ['keys'], additionalProperties: false, properties: {keys: {type: 'array', minItems: 1, items: {type: 'object', required: ['layer', 'position', 'binding'], additionalProperties: false,
      properties: {layer: LAYER, position: {type: 'integer', minimum: 0}, binding: BINDING}}}}},
    annotations: WRITE,
    async run(c, a) {
      const why = blocked(c, true); if (why) return fail(why);
      const keys = a.keys as {layer: number; position: number; binding: unknown}[];
      if (!Array.isArray(keys) || !keys.length) return fail('keys: give at least one key.');
      const s = c.sources!, cv = await converter(s);
      const writes = keys.map((k, i) => {
        if (!k || typeof k !== 'object') throw new Refused(`keys[${i}]: each key is {"layer":…,"position":…,"binding":…}.`);
        const l = s.layers[indexOf(k.layer)], position = indexOf(k.position);
        if (!l) throw new Refused(noLayer(k.layer, s.layers.length));
        // A position that is not a whole number (null, 1.5) would be written as another key.
        if (!(position >= 0 && position < l.bindings.length)) throw new Refused(`No key ${JSON.stringify(k.position)}: positions are whole numbers 0 to ${l.bindings.length - 1} (get_key_positions).`);
        return {layerId: l.id, position, binding: cv.zmk(k.binding)};
      });
      // The keys are written one by one: when one fails, those before it are already set.
      if (!(await c.edit!.apply.applyMany(writes))) { c.edit!.notify(); return fail(`The keyboard did not take the change (Keeb Studio shows why). Some of the keys may already be set: ${PARTLY}`); }
      const after = s.layers.map(l => ({...l, bindings: l.bindings.map((b, position) => [...writes].reverse().find(w => w.layerId === l.id && w.position === position)?.binding ?? b)}));
      const w = await unlockCheck(s, after);
      c.edit!.notify();
      return textResult(`Set ${writes.length} key(s). ${SAVED_BY_USER}${w ? `\n${w}` : ''}`);
    },
  },
  {
    name: 'add_layer',
    title: 'Add a layer',
    description: `Adds a layer at the end, with a name if given, and answers its index and id. The keyboard puts in its lowest unused layer as it is in its memory: usually an empty one (every key transparent), but a layer that was removed before comes back with the keys and the name it had. The answer then says how many of its keys are set (keysSet): read them with get_keymap and set every key the layer should have. ${SAVED_BY_USER}`,
    inputSchema: {type: 'object', properties: {name: {type: 'string'}}, additionalProperties: false},
    annotations: {...WRITE, idempotentHint: false},
    async run(c, a) {
      const why = blocked(c, true); if (why) return fail(why);
      const bad = typeof a.name === 'string' && badLayerName(c, a.name); if (bad) return fail(bad);
      const made = await c.edit!.apply.addLayer?.();
      // (Null when it has no room — and when it did not answer.)
      if (!made) return fail('The keyboard did not add a layer (Keeb Studio shows why): it may have no room for another one. list_layers shows the layers it has now.');
      const want = typeof a.name === 'string' && a.name.trim() ? a.name : made.name;
      const named = want === made.name || !!(await c.edit!.apply.renameLayer(made.id, want));
      // (A key with a behavior this app does not know counts as set.)
      const set = made.bindings.filter(b => { const x = c.sources!.behaviors.find(y => y.id === b.behaviorId); return !x || typeOf(x) !== 'trans'; }).length;
      c.edit!.notify();
      return json({index: c.sources!.layers.length, id: made.id, name: named ? want : made.name, ...(set ? {keysSet: set} : {}),
        note: SAVED_BY_USER + (set ? ` This layer was used before and came back as it was: ${set} of its keys are not transparent. Read it (get_keymap) and set every key it should have.` : '')
          + (named ? '' : ' The keyboard did not take the name (Keeb Studio shows why): the layer has its own.')});
    },
  },
  {
    name: 'remove_layer',
    title: 'Remove a layer',
    description: `Removes a layer (by index) with its keys. Keys elsewhere that go to it (mo, lt, tog…) are left as they are: change them too. Settings that name layers by index (the connections\' layers, the trackball\'s activeLayers) then mean the layer that took its place: check them (get_settings). ${SAVED_BY_USER} Undo or 破棄 (Discard) brings the layer back.`,
    inputSchema: {type: 'object', required: ['layer'], properties: {layer: LAYER}, additionalProperties: false},
    annotations: {...WRITE, destructiveHint: true, idempotentHint: false},
    async run(c, a) {
      const why = blocked(c, true); if (why) return fail(why);
      const n = indexOf(a.layer), l = c.sources!.layers[n];
      if (!l) return fail(noLayer(a.layer, c.sources!.layers.length));
      if (c.sources!.layers.length < 2) return fail('The keyboard needs at least one layer.');
      if (!(await c.edit!.removeLayer(n))) return fail('The keyboard did not remove the layer (Keeb Studio shows why).');
      const w = await unlockCheck(c.sources!, c.sources!.layers.filter((_, i) => i !== n));
      c.edit!.notify();
      return textResult(`Removed layer ${n} (${l.name}). ${SAVED_BY_USER}${w ? `\n${w}` : ''}`);
    },
  },
  {
    name: 'move_layer',
    title: 'Move a layer',
    description: `Moves a layer from one index to another; the others shift. Layer ids stay, so keys that go to a layer still do; settings that name layers by index (the connections\' layers, the trackball\'s activeLayers) then mean another layer: check them (get_settings). ${SAVED_BY_USER}`,
    inputSchema: {type: 'object', required: ['from', 'to'], properties: {from: LAYER, to: LAYER}, additionalProperties: false},
    annotations: {...WRITE, idempotentHint: false},
    async run(c, a) {
      const why = blocked(c, true); if (why) return fail(why);
      const n = c.sources!.layers.length, from = indexOf(a.from), to = indexOf(a.to);
      if (!(from >= 0 && from < n && to >= 0 && to < n)) return fail(`from and to are whole numbers 0 to ${n - 1} (indexes in list_layers), not ${JSON.stringify(a.from)} and ${JSON.stringify(a.to)}.`);
      if (from === to) return textResult(`Layer ${from} is already there: nothing was changed.`);
      if (!(await c.edit!.apply.moveLayer?.(from, to))) return fail('The keyboard did not move the layer (Keeb Studio shows why).');
      const after = [...c.sources!.layers], [moved] = after.splice(from, 1); after.splice(to, 0, moved);
      const w = await unlockCheck(c.sources!, after);
      c.edit!.notify();
      return textResult(`Moved layer ${from} to ${to}. ${SAVED_BY_USER}${w ? `\n${w}` : ''}`);
    },
  },
  {
    name: 'rename_layer',
    title: 'Rename a layer',
    description: `Renames a layer (by index). ${SAVED_BY_USER}`,
    inputSchema: {type: 'object', required: ['layer', 'name'], properties: {layer: LAYER, name: {type: 'string'}}, additionalProperties: false},
    annotations: WRITE,
    async run(c, a) {
      const why = blocked(c, true); if (why) return fail(why);
      const l = c.sources!.layers[indexOf(a.layer)], name = a.name;
      if (!l) return fail(noLayer(a.layer, c.sources!.layers.length));
      if (typeof name !== 'string') return fail(`name: a text, not ${JSON.stringify(name)}.`);
      // (The keyboard would answer an empty name as done, and keep the one it has.)
      if (!name.trim()) return fail('name: a layer\'s name cannot be empty — the keyboard does not take one away. Give the name it should have.');
      const bad = badLayerName(c, name); if (bad) return fail(bad);
      if (!(await c.edit!.apply.renameLayer(l.id, name))) return fail('The keyboard did not rename the layer (Keeb Studio shows why).');
      c.edit!.notify();
      return textResult(`Renamed layer ${a.layer} to ${name}. ${SAVED_BY_USER}`);
    },
  },
  {
    name: 'apply_settings',
    title: 'Change settings',
    description: 'Changes settings, in the form get_settings gives: read them first (with their notes), then send what should change. '
      + 'combos replaces the whole combo list (send every combo to keep; [] removes them all; each needs keys and binding). '
      + 'macros and tapdances are written by name (made when new; others stay; removing one is left to the user, see get_keyboard\'s cannot). '
      + 'timing, holdTaps (by name), pointer (by name), encoders, ballRatio, ballStraighten, sockets, connection and device change what they give; an entry may give only the fields to change. '
      + 'Values are checked as the screens check them: when one is refused, nothing is changed. '
      + `Parts not given stay as they are. Nothing is saved: ${NOT_SAVED} ${KEPT_HELP} Needs the keyboard unlocked.`,
    inputSchema: {type: 'object', additionalProperties: false, properties: Object.fromEntries(ALL_FIELDS.map(f => [f, {}]))},
    annotations: {...WRITE, idempotentHint: false},
    async run(c, a) {
      const why = blocked(c, true); if (why) return fail(why);
      const given = ALL_FIELDS.filter(f => a[f] !== undefined);
      // A part that is not one would be left out without a word (modules: its pointer, encoders… are given at the top). notes is what get_settings adds.
      const unknown = Object.keys(a).filter(k => k !== 'notes' && !(ALL_FIELDS as string[]).includes(k));
      if (unknown.length) return fail(`Nothing was changed: no part named ${unknown.join(', ')} (the parts are ${ALL_FIELDS.join(', ')}).`);
      if (!given.length) return fail(`Give at least one of: ${ALL_FIELDS.join(', ')}.`);
      if (a.combos !== undefined && !Array.isArray(a.combos)) return fail('combos: a list.');
      const s = c.sources!, cv = await converter(s);
      const asGiven: Args = macroText(Object.fromEntries(given.map(f => [f, a[f]])), textPacked), parts: Args = {...asGiven};
      await fillIn(parts, s);
      if (Array.isArray(parts.combos)) parts.combos = (parts.combos as Args[]).map(x => {
        if (!Array.isArray(x?.keys) || x.keys.length < 2 || !x.binding) throw new Refused('Each combo needs keys (2 or more positions) and binding.');
        return {name: '', layerMask: 0, enabled: true, timeoutMs: 0, requirePriorIdleMs: 0, slowRelease: 0, ...x};
      });
      const b: Backup = {format: FORMAT, version: 1, createdAt: new Date().toISOString(), keyboard: {deviceName: s.deviceName}, ...mapBindings(parts, cv.portable, turnRead(cv.portable))};
      const checked = await checkSettings(b, asGiven, s, c);
      if (checked.errors.length) return fail(`Nothing was changed: ${checked.errors.join(' ')}`);
      // The parts are written one after another: when one fails, those before it are already changed.
      try { await restore(b, s, c.edit!.apply); }
      catch (e) { c.edit!.notify(); throw Error(`${e instanceof Error ? e.message : String(e)} — it stopped partway, so some of ${given.join(', ')} may already be changed: ${PARTLY}`); }
      // Combos and tap dances can be the way to Studio Unlock.
      const unlock = parts.combos || parts.tapdances ? await unlockCheck(s, s.layers) : null;
      const w = [...checked.warnings, ...(unlock ? [unlock] : [])].join('\n');
      c.edit!.notify();
      // What the keyboard does not do yet is said: the AI would tell the user to try a change that is not there.
      const device = (parts.device ?? {}) as Record<string, unknown>;
      // (device: its power and pro are kept, its led is tried at once.)
      const kept = given.flatMap(f => (f === 'device' ? ['power', 'pro'].filter(k => device[k] !== undefined).map(k => `device.${k}`) : KEPT.includes(f) ? [f] : []));
      const tried = given.some(f => (f === 'device' ? device.led !== undefined : !KEPT.includes(f)));
      const how = !kept.length ? 'It is tried on the keyboard now and not saved'
        : `${kept.join(', ')} ${kept.length > 1 ? 'are' : 'is'} kept on Keeb Studio's screen and start${kept.length > 1 ? '' : 's'} working on the keyboard only when the user saves${tried ? '; the rest is tried on the keyboard now' : ''}. Nothing is saved`;
      return textResult(`Applied ${given.join(', ')}. ${how}: ${NOT_SAVED}${w ? `\n${w}` : ''}`);
    },
  },
  {
    name: 'discard_changes',
    title: 'Discard changes',
    description: 'Takes back every change not saved yet — the AI\'s and the user\'s on the screen — as 破棄 (Discard) does: the keyboard goes back to what it has saved. Tell the user before, as their own changes go too.',
    inputSchema: noArgs,
    annotations: {readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false},
    async run(c) {
      const why = blocked(c, true); if (why) return fail(why);
      const done = await c.edit!.discard();
      c.edit!.notify();
      if (done === false) return fail('The keyboard did not put the keys and layers back (Keeb Studio shows why); the other settings were taken back. get_changes lists what is still not saved.');
      return textResult('Took back every unsaved change.');
    },
  },
];

/**
 * The keyboard's clients for one tool call. An answer to a read is kept for the call: the checks and the restore read
 * the same lists several times, each a round trip (slow over Bluetooth; all the settings at once took over half a
 * minute). A write to a client drops what was kept of it. The request in flight is noted, so a failure says which one
 * got no answer.
 */
const IS_READ = /^(get|list)([A-Z]|$)/;
/** Answered by notifications, not by the reply: asked each time. */
const PUSHED = ['getAllActivitySettings'];
const CLIENTS = ['combo', 'macro', 'tapdance', 'pointer', 'encoder', 'holdTap', 'statusLed', 'ble', 'defaultLayer', 'osDetection', 'layoutShift'] as const;
const STORES = ['radio', 'pro', 'paw'] as const;
export function forCall(s: Sources): {sources: Sources; at: () => string} {
  let last = '', count = 0;
  const kept = <T>(memo: Map<string, Promise<T>>, key: string, read: () => Promise<T>) => {
    let v = memo.get(key);
    // A read that failed is kept too: the list of pointers ends at the first id the keyboard refuses, asked each time.
    if (!v) { v = read(); memo.set(key, v); v.catch(() => {}); }
    return v;
  };
  const note = (label: string) => { last = label; count++; };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  // `what`: the request's name and whether it is a read (kept); undefined: not a request (subscribe…).
  const wrap = (name: string, client: any, what: (method: string, args: unknown[]) => [string, boolean] | undefined) => {
    if (!client) return client;
    const memo = new Map<string, Promise<unknown>>();
    return new Proxy(client, {get(target, k) {
      const v = Reflect.get(target, k);
      if (typeof v !== 'function') return v;
      return (...args: unknown[]) => {
        const w = what(String(k), args);
        if (!w) return v.apply(target, args);
        const run = () => { note(`${name}.${w[0]}`); return v.apply(target, args) as Promise<unknown>; };
        if (!w[1]) { memo.clear(); return run(); }
        return kept(memo, `${w[0]}:${JSON.stringify(args)}`, run);
      };
    }});
  };
  const request = (method: string, args: unknown[]): [string, boolean] | undefined => {
    if (method !== 'call') return undefined;
    const kind = Object.keys((args[0] ?? {}) as object)[0] ?? '';
    return [kind, IS_READ.test(kind) && !PUSHED.includes(kind)];
  };
  const sources = {...s} as Record<string, unknown>;
  for (const k of CLIENTS) sources[k] = wrap(k, s[k], request);
  for (const k of STORES) sources[k] = wrap(k, s[k], method => (method === 'list' ? ['list', true] : method === 'write' ? ['write', false] : undefined));
  return {sources: sources as unknown as Sources, at: () => (last ? `${last}, request ${count} of this call` : '')};
}

/** The tools as MCP lists them. */
export const toolList = (): ToolInfo[] => TOOLS.map(({run: _run, ...info}) => info);

async function runNow(tool: Tool, args: Args, ctx: ToolContext): Promise<ToolResult> {
  const call = ctx.sources ? forCall(ctx.sources) : null;
  try { return await tool.run(call ? {...ctx, sources: call.sources} : ctx, args ?? {}); }
  catch (e) {
    if (e instanceof Refused) return textResult(`Nothing was changed: ${e.message}`, true);
    // (破棄 tries every part even when one fails: the AI is told what that leaves, so it does not report all or nothing.)
    const left = tool.name === 'discard_changes' ? '\nThe other unsaved changes were taken back. get_changes lists what is still not saved; discard_changes again finishes it.' : '';
    return textResult(`Failed: ${e instanceof Error ? e.message : String(e)}${call?.at() ? ` (the last request to the keyboard: ${call.at()})` : ''}${left}`, true);
  }
}

/** Answered from what the screen holds, with no request to the keyboard: these do not wait their turn. */
const AT_ONCE = ['get_keyboard', 'list_layers', 'get_key_positions'];
/** What a client sends on its own with a tool that takes no arguments (Cursor: "random_string"): not an argument of the call. */
const FILLER = ['random_string'];
/** The relay stops waiting for an answer after 30 s and tells the AI so (mcp/core/page-link): a call still waiting its turn by then is not run afterwards. */
const WAIT_MS = 25_000;
/** A call that has not ended after this long no longer holds the others back. */
const STUCK_MS = 60_000;
let turn: Promise<void> = Promise.resolve(), waiting = 0;
/** Settles when `p` does, or after `ms` (the timer is cleared, so nothing is left running). */
const ended = (p: Promise<unknown>, ms: number) => new Promise<void>(resolve => {
  const timer = setTimeout(resolve, ms), done = () => { clearTimeout(timer); resolve(); };
  p.then(done, done);
});

/**
 * Runs a tool. The calls that talk to the keyboard run one at a time, in the order they came: an AI sends several
 * at once, and two changes woven together would each be checked against a keyboard the other is changing.
 * `ctx`: the screen's state, or how to read it — read when the call's turn comes, so it has what the calls before
 * it changed. It may throw to say the call is no longer wanted (lib/ai-link: 「AI とつなぐ」 was turned off meanwhile).
 */
export function runTool(name: string, args: Args, ctx: ToolContext | (() => ToolContext)): Promise<ToolResult> {
  const tool = TOOLS.find(t => t.name === name);
  if (!tool) return Promise.resolve(textResult(`No such tool: ${name}`, true));
  // An argument the tool does not take is told, not skipped: the call would look done with part of it left out
  // (discard_changes with "only the combos" would take back everything). null is how some clients leave a field out.
  // (apply_settings names its parts itself, and takes the notes get_settings adds.)
  // Not a tool that takes none and only reads: nothing of its answer could be left out, and a client may give such a
  // tool an argument of its own (FILLER is one; under another name it would be locked out of get_keyboard).
  const takes = Object.keys(tool.inputSchema.properties ?? {});
  const open = name === 'apply_settings' || (!takes.length && tool.annotations?.readOnlyHint === true);
  const extra = open ? [] : Object.keys(args ?? {}).filter(k => args[k] !== undefined && args[k] !== null && !takes.includes(k) && !FILLER.includes(k));
  if (extra.length) return Promise.resolve(textResult(`Not run: ${name} does not take ${extra.map(k => JSON.stringify(k)).join(', ')} (${takes.length ? `it takes: ${takes.join(', ')}` : 'it takes no arguments'}).`, true));
  const now = typeof ctx === 'function' ? ctx : () => ctx;
  // `now` may refuse (the connection the call came through is gone): the call is then not run.
  const run = async () => runNow(tool, args, now());
  const failed = (e: unknown) => textResult(`Not run: ${e instanceof Error ? e.message : String(e)}`, true);
  if (AT_ONCE.includes(name)) return run().catch(failed);
  const asked = Date.now(), behind = waiting > 0;
  waiting++;
  return new Promise<ToolResult>(resolve => {
    turn = turn.then(() => {
      const result = (async () => {
        if (Date.now() - asked > WAIT_MS) return textResult('Not run: what came before this call took too long (other calls, or the user saving or discarding in Keeb Studio). This call changed nothing; ask again.', true);
        // After another call, the screen first takes in what that one changed (the state is set when it draws).
        if (behind) await new Promise(r => setTimeout(r, 30));
        return run();
      })().catch(failed).finally(() => { waiting--; });
      void result.then(resolve);
      return ended(result, STUCK_MS);
    });
  });
}

/**
 * 「キーボードに保存」 and 破棄 take their turn with the AI's calls. Both end by counting everything as saved (or taken
 * back): a call woven into one left its change on the keyboard listed nowhere and kept nowhere, or had it written
 * over by the save. `work` starts once the call under way has ended and the screen has drawn what it changed — so it
 * reads the screen then, not when the button was pressed — and the calls that come meanwhile wait for it, as long as
 * it takes (the save may ask the user first; the relay tells the AI when a call waited too long).
 * `settled` (lib/use-runtime): the same for a change the page itself is still sending — pressed right after it (the
 * click that leaves a number box sends the number and presses the button), the save went without it.
 */
export function inTurn<T>(work: () => Promise<T>, settled?: () => Promise<boolean>): Promise<T> {
  const behind = waiting > 0;
  waiting++;
  const result = turn.then(async () => {
    if ((await settled?.()) || behind) await new Promise(r => setTimeout(r, 30));
    return work();
  }).finally(() => { waiting--; });
  turn = result.then(() => {}, () => {});
  return result;
}
