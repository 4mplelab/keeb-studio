import {keycodes} from './keycodes';
import type {ZmkBehavior, ZmkBinding} from '@4mplelab/keebline-zmk';
import {t} from './i18n.ts';
import {modName} from './os.ts';
import {runtimeEntryKind} from './runtime-behaviors';
import type {CustomBehavior} from './definitions';
import {isLayoutShiftInternal, layoutKeyOf} from './layout-shift';

export type Notation = 'easy' | 'zmk';
export type RoleId = 'key' | 'mod-tap' | 'layer' | 'layer-tap' | 'mouse' | 'macro' | 'tapdance' | 'layout' | 'trans' | 'none' | 'other';

interface Role {id: RoleId; icon: string; /** Roles of one group sit together in the list, a thin line between groups. */ group: number; aliases: string[]; easy: {title: string; desc: string}; zmk: {title: string; desc: string}}

/** The roles of the key editor (screen design: 選んだキーの役割). `other` takes any behavior the firmware lists. */
export const roles: Role[] = [
  {id: 'key', group: 0, icon: 'A', aliases: ['kp'], easy: {title: t('文字・記号を入力'), desc: t('A、1、Enter、ショートカットなど')}, zmk: {title: 'Key Press', desc: '&kp'}},
  {id: 'mod-tap', group: 0, icon: '⇧', aliases: ['mt'], easy: {title: t('長押しで別のキー'), desc: t('長押しで修飾キー、短く押すと文字')}, zmk: {title: 'Mod-Tap', desc: t('&mt  hold: 修飾キー / tap: キーコード')}},
  {id: 'layer', group: 1, icon: '≡', aliases: ['mo', 'tog', 'to', 'sl'], easy: {title: t('レイヤーを切り替え'), desc: t('Fn キーのような動き')}, zmk: {title: 'Momentary / Toggle / To', desc: '&mo, &tog, &to, &sl'}},
  {id: 'layer-tap', group: 1, icon: '⇵', aliases: ['lt'], easy: {title: t('長押しでレイヤー'), desc: t('長押しでレイヤー、短く押すと文字')}, zmk: {title: 'Layer-Tap', desc: t('&lt  hold: レイヤー / tap: キーコード')}},
  {id: 'mouse', group: 2, icon: '◉', aliases: ['mkp', 'mmv', 'msc'], easy: {title: t('マウスのボタン・移動'), desc: t('クリック・スクロールなど')}, zmk: {title: 'Mouse', desc: '&mkp, &mmv, &msc'}},
  // Made on the コンボ・マクロ page; the key runs one of them by its number (&rmacro 0 / &rtd 0). The firmware may name them only.
  {id: 'macro', group: 2, icon: '▶', aliases: ['rmacro'], easy: {title: t('マクロ'), desc: t('作ったマクロを実行する')}, zmk: {title: 'Runtime Macro', desc: '&rmacro'}},
  {id: 'tapdance', group: 2, icon: '⋯', aliases: ['rtd'], easy: {title: t('タップダンス'), desc: t('押した回数で動作を変える')}, zmk: {title: 'Runtime Tap Dance', desc: '&rtd'}},
  // US/JIS and the Ctrl swap (zmk-feature-endpoint-layout-shift): only when the firmware has them.
  {id: 'layout', group: 3, icon: '⌘', aliases: [], easy: {title: t('配列・OS'), desc: t('US/JIS の切り替え、Ctrl の入れ替え')}, zmk: {title: 'Layout Shift', desc: '&els_jis_tog, &els_swap_tog…'}},
  {id: 'other', group: 3, icon: '…', aliases: [], easy: {title: t('そのほかの動作'), desc: t('接続先・出力先・電源など')}, zmk: {title: 'Other', desc: t('FW のすべての behavior')}},
  {id: 'trans', group: 3, icon: '↓', aliases: ['trans'], easy: {title: t('下のレイヤーと同じ'), desc: t('このレイヤーでは何も決めない')}, zmk: {title: 'Transparent', desc: '&trans'}},
  {id: 'none', group: 3, icon: '∅', aliases: ['none'], easy: {title: t('何もしない'), desc: t('キーを無効にする')}, zmk: {title: 'None', desc: '&none'}},
];

/** The connected keyboard's own behaviors (keyboard.json `behaviors`), set when its definition is known. */
let custom: Record<string, CustomBehavior> = {};
export function setCustomBehaviors(list: Record<string, CustomBehavior> | undefined) { custom = list ?? {}; }
const customOf = (bh: ZmkBehavior | undefined) => !bh ? undefined
  : custom[bh.alias] ?? Object.values(custom).find(c => c.name && c.name.toLowerCase() === bh.name.toLowerCase());

