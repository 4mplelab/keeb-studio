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
