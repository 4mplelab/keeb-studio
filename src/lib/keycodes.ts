import table from '@4mplelab/keebline-zmk/keycodes.json' with {type: 'json'};

export interface Keycode {value: number; names: string[]}

/** ZMK key names grouped by HID usage (aliases share one entry). */
export const keycodes: Keycode[] = (() => {
  const byValue = new Map<number, string[]>();
  for (const [name, value] of Object.entries(table as Record<string, number>)) {
    const v = value >>> 0;
    byValue.set(v, [...(byValue.get(v) ?? []), name]);
  }
  return [...byValue].map(([value, names]) => ({value, names}));
})();

export const keycodeName = (value: number) => keycodes.find(k => k.value === value >>> 0)?.names[0];

export function searchKeycodes(query: string, limit = 60): Keycode[] {
  const q = query.trim().toUpperCase().replace(/^&?KP\s+/, '');
  if (!q) return keycodes.slice(0, limit);
  const exact = keycodes.filter(k => k.names.includes(q));
  const rest = keycodes.filter(k => !exact.includes(k) && k.names.some(n => n.includes(q)));
  return [...exact, ...rest].slice(0, limit);
}

/** Modifier bits in the top byte of a &kp usage. */
export const modifiers = [
  {bit: 0, name: 'LCTRL'}, {bit: 1, name: 'LSHFT'}, {bit: 2, name: 'LALT'}, {bit: 3, name: 'LGUI'},
  {bit: 4, name: 'RCTRL'}, {bit: 5, name: 'RSHFT'}, {bit: 6, name: 'RALT'}, {bit: 7, name: 'RGUI'},
];