/** The short name on the key for a keyboard's own behavior (keyboard.json `values[].key`), if it has one. */
export function customKeyLabel(b: ZmkBinding, behaviors: ZmkBehavior[]): string | null {
  const key = customOf(behaviors.find(x => x.id === b.behaviorId))?.values.find(v => v.value === b.param1)?.key;
  return key ? t(key) : null;
}

/** The role a behavior belongs to: by its alias, or for runtime macros / tap dances by name too. */
export function roleOfBehavior(b: ZmkBehavior | undefined): RoleId {
  if (layoutKeyOf(b)) return 'layout';
  const kind = runtimeEntryKind(b);
  if (kind) return kind === 'rtd' ? 'tapdance' : 'macro';
  return roles.find(r => r.aliases.includes(b?.alias ?? ''))?.id ?? 'other';
}
/** Roles whose behaviors this keyboard has (`other` always). */
export const availableRoles = (behaviors: ZmkBehavior[]) =>
  roles.filter(r => r.id === 'other' || behaviors.some(b => roleOfBehavior(b) === r.id));
/** The behaviors only reachable from そのほかの動作 (not Key Press, layers, mouse, macros… which have their own role). */
export const otherBehaviors = (behaviors: ZmkBehavior[]) => behaviors.filter(b => roleOfBehavior(b) === 'other' && !isLayoutShiftInternal(b));

export function roleOf(binding: ZmkBinding, behaviors: ZmkBehavior[]): RoleId {
  return roleOfBehavior(behaviors.find(b => b.id === binding.behaviorId));
}

/**
 * A readable label for a behavior outside the basic roles (かんたん表記), instead of its parameter numbers:
 * "接続先 2" rather than "Bluetooth 3 1". Known ZMK behaviors by name; others by the name of the chosen constant.
 */
export function friendlyLabel(b: ZmkBinding, behaviors: ZmkBehavior[]): string | null {
  const bh = behaviors.find(x => x.id === b.behaviorId);
  const layout = layoutKeyOf(bh);
  if (layout) return t(layout.key);
  if (!bh || roleOfBehavior(bh) !== 'other') return null;
  const own = customOf(bh)?.values.find(v => v.value === b.param1);
  if (own) return t(own.label);
  const is = (alias: string, name: RegExp) => bh.alias === alias || name.test(bh.name);
  // &bt_hold (LisM keymaps, shown as "BT Hold"): clearing registrations only on a 1-second hold, so it is not done by accident.
  if (is('bt_hold', /^(bt|bluetooth).?hold$/i)) return [t('長押しで解除'), t('長押しで次へ'), t('長押しで前へ'), null, t('長押しで全解除')][b.param1] ?? null;
  if (is('bt', /^bluetooth$/i)) {
    // dt-bindings/zmk/bt.h: CLR 0, NXT 1, PRV 2, SEL 3, CLR_ALL 4, DISC 5. Profiles are shown from 1.
    const n = b.param2 + 1;
    return [t('接続を解除'), t('次の接続先'), t('前の接続先'), t`接続先 ${n}`, t('全接続を解除'), t`接続先 ${n} 切断`][b.param1] ?? null;
  }
  if (is('out', /output/i)) return [t('USB/BT 切替'), t('USB に出力'), t('BT に出力')][b.param1] ?? null; // OUT_TOG 0, OUT_USB 1, OUT_BLE 2
  if (is('studio_unlock', /studio.?unlock/i)) return t('Studio 解除');
  if (is('bootloader', /bootloader/i)) return t('書き込みモード');
  if (is('sys_reset', /^(sys_)?reset$/i)) return t('再起動');
  if (is('soft_off', /soft.?off/i)) return t('電源オフ');
  if (is('caps_word', /caps.?word/i)) return 'Caps Word';
  if (is('key_repeat', /key.?repeat/i)) return t('直前を繰り返す');
  // zmk-vfx-status-led &sled: SLED_BATTERY 0, SLED_CONNECTION 1, SLED_BOTH 2.
  if (is('sled', /^status.?led$/i)) return [t('電池残量を表示'), t('接続状態を表示'), t('残量と接続を表示')][b.param1] ?? null;
  const constant = bh.metadata.flatMap(s => s.param1).find(p => p.constant === b.param1);
  return constant ? `${bh.name} ${constant.name}` : bh.name || null;
}

