import {keycodes, type Keycode} from './keycodes';
import {t} from './i18n.ts';

/**
 * The key picker's kinds (screen design), shown as tiles with a picture. Names are ZMK key names; the label is what the
 * button shows. `short`: the tile's name where the panel is narrow (floating window, phone).
 */
export type CategoryId = 'chars' | 'nums' | 'syms' | 'space' | 'arrows' | 'fn' | 'jp' | 'media';
const groups: {id: CategoryId; name: string; short?: string; keys: [string, string?][]}[] = [
  {id: 'chars', name: t('文字'), keys: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(c => [c])},
  {id: 'nums', name: t('数字'), keys: [...'1234567890'].map(d => [`N${d}`, d])},
  // One kind for all symbols, with and without Shift (two tiles of symbols were hard to tell apart).
  {id: 'syms', name: t('記号'), keys: [['MINUS', '-'], ['EQUAL', '='], ['LBKT', '['], ['RBKT', ']'], ['BSLH', '\\'], ['SEMI', ';'], ['SQT', "'"], ['GRAVE', '`'], ['COMMA', ','], ['DOT', '.'], ['FSLH', '/'], ['NON_US_HASH', '#（ISO）'],
    ['EXCL', '!'], ['AT', '@'], ['HASH', '#'], ['DLLR', '$'], ['PRCNT', '%'], ['CARET', '^'], ['AMPS', '&'], ['STAR', '*'], ['LPAR', '('], ['RPAR', ')'], ['UNDER', '_'], ['PLUS', '+'], ['LBRC', '{'], ['RBRC', '}'], ['PIPE', '|'], ['COLON', ':'], ['DQT', '"'], ['TILDE', '~'], ['LT', '<'], ['GT', '>'], ['QMARK', '?']]},
  {id: 'space', name: t('Enter・空白'), keys: [['RET', 'Enter'], ['SPACE', 'Space'], ['TAB', 'Tab'], ['ESC', 'Esc'], ['BSPC', 'BS'], ['DEL', 'Del'], ['CAPS', 'Caps'], ['INS', 'Ins'], ['PSCRN', 'PrtSc']]},
  {id: 'arrows', name: t('矢印・移動'), short: t('矢印'), keys: [['LEFT', '←'], ['DOWN', '↓'], ['UP', '↑'], ['RIGHT', '→'], ['HOME', 'Home'], ['END', 'End'], ['PG_UP', 'PgUp'], ['PG_DN', 'PgDn']]},
  {id: 'fn', name: 'F1〜F12', short: t('F キー'), keys: Array.from({length: 12}, (_, i) => [`F${i + 1}`])},
  {id: 'jp', name: t('日本語入力'), short: t('日本語'), keys: [['LANG1', t('かな')], ['LANG2', t('英数')], ['INT_HENKAN', t('変換')], ['INT_MUHENKAN', t('無変換')], ['INT_KATAKANAHIRAGANA', t('かな/カナ')], ['INT_YEN', '¥'], ['INT_RO', t('ろ')]]},
  {id: 'media', name: t('メディア'), keys: [['C_VOL_UP', t('音量+')], ['C_VOL_DN', t('音量-')], ['C_MUTE', t('ミュート')], ['C_PP', t('再生/停止')], ['C_NEXT', t('次')], ['C_PREV', t('前')], ['C_BRI_UP', t('明るく')], ['C_BRI_DN', t('暗く')]]},
];

export interface PickKey {value: number; label: string; name: string}

const byName = (name: string) => keycodes.find(k => k.names.includes(name));
export const categories = groups.map(g => ({
  id: g.id, name: g.name, short: g.short ?? g.name,
  keys: g.keys.flatMap(([name, label]) => { const k = byName(name); return k ? [{value: k.value, label: label ?? name, name}] : []; }) as PickKey[],
}));

/** Short label for a usage: the picker's label when it has one, else the first ZMK name. */
export function keyLabel(value: number): string {
  for (const c of categories) { const k = c.keys.find(k => k.value === value >>> 0); if (k) return k.label; }
  return keycodes.find((k: Keycode) => k.value === value >>> 0)?.names[0] ?? `0x${(value >>> 0).toString(16)}`;
}
