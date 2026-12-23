import {test} from 'node:test';
import assert from 'node:assert/strict';
import {settingsClient} from '@4mplelab/keebline-zmk/settings';
import {mockSettings} from '../src/lib/mock-settings.ts';
import {bindingProblem, exportKeyboardHub, fromKeyboardHub, fromKhExact, isKeyboardHub, toKh, toKhExact, type KhKeymap} from '../src/lib/keyboard-hub.ts';
import {into, restore, type Sources} from '../src/lib/backup.ts';
import {writeRotation} from '../src/lib/encoder.ts';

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

test('layers are numbered by place in the file, and by id on the keyboard: both ways', async () => {
  const from = keyboard(), trans = {behaviorId: 5, param1: 0, param2: 0};
  // Ids 0, 3, 1 in this order (a layer was added and moved): the key goes to the second layer, whose id is 3.
  from.layers = [{id: 0, name: 'Base', bindings: [{behaviorId: 4, param1: 3, param2: 0}, {behaviorId: 3, param1: 1, param2: 0x70004}]}, {id: 3, name: 'Fn', bindings: [trans, trans]}, {id: 1, name: 'Num', bindings: [trans, trans]}];
  const doc = await exportKeyboardHub(from, 'x', 'us');
  assert.deepEqual(doc.layers[0].bindings, [{type: 'mo', layer: 1}, {type: 'lt', layer: 2, usage: 4, usagePage: 'keyboard'}]);
  assert.equal('id' in doc.layers[0], false);
  // The AI's tools keep the ids, and say each layer's.
  const exact = await exportKeyboardHub(from, 'x', 'us', true);
  assert.deepEqual([exact.layers.map(l => l.id), (exact.layers[0].bindings[0] as {layer: number}).layer], [[0, 3, 1], 3]);
  // Onto a keyboard whose layers have other ids (0, 2, 5): the second layer there is id 2, the third 5.
  const to = keyboard();
  to.layers = [{id: 0, name: 'Base', bindings: [trans, trans]}, {id: 2, name: 'A', bindings: [trans, trans]}, {id: 5, name: 'B', bindings: [trans, trans]}];
  const writes: {layerId: number; position: number; binding: {param1: number}}[] = [];
  await restore(fromKeyboardHub(doc, to).backup, to, {applyMany: async w => { writes.push(...(w as never[])); return true; }, renameLayer: async () => {}, mark: () => {}});
  assert.deepEqual(writes.filter(w => w.layerId === 0).map(w => [w.position, w.binding.param1]), [[0, 2], [1, 5]]);
});

test('for the AI: every binding is read in a form that is taken back and gives the same numbers', () => {
  const all = [...behaviors, {id: 20, name: 'Caps Word', alias: 'caps_word', metadata: []}, {id: 21, name: 'Mouse Key Press', alias: 'mkp', metadata: []}, {id: 22, name: 'Output Selection', alias: 'out', metadata: []}];
  const by = (alias: string) => all.find(b => b.alias === alias || b.name === alias)!;
  const ids = [0, 3];
  const read = (p: {behavior: string; param1: number; param2: number}) => toKhExact(p, all.find(b => b.alias === p.behavior || b.name === p.behavior), all, new Map([[0, '署名'], [1, '']]), new Map(), ids);
  const cases: [{behavior: string; param1: number; param2: number}, string][] = [
    [{behavior: 'kp', param1: 0x70004, param2: 0}, 'key'], [{behavior: 'kp', param1: 0x02070026, param2: 0}, 'key'], [{behavior: 'kp', param1: 0x0c00e9, param2: 0}, 'key'],
    // A key without its usage page (ZMK takes it as the keyboard page), usage 0, another usage page, and a second number: as the numbers.
    [{behavior: 'kp', param1: 4, param2: 0}, 'raw'], [{behavior: 'kp', param1: 0x70000, param2: 0}, 'raw'], [{behavior: 'kp', param1: 0x010081, param2: 0}, 'raw'], [{behavior: 'kp', param1: 0x70004, param2: 9}, 'raw'],
    [{behavior: 'mt', param1: 0x700e1, param2: 0x70016}, 'mt'], [{behavior: 'mt', param1: 0xe1, param2: 0x70016}, 'raw'], [{behavior: 'mt', param1: 0x700e1, param2: 0x02070016}, 'raw'],
    [{behavior: 'lt', param1: 3, param2: 0x70033}, 'lt'], [{behavior: 'mo', param1: 3, param2: 0}, 'mo'],
    // A layer key with a second number, and one to a layer that is no longer there.
    [{behavior: 'mo', param1: 3, param2: 1}, 'raw'], [{behavior: 'mo', param1: 5, param2: 0}, 'raw'], [{behavior: 'lt', param1: 5, param2: 0x70033}, 'raw'],
    [{behavior: 'msc', param1: 10, param2: 0}, 'mouse_scroll'], [{behavior: 'msc', param1: 0x8000, param2: 0}, 'raw'], [{behavior: 'msc', param1: 0, param2: 0}, 'raw'],
    [{behavior: 'Bluetooth', param1: 3, param2: 4}, 'bluetooth'], [{behavior: 'Bluetooth', param1: 1, param2: 2}, 'raw'], [{behavior: 'Bluetooth', param1: 3, param2: 99}, 'raw'], [{behavior: 'Bluetooth', param1: 9, param2: 0}, 'raw'],
    [{behavior: 'caps_word', param1: 0, param2: 0}, 'caps_word'], [{behavior: 'caps_word', param1: 1, param2: 0}, 'raw'], [{behavior: 'trans', param1: 0, param2: 0}, 'trans'],
    [{behavior: 'mkp', param1: 2, param2: 0}, 'mouse_button'], [{behavior: 'mkp', param1: 3, param2: 0}, 'raw'], [{behavior: 'out', param1: 1, param2: 0}, 'output'], [{behavior: 'out', param1: 7, param2: 0}, 'raw'],
    [{behavior: 'Runtime Macro', param1: 0, param2: 0}, 'macro'],
    // A macro without a name, and a slot with no macro: by the slot.
    [{behavior: 'Runtime Macro', param1: 1, param2: 0}, 'raw'], [{behavior: 'Runtime Macro', param1: 6, param2: 0}, 'raw'],
    [{behavior: 'studio_unlock', param1: 0, param2: 0}, 'raw'],
  ];
  for (const [p, type] of cases) {
    const x = read(p), what = `${JSON.stringify(p)} → ${JSON.stringify(x)}`;
    assert.equal(x.type, type, what);
    assert.equal(bindingProblem(x, ids), null, what);
    const back = fromKhExact(x, all);
    assert.ok(back, what);
    if (x.type === 'macro') { assert.equal(back.macro, '署名'); continue; }
    assert.deepEqual([back.behavior, back.param1 >>> 0, back.param2 >>> 0], [by(p.behavior).alias || by(p.behavior).name, p.param1, p.param2], what);
  }
});

