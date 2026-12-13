import type {ZmkBehavior} from '@4mplelab/keebline-zmk';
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

/**
 * Whether Studio Unlock can be pressed starting from the base layer: the unlock key is on a layer that the
 * layer keys (mo, lt, tog, sl, to) reach, also through other layers (base → 1 → Device). Combos, tap dances
 * and macros that change layers are not followed. null when the keymap has no unlock key at all.
 */
export function unlockReachable(layers: RawLayer[], behaviors: ZmkBehavior[]): boolean | null {
  const alias = (id: number) => behaviors.find(x => x.id === id)?.alias ?? '';
  const isUnlock = (id: number) => { const b = behaviors.find(x => x.id === id); return !!b && (b.alias === 'studio_unlock' || /studio.?unlock/i.test(b.name)); };
  if (!layers.some(l => l.bindings.some(b => isUnlock(b.behaviorId)))) return null;
  const layerKeys = new Set(['mo', 'lt', 'tog', 'sl', 'to']);
  const seen = new Set<number>(), queue = layers.slice(0, 1);
  for (let layer = queue.shift(); layer; layer = queue.shift()) {
    if (seen.has(layer.id)) continue;
    seen.add(layer.id);
    if (layer.bindings.some(b => isUnlock(b.behaviorId))) return true;
    for (const b of layer.bindings) {
      const next = layerKeys.has(alias(b.behaviorId)) ? layers.find(l => l.id === b.param1) : undefined;
      if (next && !seen.has(next.id)) queue.push(next);
    }
  }
  return false;
}