export const behaviorFor = (behaviors: ZmkBehavior[], alias: string) => behaviors.find(b => b.alias === alias);

/**
 * One button of そのほかの動作 (screen design 2026-12-19): a picture (`icon`, drawn by the editor; `mark`: letters on
 * it), a short name (the group's title and `sub` say the rest), `sub`: a small heading inside the group, `hold`: it
 * acts only when held.
 */
export interface OtherItem {binding: ZmkBinding; label: string; icon?: string; mark?: string; sub?: string; hold?: boolean; small?: boolean}

/**
 * そのほかの動作 as buttons in groups (かんたん表記): the BLE connections, the output, the keyboard itself, typing
 * helpers, the status LED, and the keyboard's own behaviors. Behaviors not known here stay reachable from the ZMK
 * list below the buttons.
 */
export function otherGroups(behaviors: ZmkBehavior[]): {title: string; items: OtherItem[]; notes: string[]}[] {
  const others = otherBehaviors(behaviors);
  const find = (alias: string, name: RegExp) => others.find(b => b.alias === alias || name.test(b.name));
  const of = (b: ZmkBehavior | undefined, ...items: [number, number, Omit<OtherItem, 'binding'>][]): OtherItem[] =>
    b ? items.map(([param1, param2, rest]) => ({binding: {behaviorId: b.id, param1, param2}, ...rest})) : [];
  // dt-bindings/zmk/bt.h: CLR 0, NXT 1, PRV 2, SEL 3, CLR_ALL 4. The number of connections from the firmware's SEL range.
  const bt = find('bt', /^bluetooth$/i);
  const sel = bt?.metadata.find(s => s.param1.some(p => p.constant === 3))?.param2.find(p => p.range)?.range;
  const count = sel ? Math.min(8, sel.max - sel.min + 1) : 5;
  const hold = find('bt_hold', /^(bt|bluetooth).?hold$/i);
  const pick = t('選ぶ'), step = t('順に移る'), clear = t('登録を消す');
  return [
    {title: t('接続先（BLE）'), items: [
      ...of(bt, ...Array.from({length: count}, (_, i) => [3, i, {label: t`接続先 ${i + 1}`, icon: 'bt', mark: String(i + 1), sub: pick, small: true}] as [number, number, Omit<OtherItem, 'binding'>])),
      ...of(bt, [2, 0, {label: t('前へ'), icon: 'prev', sub: step, small: true}], [1, 0, {label: t('次へ'), icon: 'next', sub: step, small: true}],
        [0, 0, {label: t('いまの接続先'), icon: 'bt-clear', sub: clear}], [4, 0, {label: t('すべて'), icon: 'trash', sub: clear}]),
      ...of(hold, [0, 0, {label: t('いまの接続先'), icon: 'bt-clear', sub: clear, hold: true}], [4, 0, {label: t('すべて'), icon: 'trash', sub: clear, hold: true}]),
    ]},
    {title: t('出力先'), items: of(find('out', /output/i), [0, 0, {label: t('USB / BT 切替'), icon: 'out-toggle'}], [1, 0, {label: t('USB に出す'), icon: 'usb'}], [2, 0, {label: t('Bluetooth に出す'), icon: 'bt'}])},
    {title: t('キーボード本体'), items: [...of(find('studio_unlock', /studio.?unlock/i), [0, 0, {label: t('Studio 解除'), icon: 'unlock'}]), ...of(find('sys_reset', /^(sys_)?reset$/i), [0, 0, {label: t('再起動'), icon: 'restart'}]),
      ...of(find('bootloader', /bootloader/i), [0, 0, {label: t('書き込みモード'), icon: 'bootloader'}]), ...of(find('soft_off', /soft.?off/i), [0, 0, {label: t('電源オフ'), icon: 'power'}])]},
    {title: t('入力の補助'), items: [...of(find('caps_word', /caps.?word/i), [0, 0, {label: 'Caps Word', icon: 'caps-word'}]), ...of(find('key_repeat', /key.?repeat/i), [0, 0, {label: t('直前を繰り返す'), icon: 'repeat'}])]},
    {title: 'LED', items: of(find('sled', /^status.?led$/i), [0, 0, {label: t('電池の残り'), icon: 'led-battery'}], [1, 0, {label: t('接続の状態'), icon: 'led-connection'}], [2, 0, {label: t('残りと接続'), icon: 'led-both'}])},
  ].map(g => ({...g, items: [...g.items, ...ownItems(others, g.title)], notes: ownNotes(others, g.title)}))
   .concat(ownGroups(others).filter(title => ![t('接続先（BLE）'), t('出力先'), t('キーボード本体'), t('入力の補助'), 'LED'].includes(title)).map(title => ({title, items: ownItems(others, title), notes: ownNotes(others, title)})))
   .filter(g => g.items.length);
}
/** The keyboard's own behaviors that the firmware has, as buttons of the group they name (default キーボード本体). */
const groupOf = (c: CustomBehavior) => t(c.group ?? 'キーボード本体');
function ownItems(others: ZmkBehavior[], title: string): OtherItem[] {
  return others.flatMap(bh => { const c = customOf(bh); return c && groupOf(c) === title
    ? c.values.map(v => ({binding: {behaviorId: bh.id, param1: v.value, param2: 0}, label: t(v.key ?? v.label), icon: v.icon, mark: v.mark})) : []; });
}
const ownNotes = (others: ZmkBehavior[], title: string) => others.flatMap(bh => { const c = customOf(bh); return c?.note && groupOf(c) === title ? [t(c.note)] : []; });
const ownGroups = (others: ZmkBehavior[]) => [...new Set(others.flatMap(bh => { const c = customOf(bh); return c ? [groupOf(c)] : []; }))];

