import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JIS_MAP, SWAP_MAP, has, savedNow, swapLabel, swapPairs, withMap, layoutKeyOf, isLayoutShiftInternal, type LayoutShiftState} from '../src/lib/layout-shift.ts';

const state: LayoutShiftState = {maps: [JIS_MAP, SWAP_MAP], active: 2, current: 1,
  endpoints: [{index: 1, isUsb: true, bleProfileIndex: 0, mask: 0}, {index: 2, isUsb: false, bleProfileIndex: 0, mask: 1}]};

test('masks follow the order of the firmware maps', () => {
  assert.equal(has(state, 1, JIS_MAP), true);
  assert.equal(has(state, 1, SWAP_MAP), false);
  assert.equal(withMap(state, 1, SWAP_MAP, true), 3);
  assert.equal(withMap(state, 3, JIS_MAP, false), 2);
  assert.equal(has({...state, maps: [SWAP_MAP]}, 1, JIS_MAP), false); // a firmware without the JIS map
  assert.equal(savedNow(state), 1);
});

test('the Ctrl swap names the keys as on the host', () => {
  assert.equal(swapLabel(3), 'Cmd と Ctrl を入れ替え');   // macOS
  assert.equal(swapLabel(2), 'Ctrl と Win を入れ替え');   // Windows
  assert.equal(swapLabel(4), 'Ctrl と Super を入れ替え'); // Linux
  assert.equal(swapLabel(undefined), 'Ctrl の入れ替え');
  assert.deepEqual(swapPairs(2), [['Ctrl', 'Win'], ['Win', 'Ctrl']]);
});

const bh = (id: number, name: string) => ({id, name, alias: '', metadata: []});

test('the firmware layout shift keys are recognised by their display names', () => {
  assert.equal(layoutKeyOf(bh(2, 'US/JIS'))?.key, 'US/JIS');
  assert.equal(layoutKeyOf(bh(3, 'Swap On'))?.group, 'swap');
  assert.equal(layoutKeyOf(bh(1, 'Key Press')), undefined);
  assert.equal(isLayoutShiftInternal(bh(4, 'Key Press with Layout Shift')), true); // &kpls: left out of そのほかの動作
  assert.equal(isLayoutShiftInternal(bh(5, 'Toggle Layout Shift On')), true);
  assert.equal(isLayoutShiftInternal(bh(1, 'Key Press')), false);
});

test('typing assigns the character typed, as the US key that types it (for a firmware that converts to JIS)', async () => {
  const {usKeyOfChar} = await import('../src/lib/us-chars.ts');
  assert.deepEqual(usKeyOfChar('@'), ['N2', true]);    // on a JIS keyboard the key is US [: the character wins
  assert.deepEqual(usKeyOfChar('['), ['LBKT', false]);
  assert.deepEqual(usKeyOfChar('"'), ['SQT', true]);
  assert.deepEqual(usKeyOfChar('a'), ['A', false]);
  assert.deepEqual(usKeyOfChar('A'), ['A', true]);
  assert.equal(usKeyOfChar('Enter'), null);
});
