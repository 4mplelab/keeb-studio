import {test} from 'node:test';
import assert from 'node:assert/strict';
import {settingsClient} from '@4mplelab/keebline-zmk/settings';
import {mockSettings} from '../src/lib/mock-settings.ts';
import {collect, parse, preview, restore, type Sources} from '../src/lib/backup.ts';
import {readCombos} from '../src/lib/runtime-behaviors.ts';

function keyboard() {
  const handlers = mockSettings();
  const session = {find: (id: string) => (handlers[id] ? {index: 1} : undefined), custom: async (id: string, _c: unknown, r: Record<string, unknown>) => handlers[id](r), subscribe: () => () => {}};
  const c = (k: string) => settingsClient(session as never, k as never);
  const behaviors = [{id: 1, name: 'Key Press', alias: 'kp', metadata: []}, {id: 8, name: 'Mouse Scroll', alias: 'msc', metadata: []}];
  const layers = [{id: 0, name: 'Base', bindings: [{behaviorId: 1, param1: 0x70004, param2: 0}, {behaviorId: 1, param1: 0x70005, param2: 0}]}];
  const s: Sources = {deviceName: 'LisM', layers, behaviors, combo: c('combo'), macro: c('macro'), tapdance: c('tapdance'), pointer: c('pointer'), encoder: c('encoder'), sensors: [0]};
  return s;
}

test('a backup taken and restored on another keyboard gives the same combos, keymap and pointer', async () => {
  const from = keyboard();
  await from.pointer!.call({setScaleMultiplier: {id: 0, value: 150}});
  const file = JSON.stringify(await collect(from, new Set(['keymap', 'runtime', 'timing', 'modules'])));
  const backup = parse(file);
  assert.equal(backup.combos?.length, 3);
  assert.equal(backup.keymap?.layers[0].bindings[0].behavior, 'kp');

  const to = keyboard();
  to.layers[0].bindings[0] = {behaviorId: 1, param1: 0x70010, param2: 0};
  await to.combo!.call({deleteCombo: {index: 1, persist: false}});
  const {lines} = preview(backup, to);
  assert.match(lines[0], /1 か所/);
  const writes: unknown[] = [], marked: string[] = [];
  await restore(backup, to, {applyMany: async w => { writes.push(...w); return true; }, renameLayer: async () => {}, mark: k => marked.push(k)});
  assert.deepEqual(writes, [{layerId: 0, position: 0, binding: {behaviorId: 1, param1: 0x70004, param2: 0}}]);
  assert.equal((await readCombos(to.combo!, 16)).length, 3);
  assert.ok(marked.includes('combo') && marked.includes('macro'));
  const p = (await to.pointer!.call({getInputProcessor: {id: 0}})).value.processor;
  assert.equal(p.scaleMultiplier, 150);
});

test('files that are not backups are refused', () => {
  assert.throws(() => parse('{"a":1}'), /バックアップのファイルではありません/);
  assert.throws(() => parse('not json'), /JSON/);
});

test('a deleted combo stays on the keyboard as a disabled slot, and is not listed again', async () => {
  const k = keyboard();
  assert.equal((await readCombos(k.combo!, 16)).length, 3);
  await k.combo!.call({deleteCombo: {index: 1, persist: false}});
  const list = await readCombos(k.combo!, 16);
  assert.deepEqual(list.map(c => c.index), [0, 2]);
  // The firmware still has it, disabled (so a keymap default stays off).
  const all = (await k.combo!.call({listCombos: {}})).value.combos;
  assert.equal(all.find((x: {index: number}) => x.index === 1).enabled, false);
});

test('restoring hands the trackball settings to the app (kept until saved) instead of writing them at once', async () => {
  const from = keyboard();
  await from.pointer!.call({setScaleMultiplier: {id: 0, value: 150}});
  const backup = parse(JSON.stringify(await collect(from, new Set(['modules']))));
  const to = keyboard(), handed: unknown[] = [];
  await restore(backup, to, {applyMany: async () => true, renameLayer: async () => {}, mark: () => {}, pointer: async r => { handed.push(...r); }, turn: async () => {}});
  assert.ok(handed.some(r => JSON.stringify(r).includes('150')));
  // Nothing written to the keyboard yet.
  assert.notEqual((await to.pointer!.call({getInputProcessor: {id: 0}})).value.processor.scaleMultiplier, 150);
});

test('the backup reads only the encoders the firmware has (LisM: one sensor, two module slots)', async () => {
  const encoder = {call: async (r: Record<string, any>) => {
    if (r.getSensors) return {value: {sensors: [{index: 0, name: 'encoder'}]}};
    if (r.getAllLayerBindings?.sensorIndex === 0) return {value: {bindings: [{layer: 0, cwBinding: {behaviorId: 1, param1: 0x70004}, ccwBinding: {behaviorId: 1, param1: 0x70005}}]}};
    throw new Error('Failed to process request');
  }} as never;
  const s = {...keyboard(), combo: null, macro: null, tapdance: null, pointer: null, encoder, sensors: [0, 1]};
  const b = await collect(s, new Set(['modules']));
  assert.deepEqual(b.encoders?.map(e => e.sensor), [0]);
});
