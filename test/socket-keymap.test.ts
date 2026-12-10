import {test} from 'node:test';
import assert from 'node:assert/strict';
import {socketKeyWrites} from '../src/lib/socket-keymap.ts';

const behaviors = [{id: 1, name: 'Key Press', alias: 'kp', metadata: []}, {id: 2, name: 'None', alias: 'none', metadata: []}, {id: 3, name: 'Mouse Scroll', alias: 'msc', metadata: []}];
const slot = {
  id: 'left-socket', half: 'left' as const, label: '左のモジュール', position: 33, positions: [33, 42, 43, 44], orientation: 0, zeroshift: {slot: 0},
  uses: {none: {}, switch: {'33': '押す'}, stick4: {'33': '上', '44': '右', '43': '下', '42': '左'}, trackball: {}},
  defaults: {'0': {'33': {alias: 'msc', param1: 200, param2: 0}, '42': {alias: 'msc', param1: 1, param2: 0}, '43': {alias: 'msc', param1: 2, param2: 0}, '44': {alias: 'msc', param1: 3, param2: 0}}},
};
const kp = (code: number) => ({behaviorId: 1, param1: 0x70000 | code, param2: 0});
const layer = (bindings: Record<number, ReturnType<typeof kp>>) => ({id: 0, name: 'Base', bindings: Array.from({length: 48}, (_, i) => bindings[i] ?? kp(4))});

test('keys the new module does not use become &none; the shared key keeps the user binding', () => {
  const writes = socketKeyWrites(slot, 'stick4', 'switch', [layer({33: kp(9)})], behaviors);
  assert.deepEqual(writes.map(w => w.position).sort(), [42, 43, 44]);
  assert.ok(writes.every(w => w.binding.behaviorId === 2));
});

test('keys that come into use again get the firmware default', () => {
  const writes = socketKeyWrites(slot, 'switch', 'stick4', [layer({42: {behaviorId: 2, param1: 0, param2: 0}, 43: {behaviorId: 2, param1: 0, param2: 0}, 44: {behaviorId: 2, param1: 0, param2: 0}})], behaviors);
  assert.deepEqual(writes.map(w => [w.position, w.binding.behaviorId, w.binding.param1]), [[42, 3, 1], [43, 3, 2], [44, 3, 3]]);
});

test('a trackball frees every socket key; layers without defaults are left as they are', () => {
  const writes = socketKeyWrites(slot, 'stick4', 'trackball', [layer({}), {...layer({}), id: 9}], behaviors);
  assert.equal(writes.length, 8);
  const none = {behaviorId: 2, param1: 0, param2: 0};
  assert.deepEqual(socketKeyWrites(slot, 'trackball', 'switch', [{...layer({33: none, 42: none, 43: none, 44: none}), id: 9}], behaviors), []);
});
