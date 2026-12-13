import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readTapDances} from '../src/lib/runtime-behaviors.ts';

// A keyboard with two tap dances; the firmware cannot read the second (its behaviors are not in this firmware).
function keyboard(error: Error) {
  const call = async (r: Record<string, any>) => {
    if (r.getGlobal) return {value: {intervalMs: 200, maxEntries: 16, usedEntries: 2, maxNameLength: 24}};
    if (r.list) return {value: {entries: [{index: 0, name: 'Q / Esc'}, {index: 1, name: 'old'}], hasMore: false}};
    if (r.get?.index === 1) throw error;
    return {value: {name: 'Q / Esc', config: {singleBinding: {behaviorId: 1, param1: 0x70014, param2: 0}}}};
  };
  return {call} as never;
}

test('a tap dance the keyboard cannot read is listed as broken, and the others still load', async () => {
  const {list} = await readTapDances(keyboard(new Error('Invalid configuration or settings write failed')));
  assert.equal(list.length, 2);
  assert.equal(list[0].broken, undefined);
  assert.equal(list[0].taps[0]?.param1, 0x70014);
  assert.deepEqual({name: list[1].name, broken: list[1].broken, taps: list[1].taps}, {name: 'old', broken: 'Invalid configuration or settings write failed', taps: [null, null, null]});
});

test('a locked keyboard still stops the read', async () => {
  await assert.rejects(readTapDances(keyboard(Object.assign(new Error('locked'), {unlockRequired: true}))), /locked/);
});
