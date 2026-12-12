import {keycodes} from './keycodes';
import {usKeyOfChar} from './us-chars';

/**
 * KeyboardEvent.code is the physical key, like a HID usage, so the result does not depend on the
 * OS layout (US / JIS). Modifier keys are left to the modifier buttons.
 */
const names: Record<string, string> = {
  Enter: 'RET', Space: 'SPACE', Tab: 'TAB', Backspace: 'BSPC', Delete: 'DEL', Insert: 'INS', CapsLock: 'CAPS',
  Minus: 'MINUS', Equal: 'EQUAL', BracketLeft: 'LBKT', BracketRight: 'RBKT', Backslash: 'BSLH', Semicolon: 'SEMI',
  Quote: 'SQT', Backquote: 'GRAVE', Comma: 'COMMA', Period: 'DOT', Slash: 'FSLH', IntlBackslash: 'NON_US_BSLH',
  ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', ArrowUp: 'UP', ArrowDown: 'DOWN', Home: 'HOME', End: 'END', PageUp: 'PG_UP', PageDown: 'PG_DN',
  PrintScreen: 'PSCRN', IntlYen: 'INT_YEN', IntlRo: 'INT_RO', Convert: 'INT_HENKAN', NonConvert: 'INT_MUHENKAN',
  KanaMode: 'INT_KATAKANAHIRAGANA', Lang1: 'LANG1', Lang2: 'LANG2',
};

export function usageFromCode(code: string): number | null {
  const name = /^Key([A-Z])$/.exec(code)?.[1] ?? (/^Digit(\d)$/.exec(code) ? `N${code.slice(5)}` : /^F([1-9]|1[0-2])$/.test(code) ? code : names[code]);
  return name ? keycodes.find(k => k.names.includes(name))?.value ?? null : null;
}

/**
 * KeyboardEvent.key → the US key that types it, with Shift when needed (`@` → Shift + 2). For a firmware that
 * converts US → JIS itself (zmk-layout-shift): its keymap is written in US keys, so what was typed is what to
 * assign, whatever the layout of the computer's own keyboard. Null for keys that are not one printable character.
 */
export function usageFromChar(key: string): number | null {
  const hit = usKeyOfChar(key);
  if (!hit) return null;
  const usage = keycodes.find(k => k.names.includes(hit[0]))?.value;
  return usage === undefined ? null : hit[1] ? (usage | 1 << 1 << 24) >>> 0 : usage;
}