const A = 0x70004;
const tapOf = (b: ZmkBinding, alias: string) => (alias === 'kp' ? b.param1 & 0xffffff : alias === 'mt' || alias === 'lt' ? b.param2 : A) || A;

/** Switch a binding to a role, keeping the tap key, modifiers and layer where they still apply. */
export function toRole(role: RoleId, from: ZmkBinding, behaviors: ZmkBehavior[], firstLayer: number): ZmkBinding | null {
  const alias = behaviors.find(b => b.id === from.behaviorId)?.alias ?? '';
  const tap = tapOf(from, alias), layer = ['mo', 'tog', 'to', 'sl', 'lt'].includes(alias) ? from.param1 : firstLayer;
  const make = (a: string, param1: number, param2 = 0) => { const b = behaviorFor(behaviors, a); return b ? {behaviorId: b.id, param1, param2} : null; };
  switch (role) {
    case 'key': return make('kp', alias === 'mt' ? (modBitsOf(from.param1) << 24 | tap) >>> 0 : tap);
    case 'mod-tap': return make('mt', alias === 'kp' && from.param1 >>> 24 ? modUsage(from.param1 >>> 24) : 0x700e1, tap);
    case 'layer': return make('mo', layer);
    case 'layer-tap': return make('lt', layer, tap);
    case 'mouse': return make('mkp', 1);
    case 'trans': return make('trans', 0);
    case 'none': return make('none', 0);
    default: return null;
  }
}

/** Modifier keys as HID usages (for &mt hold) and as bits (for &kp). */
// `easy`: the name on the OS chosen in 設定 (Cmd on a Mac, Win on Windows, Super on Linux), read when shown.
const mod = (bit: number, usage: number, kind: 'gui' | 'alt' | 'ctrl' | 'shift', right: boolean, zmk: string) =>
  ({bit, usage, zmk, get easy() { return right ? t`右 ${modName(kind)}` : modName(kind); }});
export const modifierKeys = [
  mod(1, 0x700e1, 'shift', false, 'LSFT'), mod(0, 0x700e0, 'ctrl', false, 'LCTL'), mod(2, 0x700e2, 'alt', false, 'LALT'), mod(3, 0x700e3, 'gui', false, 'LGUI'),
  mod(5, 0x700e5, 'shift', true, 'RSFT'), mod(4, 0x700e4, 'ctrl', true, 'RCTL'), mod(6, 0x700e6, 'alt', true, 'RALT'), mod(7, 0x700e7, 'gui', true, 'RGUI'),
];
const modBitsOf = (usage: number) => { const m = modifierKeys.find(k => k.usage === (usage & 0xffffff)); return (usage >>> 24 | (m ? 1 << m.bit : 0)) & 0xff; };
const modUsage = (bits: number) => modifierKeys.find(k => bits & 1 << k.bit)!.usage;

export const layerKinds = [
  {alias: 'mo', easy: t('押す間'), zmk: '&mo'},
  {alias: 'tog', easy: t('切替'), zmk: '&tog'},
  {alias: 'to', easy: t('移動'), zmk: '&to'},
  {alias: 'sl', easy: t('1 回だけ'), zmk: '&sl'},
];

