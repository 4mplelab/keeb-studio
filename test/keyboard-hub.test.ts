import {test} from 'node:test';
import assert from 'node:assert/strict';
import {settingsClient} from '@4mplelab/keebline-zmk/settings';
import {mockSettings} from '../src/lib/mock-settings.ts';
import {exportKeyboardHub, fromKeyboardHub, isKeyboardHub, toKh, type KhKeymap} from '../src/lib/keyboard-hub.ts';
import {into, restore, type Sources} from '../src/lib/backup.ts';

const behaviors = [
  {id: 1, name: 'Key Press', alias: 'kp', metadata: []}, {id: 2, name: 'Mod-Tap', alias: 'mt', metadata: []}, {id: 3, name: 'Layer-Tap', alias: 'lt', metadata: []},
  {id: 4, name: 'Momentary Layer', alias: 'mo', metadata: []}, {id: 5, name: 'Transparent', alias: 'trans', metadata: []},
  {id: 6, name: 'Mouse Scroll', alias: 'msc', metadata: []}, {id: 7, name: 'Bluetooth', alias: '', metadata: []},
  {id: 8, name: 'Runtime Macro', alias: '', metadata: [{param1: [{name: 'Slot', range: {min: 0, max: 7}}], param2: []}]},
  {id: 9, name: 'Studio Unlock', alias: 'studio_unlock', metadata: []},
];

function keyboard(): Sources {
  const handlers = mockSettings();
  const session = {find: (id: string) => (handlers[id] ? {index: 1} : undefined), custom: async (id: string, _c: unknown, r: Record<string, unknown>) => handlers[id](r), subscribe: () => () => {}};
  const c = (k: string) => settingsClient(session as never, k as never);
  const layers = [{id: 0, name: 'Base', bindings: Array.from({length: 6}, () => ({behaviorId: 5, param1: 0, param2: 0}))}];
  return {deviceName: 'LisM', layers, behaviors, combo: c('combo'), macro: c('macro'), tapdance: c('tapdance'), pointer: c('pointer'), encoder: c('encoder'), sensors: [0]};
}

test('KeyboardHub bindings (as DYA Studio writes them) map to this firmware by meaning', () => {
  const doc: KhKeymap = {$schema: 'https://abyss.keyboard-hub.com/schemas/keymap/v1.json', keyboard: 'lism', name: 'x', layers: [{name: 'Base', bindings: [
    {type: 'key', usage: 0x26, mods: ['LSHIFT']}, // (
    {type: 'mt', mod: 'LCTRL', usage: 4}, {type: 'lt', layer: 2, usage: 0x2c},
    {type: 'mouse_scroll', direction: 'up', speed: 10}, {type: 'bluetooth', action: 'select', profile: 1},
    {type: 'raw', zmk: '&studio_unlock'},
  ]}], combos: [{positions: [0, 1], binding: {type: 'macro', macro: '署名'}}]};
  assert.ok(isKeyboardHub(doc));
  const s = keyboard(), {backup, notes} = fromKeyboardHub(doc, s);
  const b = backup.keymap!.layers[0].bindings.map(into(behaviors));
  assert.deepEqual(b[0], {behaviorId: 1, param1: 0x02070026, param2: 0});
  assert.deepEqual(b[1], {behaviorId: 2, param1: 0x700e0, param2: 0x70004});
  assert.deepEqual(b[2], {behaviorId: 3, param1: 2, param2: 0x7002c});
  assert.deepEqual(b[3], {behaviorId: 6, param1: 10, param2: 0});
  assert.deepEqual(b[4], {behaviorId: 7, param1: 3, param2: 1});
  assert.deepEqual(b[5], {behaviorId: 9, param1: 0, param2: 0});
  assert.equal(backup.combos![0].binding.macro, '署名');
  assert.deepEqual(notes, []);
});

test('this firmware\'s bindings written as KeyboardHub come back unchanged', () => {
  const by = (alias: string) => behaviors.find(b => b.alias === alias || b.name === alias)!;
  const cases = [
    {behavior: 'kp', param1: 0x02070026, param2: 0}, {behavior: 'mt', param1: 0x700e1, param2: 0x70016}, {behavior: 'lt', param1: 3, param2: 0x70033},
    {behavior: 'mo', param1: 1, param2: 0}, {behavior: 'msc', param1: (0xfff6) >>> 0, param2: 0}, {behavior: 'Bluetooth', param1: 3, param2: 4},
  ];
  for (const p of cases) {
    const kh = toKh(p, by(p.behavior), new Map(), new Map());
    const back = fromKeyboardHub({$schema: '', keyboard: 'lism', name: '', layers: [{name: '', bindings: [kh]}]}, keyboard()).backup.keymap!.layers[0].bindings[0];
    assert.deepEqual({...back, param1: back.param1 >>> 0}, p, JSON.stringify(kh));
  }
});

test('exported from one keyboard and restored on another: keymap, combos and macros', async () => {
  const from = keyboard();
  from.layers[0].bindings[0] = {behaviorId: 1, param1: 0x70004, param2: 0};
  const doc = JSON.parse(JSON.stringify(await exportKeyboardHub(from, 'mine', 'us'))) as KhKeymap;
  assert.equal(doc.layers[0].bindings[0].type, 'key');
  assert.ok((doc.macros ?? []).length > 0);

  const to = keyboard(), writes: {position: number; binding: unknown}[] = [];
  const {backup} = fromKeyboardHub(doc, to);
  await restore(backup, to, {applyMany: async w => { writes.push(...w); return true; }, renameLayer: async () => {}, mark: () => {}});
  assert.deepEqual(writes.find(w => w.position === 0)?.binding, {behaviorId: 1, param1: 0x70004, param2: 0});
});
