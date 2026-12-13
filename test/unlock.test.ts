import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unlockReachable} from '../src/lib/unlock.ts';

const behaviors = [
  {id: 1, name: 'Key Press', alias: 'kp', metadata: []},
  {id: 2, name: 'Layer-Tap', alias: 'lt', metadata: []},
  {id: 3, name: 'Momentary Layer', alias: 'mo', metadata: []},
  {id: 4, name: 'Studio Unlock', alias: 'studio_unlock', metadata: []},
] as never[];
const kp = {behaviorId: 1, param1: 0x70004, param2: 0}, unlock = {behaviorId: 4, param1: 0, param2: 0};
const lt = (layer: number) => ({behaviorId: 2, param1: layer, param2: 0x7004c});
const mo = (layer: number) => ({behaviorId: 3, param1: layer, param2: 0});
const keymap = (...layers: object[][]) => layers.map((bindings, i) => ({id: i, name: `L${i}`, bindings})) as never[];

test('reachable when a base-layer key turns on the unlock layer', () => {
  assert.equal(unlockReachable(keymap([kp, lt(1)], [kp, unlock]), behaviors), true);
});

test('reachable through another layer (base → 1 → 2)', () => {
  assert.equal(unlockReachable(keymap([kp, mo(1)], [kp, mo(2)], [kp, unlock]), behaviors), true);
});

test('not reachable once the only key to the unlock layer is changed', () => {
  assert.equal(unlockReachable(keymap([kp, kp], [kp, unlock]), behaviors), false);
});

test('not reachable when the unlock layer is only turned on from itself', () => {
  assert.equal(unlockReachable(keymap([kp, kp], [mo(1), unlock]), behaviors), false);
});

test('null when the keymap has no unlock key', () => {
  assert.equal(unlockReachable(keymap([kp, lt(1)], [kp, kp]), behaviors), null);
});