/** Hold labels on the keymap: layer numbers keep them short (押す間 3 / LT 3). */
export function holdLabel(alias: string, binding: ZmkBinding, layerNo: (id: number) => number, notation: Notation): string | null {
  const n = layerNo(binding.param1);
  if (alias === 'lt') return notation === 'easy' ? t`押す間 ${n}` : `LT ${n}`;
  // かんたん keeps the keymap-drawer / snapshot label (e.g. the ⌥ icon); ZMK spells it out.
  if (alias === 'mt') { const m = modifierKeys.find(k => k.usage === (binding.param1 & 0xffffff)); return m && notation === 'zmk' ? `MT ${m.zmk}` : null; }
  return null;
}
export function tapLabel(alias: string, binding: ZmkBinding, layerNo: (id: number) => number, notation: Notation): string | null {
  const kind = layerKinds.find(k => k.alias === alias);
  if (!kind) return null;
  const n = layerNo(binding.param1);
  return notation === 'easy' ? `${kind.easy} ${n}` : `${alias.toUpperCase()} ${n}`;
}

const shortName = (usage: number) => {
  const names = keycodes.find(k => k.value === (usage & 0xffffff) >>> 0)?.names;
  return names ? [...names].sort((a, b) => a.length - b.length)[0] : `0x${(usage >>> 0).toString(16)}`;
};
const wrap = ['LC', 'LS', 'LA', 'LG', 'RC', 'RS', 'RA', 'RG'];
/** ZMK keymap notation (&kp LS(N1)), for the ZMK display. Layers are written as their index. */
export function zmkCode(b: ZmkBinding, behaviors: ZmkBehavior[], layerNo: (id: number) => number): string {
  const bh = behaviors.find(x => x.id === b.behaviorId), alias = bh?.alias ?? '';
  // A name that already includes the modifiers (EXCL = LS(N1)) wins; otherwise wrap: LC(LS(A)).
  const key = (u: number) => {
    const exact = keycodes.find(k => k.value === u >>> 0);
    if (exact) return [...exact.names].sort((a, c) => a.length - c.length)[0];
    let s = shortName(u); for (let i = 7; i >= 0; i--) if (u >>> 24 & 1 << i) s = `${wrap[i]}(${s})`; return s;
  };
  if (alias === 'kp') return `&kp ${key(b.param1)}`;
  if (alias === 'mt') return `&mt ${shortName(b.param1)} ${key(b.param2)}`;
  if (alias === 'lt') return `&lt ${layerNo(b.param1)} ${key(b.param2)}`;
  if (['mo', 'tog', 'to', 'sl'].includes(alias)) return `&${alias} ${layerNo(b.param1)}`;
  if (alias === 'trans' || alias === 'none') return `&${alias}`;
  const params = [b.param1, b.param2].filter((v, i) => v || (i === 0 && bh?.metadata.some(s => s.param1.length))).join(' ');
  if (b.behaviorId === -1) return t('不明な動作（この FW にない動作）');
  return `${alias ? '&' + alias : bh?.name ?? `behavior ${b.behaviorId}`}${params ? ' ' + params : ''}`;
}

/** Plain-language label of a binding (かんたん表記). */
export function easyLabel(b: ZmkBinding, behaviors: ZmkBehavior[], layerNo: (id: number) => number, keyName: (u: number) => string): string {
  const bh = behaviors.find(x => x.id === b.behaviorId), alias = bh?.alias ?? '';
  // A key with its own name (LPAR = Shift + 9) shows what it types: "(", not "Shift + 9".
  const withMods = (u: number) => { const whole = u >>> 24 ? keyName(u) : ''; return whole && !/^(0x|[A-Z0-9_]+$)/.test(whole) ? whole : withEach(u); }; // a bare ZMK name (TILDE2) or a number is not a label
  const withEach = (u: number) => [...modifierKeys.filter(m => u >>> 24 & 1 << m.bit).map(m => m.easy), keyName(u & 0xffffff)].join(' + ');
  if (alias === 'kp') return withMods(b.param1);
  if (alias === 'mt') return t`長押し ${modifierKeys.find(m => m.usage === (b.param1 & 0xffffff))?.easy ?? keyName(b.param1)} / ${withMods(b.param2)}`;
  if (alias === 'lt') return t`押す間 ${layerNo(b.param1)} / ${withMods(b.param2)}`;
  const kind = layerKinds.find(k => k.alias === alias);
  if (kind) return `${kind.easy} ${layerNo(b.param1)}`;
  if (alias === 'trans') return t('下と同じ');
  if (alias === 'none') return t('何もしない');
  return friendlyLabel(b, behaviors) ?? zmkCode(b, behaviors, layerNo);
}
