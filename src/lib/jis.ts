import {t} from './i18n.ts';
/**
 * What a key types on a computer set to the Japanese (JIS) layout, for the keys whose printed character
 * differs from US. Keys are HID keyboard usages (page 7); `shift` is the left/right shift modifier.
 */
const table: Record<number, [string, string]> = {
  0x1f: ['2', '"'], 0x23: ['6', '&'], 0x24: ['7', "'"], 0x25: ['8', '('], 0x26: ['9', ')'], 0x27: ['0', ''],
  0x2d: ['-', '='], 0x2e: ['^', '~'], 0x2f: ['@', '`'], 0x30: ['[', '{'], 0x32: [']', '}'], 0x31: [']', '}'],
  0x33: [';', '+'], 0x34: [':', '*'], 0x35: [t('半/全'), ''], 0x87: ['\\', '_'], 0x89: ['¥', '|'],
};

/** The JIS label of a ZMK key value (modifiers in the top byte), or null when it is the same as US. */
export function jisLabel(value: number): string | null {
  const v = value >>> 0, page = (v >>> 16) & 0xff, usage = v & 0xffff, mods = v >>> 24;
  if (page !== 7 || !(usage in table)) return null;
  const shift = !!(mods & 0x22);
  if (mods & ~0x22) return null;
  return table[usage][shift ? 1 : 0] || null;
}

/** What Shift + a key types on a US layout (HID usage → character). Letters are drawn as they are. */
const usShift: Record<number, string> = {
  0x1e: '!', 0x1f: '@', 0x20: '#', 0x21: '$', 0x22: '%', 0x23: '^', 0x24: '&', 0x25: '*', 0x26: '(', 0x27: ')',
  0x2d: '_', 0x2e: '+', 0x2f: '{', 0x30: '}', 0x31: '|', 0x33: ':', 0x34: '"', 0x35: '~', 0x36: '<', 0x37: '>', 0x38: '?',
};

/**
 * The character typed by a key with only Shift held (LS(N9) → "("), for drawing the keymap: the symbol, not
 * "⇧9". JIS where it differs from US. Null when there is no Shift, other modifiers too, or no such character.
 */
export function shiftedLabel(value: number, jis: boolean): string | null {
  const v = value >>> 0, page = (v >>> 16) & 0xff, usage = v & 0xffff, mods = v >>> 24;
  if (page !== 7 || !(mods & 0x22) || mods & ~0x22) return null;
  return (jis ? jisLabel(v) : null) ?? usShift[usage] ?? null;
}
