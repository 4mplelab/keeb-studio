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
