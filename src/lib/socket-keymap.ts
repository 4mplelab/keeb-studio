import type {ZmkBehavior, ZmkBinding} from '@4mplelab/keebline-zmk';
import type {Slot} from './definitions';
import type {RawLayer} from './use-editor';

export interface KeyWrite {layerId: number; position: number; binding: ZmkBinding}

/**
 * Keymap changes for a module change in one socket (本人の方針, 2026-12-04):
 * keys the new module does not use become &none; keys that come into use again get the
 * firmware default back. Keys both modules use keep what the user gave them.
 */
export function socketKeyWrites(slot: Slot, from: string | null, to: string, layers: RawLayer[], behaviors: ZmkBehavior[]): KeyWrite[] {
  const used = (type: string | null) => new Set(Object.keys(type ? slot.uses[type] ?? {} : {}).map(Number));
  const before = used(from), after = used(to), none = behaviors.find(b => b.alias === 'none');
  const writes: KeyWrite[] = [];
  for (const layer of layers) {
    for (const position of slot.positions) {
      const current = layer.bindings[position];
      if (!current) continue;
      if (!after.has(position) && none && current.behaviorId !== none.id) writes.push({layerId: layer.id, position, binding: {behaviorId: none.id, param1: 0, param2: 0}});
      if (after.has(position) && !before.has(position)) {
        const d = slot.defaults?.[String(layer.id)]?.[String(position)], b = d && behaviors.find(x => x.alias === d.alias);
        if (b && (current.behaviorId !== b.id || current.param1 !== d.param1 || current.param2 !== d.param2)) writes.push({layerId: layer.id, position, binding: {behaviorId: b.id, param1: d.param1, param2: d.param2}});
      }
    }
  }
  return writes;
}