test('in a file, a layer key that has to stay raw names its layer by place too, and comes back to the layer there', async () => {
  const from = keyboard(), trans = {behaviorId: 5, param1: 0, param2: 0}, SHIFT_A = 0x02070004;
  // &lt to the second layer (id 3) with a shifted tap: the format has no place for the modifier.
  from.layers = [{id: 0, name: 'Base', bindings: [{behaviorId: 3, param1: 3, param2: SHIFT_A}]}, {id: 3, name: 'Fn', bindings: [trans]}];
  const doc = await exportKeyboardHub(from, 'x', 'us');
  assert.equal((doc.layers[0].bindings[0] as {zmk: string}).zmk, `&lt 1 ${SHIFT_A}`);
  // For the AI: the id, as the keyboard has it.
  assert.equal(((await exportKeyboardHub(from, 'x', 'us', true)).layers[0].bindings[0] as {zmk: string}).zmk, `&lt 3 ${SHIFT_A}`);
  const to = keyboard();
  to.layers = [{id: 0, name: 'Base', bindings: [trans]}, {id: 7, name: 'A', bindings: [trans]}];
  const writes: {binding: {behaviorId: number; param1: number; param2: number}}[] = [];
  await restore(fromKeyboardHub(doc, to).backup, to, {applyMany: async w => { writes.push(...(w as never[])); return true; }, renameLayer: async () => {}, mark: () => {}});
  assert.deepEqual(writes.map(w => w.binding), [{behaviorId: 3, param1: 7, param2: SHIFT_A}]);
});

