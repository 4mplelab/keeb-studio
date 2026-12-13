import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unlockReach} from '../src/lib/unlock.ts';

const behaviors = [
  {id: 1, name: 'Key Press', alias: 'kp', metadata: []},
  {id: 2, name: 'Layer-Tap', alias: 'lt', metadata: []},
  {id: 3, name: 'Momentary Layer', alias: 'mo', metadata: []},
  {id: 4, name: 'Studio Unlock', alias: 'studio_unlock', metadata: []},
  {id: 5, name: 'runtime_tapdance', alias: 'rtd', metadata: []},
] as never[];
const kp = {behaviorId: 1, param1: 0x70004, param2: 0}, unlock = {behaviorId: 4, param1: 0, param2: 0};
const lt = (layer: number) => ({behaviorId: 2, param1: layer, param2: 0x7004c});
const mo = (layer: number) => ({behaviorId: 3, param1: layer, param2: 0});
const rtd = (index: number) => ({behaviorId: 5, param1: index, param2: 0});
const keymap = (...layers: object[][]) => layers.map((bindings, i) => ({id: i, name: `L${i}`, bindings})) as never[];
const state = (...a: Parameters<typeof unlockReach>) => unlockReach(...a)?.state;

test('reachable when a base-layer key turns on the unlock layer', () => {
  assert.deepEqual(unlockReach(keymap([kp, lt(1)], [kp, unlock]), behaviors), {state: 'reachable', layer: 'L1'});
});

test('reachable through another layer (base → 1 → 2)', () => {
  assert.equal(state(keymap([kp, mo(1)], [kp, mo(2)], [kp, unlock]), behaviors), 'reachable');
});

test('unreachable once the only key to the unlock layer is changed', () => {
  assert.deepEqual(unlockReach(keymap([kp, kp], [kp, unlock]), behaviors), {state: 'unreachable', layer: 'L1'});
});

test('unreachable when the unlock layer is only turned on from itself', () => {
  assert.equal(state(keymap([kp, kp], [mo(1), unlock]), behaviors), 'unreachable');
});

test('missing when no key runs the unlock', () => {
  assert.equal(state(keymap([kp, lt(1)], [kp, kp]), behaviors), 'missing');
});

test('null when the firmware has no Studio Unlock', () => {
  assert.equal(unlockReach(keymap([kp]), behaviors.slice(0, 3)), null);
});

test('a combo on the base layer that turns on the unlock layer reaches it', () => {
  assert.equal(state(keymap([kp, kp], [kp, unlock]), behaviors, {combos: [{binding: mo(1), layerMask: 0b1}]}), 'reachable');
});

test('a combo only on another layer does not count on the base layer', () => {
  assert.equal(state(keymap([kp, kp], [kp, unlock]), behaviors, {combos: [{binding: mo(1), layerMask: 0b10}]}), 'unreachable');
});

test('a combo that runs the unlock itself counts', () => {
  assert.equal(state(keymap([kp, kp]), behaviors, {combos: [{binding: unlock, layerMask: 0}]}), 'reachable');
});

test('a tap dance on a key is followed (double tap turns on the unlock layer)', () => {
  assert.equal(state(keymap([kp, rtd(0)], [kp, unlock]), behaviors, {tapDances: [{index: 0, taps: [kp, mo(1), null]}]}), 'reachable');
});
