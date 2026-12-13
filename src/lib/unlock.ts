import type {ZmkBehavior, ZmkBinding} from '@4mplelab/keebline-zmk';
import {runtimeEntryKind} from './runtime-behaviors.ts';
import type {RawLayer} from './use-editor';

/**
 * Which keys unlock Studio, read from the keymap: the key bound to Studio Unlock (`press`), and on
 * the base layer the keys that turn on its layer (`hold`). Empty when the keymap has no such key.
 */
export function unlockKeys(layers: RawLayer[], behaviors: ZmkBehavior[]): {hold: number[]; press: number | null} {
  const isUnlock = (id: number) => { const b = behaviors.find(x => x.id === id); return !!b && (b.alias === 'studio_unlock' || /studio.?unlock/i.test(b.name)); };
  const layerKeys = new Set(['mo', 'lt', 'tog', 'sl', 'to']);
  for (const [index, layer] of layers.entries()) {
    const press = layer.bindings.findIndex(b => isUnlock(b.behaviorId));
    if (press < 0) continue;
    if (index === 0) return {hold: [], press};
    const hold = (layers[0]?.bindings ?? []).flatMap((b, p) => layerKeys.has(behaviors.find(x => x.id === b.behaviorId)?.alias ?? '') && b.param1 === layer.id ? [p] : []);
    return {hold, press};
  }
  return {hold: [], press: null};
}

/** Runtime combos and tap dances, as far as they matter for reaching Studio Unlock. */
export type UnlockExtras = {
  combos?: {binding: ZmkBinding; layerMask: number}[];
  tapDances?: {index: number; taps: (ZmkBinding | null)[]}[];
};

/**
 * Whether Studio Unlock can be pressed starting from the base layer, following the layer keys (mo, lt, tog, sl,
 * to) through other layers (base → 1 → Device), and what the combos on a layer and the tap dances on its keys
 * (&rtd) run. Macros are not followed. null when the firmware has no Studio Unlock at all.
 *   reachable — it can be pressed; missing — no key, combo or tap dance runs it; unreachable — one does, but no
 *   layer key leads there. `layer`: the keymap layer that has it, if any.
 */
export function unlockReach(layers: RawLayer[], behaviors: ZmkBehavior[], extras: UnlockExtras = {}): {state: 'reachable' | 'missing' | 'unreachable'; layer?: string} | null {
  const unlock = new Set(behaviors.filter(b => b.alias === 'studio_unlock' || /studio.?unlock/i.test(b.name)).map(b => b.id));
  if (!unlock.size) return null;
  const alias = (id: number) => behaviors.find(x => x.id === id)?.alias ?? '';
  const rtd = new Set(behaviors.filter(b => runtimeEntryKind(b) === 'rtd').map(b => b.id));
  const layerKeys = new Set(['mo', 'lt', 'tog', 'sl', 'to']);
  // What a key or combo runs: itself, or the taps of its tap dance.
  const runs = (b: ZmkBinding): ZmkBinding[] => rtd.has(b.behaviorId)
    ? (extras.tapDances?.find(x => x.index === b.param1)?.taps ?? []).filter((x): x is ZmkBinding => !!x) : [b];
  const on = (layer: RawLayer) => [...layer.bindings, ...(extras.combos ?? []).filter(c => !c.layerMask || ((c.layerMask >>> layer.id) & 1)).map(c => c.binding)].flatMap(runs);
  const has = layers.find(l => on(l).some(b => unlock.has(b.behaviorId)));
  if (!has) return {state: 'missing'};
  const layer = has.name;
  const seen = new Set<number>(), queue = layers.slice(0, 1);
  for (let l = queue.shift(); l; l = queue.shift()) {
    if (seen.has(l.id)) continue;
    seen.add(l.id);
    const bindings = on(l);
    if (bindings.some(b => unlock.has(b.behaviorId))) return {state: 'reachable', layer};
    for (const b of bindings) {
      const next = layerKeys.has(alias(b.behaviorId)) ? layers.find(x => x.id === b.param1) : undefined;
      if (next && !seen.has(next.id)) queue.push(next);
    }
  }
  return {state: 'unreachable', layer};
}
