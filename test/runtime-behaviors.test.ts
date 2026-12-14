import {test} from 'node:test';
import assert from 'node:assert/strict';
import {comboProblems, heldAtEnd, macroBytes, packText, unpackText, type Combo} from '../src/lib/runtime-behaviors.ts';

const combo = (index: number, keys: number[], layerMask = 0): Combo => ({index, name: '', keys, binding: {behaviorId: 1, param1: 4, param2: 0}, layerMask, enabled: true, timeoutMs: 0, requirePriorIdleMs: 0, slowRelease: 0, source: 3});

test('text packs to HID usages with bit 7 for shift, and back', () => {
  const {keys, rejected} = packText('Hi!');
  assert.deepEqual(keys, [0x80 | 0x0b, 0x0c, 0x80 | 0x1e]);
  assert.deepEqual(rejected, []);
  assert.equal(unpackText(keys), 'Hi!');
  assert.deepEqual(packText('あ').rejected, ['あ']);
});

test('macro size follows the binary format (version + opcode + varints)', () => {
  assert.equal(macroBytes([]), 1);
  assert.equal(macroBytes([{kind: 'text', keys: [1, 2, 3]}]), 1 + 1 + 1 + 3);
  assert.equal(macroBytes([{kind: 'delay', ms: 300}]), 1 + 1 + 2);
  assert.equal(macroBytes([{kind: 'tap', binding: {behaviorId: 5, param1: 0x70004, param2: 0}}]), 1 + 1 + 1 + 3 + 1);
});

test('combo problems: too few keys, duplicates on a shared layer', () => {
  assert.match(comboProblems(combo(0, [1]), [])[0], /2 つ以上/);
  const a = combo(0, [1, 2]), b = combo(1, [2, 1]);
  assert.equal(comboProblems(b, [a, b]).length, 1);
  assert.equal(comboProblems(combo(1, [2, 1], 0b10), [combo(0, [1, 2], 0b01)]).length, 0);
});

import {jisLabel} from '../src/lib/jis.ts';
test('JIS labels: shifted digits and the symbol keys that move', () => {
  assert.equal(jisLabel(0x7002f), '@');
  assert.equal(jisLabel((0x02 << 24 | 0x7001f) >>> 0), '"');
  assert.equal(jisLabel(0x70004), null);
  assert.equal(jisLabel((0x01 << 24 | 0x7002f) >>> 0), null);
});

test('heldAtEnd: a 押したまま without a later 離す of the same key stays pressed', () => {
  const ctrl = {behaviorId: 1, param1: 0xe0, param2: 0}, c = {behaviorId: 1, param1: 6, param2: 0};
  assert.deepEqual(heldAtEnd([{kind: 'down', binding: ctrl}, {kind: 'tap', binding: c}, {kind: 'up', binding: ctrl}]), []);
  assert.deepEqual(heldAtEnd([{kind: 'down', binding: ctrl}, {kind: 'tap', binding: c}]), [ctrl]);
  assert.deepEqual(heldAtEnd([{kind: 'down', binding: c}, {kind: 'up', binding: ctrl}]), [c]);
  assert.deepEqual(heldAtEnd([{kind: 'up', binding: ctrl}, {kind: 'down', binding: ctrl}]), [ctrl]);
  assert.deepEqual(heldAtEnd([{kind: 'delay', ms: 30}, {kind: 'text', keys: [4]}]), []);
});
