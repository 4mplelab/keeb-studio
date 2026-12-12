/** The US key (and whether Shift is pressed with it) that types each printable character. */
const US_CHARS: Record<string, [string, boolean]> = {};
for (const [plain, shifted, name] of [
  ['1', '!', 'N1'], ['2', '@', 'N2'], ['3', '#', 'N3'], ['4', '$', 'N4'], ['5', '%', 'N5'], ['6', '^', 'N6'], ['7', '&', 'N7'],
  ['8', '*', 'N8'], ['9', '(', 'N9'], ['0', ')', 'N0'], ['-', '_', 'MINUS'], ['=', '+', 'EQUAL'], ['[', '{', 'LBKT'], [']', '}', 'RBKT'],
  ['\\', '|', 'BSLH'], [';', ':', 'SEMI'], ["'", '"', 'SQT'], ['`', '~', 'GRAVE'], [',', '<', 'COMMA'], ['.', '>', 'DOT'], ['/', '?', 'FSLH'],
] as const) { US_CHARS[plain] = [name, false]; US_CHARS[shifted] = [name, true]; }
for (const c of 'abcdefghijklmnopqrstuvwxyz') { US_CHARS[c] = [c.toUpperCase(), false]; US_CHARS[c.toUpperCase()] = [c.toUpperCase(), true]; }

/** A printable character → [the US key's name in keycodes.json, with Shift]; null for anything else. */
export const usKeyOfChar = (key: string): [string, boolean] | null => US_CHARS[key] ?? null;
