import type {Snapshot} from '@4mplelab/keebline';
import type {ZmkBehavior} from '@4mplelab/keebline-zmk';
import type {RawLayer} from './use-editor';
import {customKeyLabel, friendlyLabel, holdLabel, tapLabel, type Notation} from './roles';
import {applyDisplayRules, type DisplayRule} from '@4mplelab/keebline-render/display-model';
import {jisLabel, shiftedLabel} from './jis';
import {currentOs, modName, osLegend} from './os';
import {keyLabel} from './key-categories';

/**
 * The keymap labels in the chosen notation. Only the layer and mod-tap labels differ
 * (押す間 3 ↔ LT 3, 切替 1 ↔ TOG 1, ⌥ ↔ MT LALT); the rest come from the snapshot as they are.
 */
export function inNotation(snapshot: Snapshot, layers: RawLayer[], behaviors: ZmkBehavior[], notation: Notation, rules: DisplayRule[] = [], jis = false,
  entryName: (b: RawLayer['bindings'][number]) => {kind: string; name: string} | null = () => null): Snapshot {
  // keymap-drawer rules first (they do not depend on the notation), then the layer / mod-tap labels.
  if (rules.length) snapshot = {...snapshot, layers: snapshot.layers.map(l => l.legends ? {...l, legends: l.legends.map(g => applyDisplayRules(g, rules).legend)} : l)};
  // Modifier symbols (⌘ ⌥ ⌃) as words on Windows and Linux (設定 → 使用する OS).
  if (currentOs() !== 'mac') snapshot = {...snapshot, layers: snapshot.layers.map(l => ({...l, labels: l.labels.map(x => osLegend(x)),
    ...(l.legends ? {legends: l.legends.map(g => ({...g, tap: osLegend(g.tap), hold: osLegend(g.hold), shifted: osLegend(g.shifted)}))} : {})}))};
  if (!layers.length) return snapshot;
  const layerNo = (id: number) => Math.max(0, layers.findIndex(l => l.id === id));
  const alias = new Map(behaviors.map(b => [b.id, b.alias]));
  return {...snapshot, layers: snapshot.layers.map(l => {
    const raw = layers.find(r => r.id === l.id);
    if (!raw) return l;
    const legends = (l.legends ?? l.labels.map(tap => ({tap, hold: '', shifted: '', kind: 'normal' as const}))).map((g, p) => {
      const b = raw.bindings[p], a = b && alias.get(b.behaviorId);
      // A runtime tap dance / macro: its name (かんたん), or rtd 0 / rmacro 0 as in a keymap (ZMK). Its behavior may have no alias.
      const entry = b && entryName(b);
      if (entry) return {...g, tap: notation === 'easy' ? entry.name : `${entry.kind} ${b.param1}`, hold: '', kind: 'normal' as const};
      // Bluetooth, output and other behaviors: what they do (接続先 2), not their parameter numbers.
      const friendly = b && notation === 'easy' ? customKeyLabel(b, behaviors) ?? friendlyLabel(b, behaviors) : null;
      if (friendly) return {...g, tap: friendly, hold: '', kind: 'normal' as const};
      if (!b || !a) return g;
      const tap = tapLabel(a, b, layerNo, notation);
      if (tap) return {...g, tap, hold: '', kind: 'layer' as const};
      const hold = holdLabel(a, b, layerNo, notation);
      const key = a === 'kp' ? b.param1 : a === 'mt' || a === 'lt' ? b.param2 : 0;
      // Shift + a key is drawn as the symbol it types (LS(N9) → "("); other modifier combinations as modifier
      // symbols (Ctrl+Shift+V → ⌃⇧V). The editor still spells them out.
      // (Only labels still spelled out with "+": a keymap-drawer rule's own label or icon is kept.)
      const shown = shiftedLabel(key, jis) ?? (g.tap.includes('+') ? withModifiers(key, jis) : null) ?? (jis ? jisLabel(key) : null);
      const base = shown ? {...g, tap: shown} : g;
      return hold ? {...base, hold} : base;
    });
    return {...l, legends};
  })};
}

/**
 * A key with modifiers, short enough for a key: Mac symbols in Apple's order (⌃⌥⇧⌘V); on Windows and Linux the
 * modifier words, Shift as ⇧ (Ctrl+⇧+V). Null without modifiers or for a non-keyboard key.
 */
function withModifiers(value: number, jis: boolean): string | null {
  const v = value >>> 0, mods = v >>> 24, base = v & 0xffffff;
  if (!mods || ((base >>> 16) & 0xff) !== 7) return null;
  const has = (bits: number) => !!(mods & bits);
  const key = (jis && jisLabel(base)) || keyLabel(base);
  if (currentOs() === 'mac') return [has(0x11) && '⌃', has(0x44) && '⌥', has(0x22) && '⇧', has(0x88) && '⌘'].filter(Boolean).join('') + key;
  return [...[has(0x11) && 'Ctrl', has(0x44) && 'Alt', has(0x88) && modName('gui'), has(0x22) && '⇧'].filter(Boolean), key].join('+');
}