test('in a file, an encoder and the trackball\'s layers are on the layer by place, and come back to the layers there', async () => {
  const from = keyboard(), trans = {behaviorId: 5, param1: 0, param2: 0}, A = {type: 'key', usage: 4, usagePage: 'keyboard'};
  // Ids 0, 2, 1 in this order: the second layer's id is 2.
  from.layers = [{id: 0, name: 'Base', bindings: [trans]}, {id: 2, name: 'Fn', bindings: [trans]}, {id: 1, name: 'Num', bindings: [trans]}];
  // The encoder turns A / B on the layer whose id is 2; the trackball works on that layer only, and it is its temp layer.
  await writeRotation(from.encoder!, 0, 2, 'cw', {behaviorId: 1, param1: 0x70004, param2: 0});
  await writeRotation(from.encoder!, 0, 2, 'ccw', {behaviorId: 1, param1: 0x70005, param2: 0});
  for (const r of [{setTempLayerEnabled: {id: 0, enabled: true}}, {setTempLayerLayer: {id: 0, layer: 2}}, {setActiveLayers: {id: 0, layers: 0b010}}]) await from.pointer!.call(r);
  const doc = JSON.parse(JSON.stringify(await exportKeyboardHub(from, 'x', 'us'))) as KhKeymap;
  const turned = (place: number) => ((doc.layers[place].modules ?? []).find(m => m.type === 'rotary_encoder') as {clockwise?: unknown} | undefined)?.clockwise;
  assert.deepEqual(turned(1), A);
  assert.notDeepEqual(turned(2), A);
  const ball = doc.modules!.find(m => m.name === 'central') as {tempLayer?: number; activeLayers?: number[]};
  assert.deepEqual([ball.tempLayer, ball.activeLayers], [1, [1]]);

  // Onto a keyboard whose layers have other ids (0, 5, 3): the second layer there is id 5.
  const to = keyboard(), turns: unknown[] = [], handed: unknown[] = [];
  to.layers = [{id: 0, name: 'Base', bindings: [trans]}, {id: 5, name: 'A', bindings: [trans]}, {id: 3, name: 'B', bindings: [trans]}];
  await restore(fromKeyboardHub(doc, to).backup, to, {applyMany: async () => true, renameLayer: async () => {}, mark: () => {},
    pointer: async r => { handed.push(...r); }, turn: async (sensor, layer, direction, binding) => { turns.push([sensor, layer, direction, binding.param1]); }});
  const has = (list: unknown[], x: unknown) => list.some(y => JSON.stringify(y) === JSON.stringify(x));
  assert.ok(has(turns, [0, 5, 'cw', 0x70004]) && has(turns, [0, 5, 'ccw', 0x70005]), JSON.stringify(turns));
  assert.equal(turns.some(x => (x as number[])[1] !== 5 && [0x70004, 0x70005].includes((x as number[])[3])), false, JSON.stringify(turns));
  // The temp layer is a layer id (5); the layers it works on are by place (the second: bit 1), as they were.
  assert.ok(has(handed, {setTempLayerLayer: {id: 0, layer: 5}}) && has(handed, {setActiveLayers: {id: 0, layers: 0b010}}), JSON.stringify(handed));
  assert.equal(handed.some(r => 'setActiveLayers' in (r as object) && (r as {setActiveLayers: {id: number; layers: number}}).setActiveLayers.id === 0 && (r as {setActiveLayers: {layers: number}}).setActiveLayers.layers !== 0b010), false);
});

test('in a file, what the format cannot say is written as the numbers, and every key comes back as it was', async () => {
  const all = [...behaviors, {id: 20, name: 'Sticky Key', alias: 'sk', metadata: []}, {id: 21, name: 'Key Toggle', alias: 'kt', metadata: []},
    {id: 22, name: 'Mouse Key Press', alias: 'mkp', metadata: []}, {id: 23, name: 'foo', alias: 'foo', metadata: []}, {id: 24, name: 'runtime_tapdance', alias: 'rtd', metadata: []}];
  const trans = {behaviorId: 5, param1: 0, param2: 0}, POWER = 0x010081, SHIFT_S = 0x02070016;
  const cases: [number, number, number, string][] = [
    [1, POWER, 0, 'raw'], [20, POWER, 0, 'raw'], [21, POWER, 0, 'raw'],   // a key, a sticky key and a key toggle on another usage page
    [2, 0x700e1, SHIFT_S, 'raw'],                                         // a mod-tap whose tap has a modifier
    [2, 0x020700e0, 0x70016, 'raw'], [2, 0x0c00e1, 0x70016, 'raw'],       // …whose hold is two modifiers, or not on the keyboard page
    [2, 0x700e1, 0x70016, 'mt'], [1, 0x02070026, 0, 'key'],               // what the format can say stays by meaning
    [23, 0, 5, 'raw'],                                                    // "&foo 0 5": the second number is kept when the first is 0
    [22, 2, 0, 'mouse_button'], [24, 1, 0, 'raw'],                        // numbers that are not layers are not renumbered
    [4, 2, 0, 'mo'], [3, 2, SHIFT_S, 'raw'],                              // layers are (the layer whose id is 2 is the second)
  ];
  const from = {...keyboard(), behaviors: all};
  from.layers = [{id: 0, name: 'Base', bindings: cases.map(([behaviorId, param1, param2]) => ({behaviorId, param1, param2}))},
    {id: 2, name: 'Fn', bindings: cases.map(() => trans)}, {id: 1, name: 'Num', bindings: cases.map(() => trans)}];
  const doc = JSON.parse(JSON.stringify(await exportKeyboardHub(from, 'x', 'us'))) as KhKeymap;
  const written = doc.layers[0].bindings as {type: string; zmk?: string; layer?: number; button?: number}[];
  assert.deepEqual(written.map(b => b.type), cases.map(c => c[3]), JSON.stringify(written));
  assert.deepEqual([written[8].zmk, written[9].button, written[10].zmk, written[11].layer, written[12].zmk], ['&foo 0 5', 2, '&rtd 1', 1, `&lt 1 ${SHIFT_S}`]);
  // Read back onto the same keyboard: no key differs, so nothing is written.
  const writes: unknown[] = [];
  const {backup, notes} = fromKeyboardHub(doc, from);
  await restore(backup, from, {applyMany: async w => { writes.push(...w); return true; }, renameLayer: async () => {}, mark: () => {}});
  assert.deepEqual(writes, []);
  assert.deepEqual(notes.filter(n => !/behavior/.test(n)), []);
});
