import {test} from 'node:test';
import assert from 'node:assert/strict';
import {settingsClient} from '@4mplelab/keebline-zmk/settings';
import {mockSettings} from '../src/lib/mock-settings.ts';
import {collect, parse, preview, restore, type Sources} from '../src/lib/backup.ts';
import {readCombos, readMacros, readTapDances, renameMacro} from '../src/lib/runtime-behaviors.ts';
import {pointerSetters} from '../src/lib/pointer.ts';
import {memoryStore} from '../src/lib/custom-store.ts';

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
  // The combos differ (one was deleted); the macros are the same, so they are not written again nor counted as a change.
  assert.ok(marked.includes('combo') && !marked.includes('macro'));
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

function full() {
  const handlers = mockSettings();
  const session = {find: (id: string) => (handlers[id] ? {index: 1} : undefined), custom: async (id: string, _c: unknown, r: Record<string, unknown>) => handlers[id](r), subscribe: () => () => {}};
  const c = (k: string) => settingsClient(session as never, k as never);
  const s = keyboard();
  return {...s, holdTap: c('holdTap'), statusLed: c('statusLed'), ble: c('ble'), defaultLayer: c('defaultLayer'), osDetection: c('osDetection'), layoutShift: c('layoutShift'), activity: c('activity'),
    sockets: [{slot: 'left-socket', savedType: 'trackball'}]} as Sources;
}

test('every part goes into the file and comes back: hold-taps and the LED at once (saved by the bar), connections and power staged', async () => {
  const from = full();
  const ht = (await from.holdTap!.call({list: {}})).value.holdTaps[0];
  await from.holdTap!.call({set: {name: ht.name, params: {...ht.current, tappingTermMs: 321}, persist: true}});
  const led = (await from.statusLed!.call({get: {}})).value.current;
  await from.statusLed!.call({set: {config: {...led, brightness: 42}, persist: true}});
  const b = parse(JSON.stringify(await collect(from, new Set(['keymap', 'timing', 'modules', 'connection', 'device']))));
  assert.equal(b.holdTaps?.find(h => h.name === ht.name)?.params.tappingTermMs, 321);
  assert.equal(b.device?.led?.brightness, 42);
  assert.deepEqual(b.sockets, [{slot: 'left-socket', type: 'trackball'}]);
  assert.ok(b.connection?.endpoints.length);

  const to = {...full(), sockets: [{slot: 'left-socket', savedType: 'switch'}]};
  // Something different on the other keyboard, so there is a connection setting to stage.
  const usb = b.connection!.endpoints.find(e => e.usb)!; usb.layer = 1;
  const staged: string[] = [], marked: string[] = [], picked: string[] = [], drafts: unknown[] = [];
  await restore(b, to, {applyMany: async () => true, renameLayer: async () => {}, mark: k => marked.push(k),
    stage: (_k, key, before, after) => { if (JSON.stringify(before) !== JSON.stringify(after)) staged.push(key); }, setDraft: (_k, r) => drafts.push(r), pickModule: (slot, type) => picked.push(`${slot}=${type}`)});
  assert.equal((await to.holdTap!.call({list: {}})).value.holdTaps.find((h: {name: string}) => h.name === ht.name).current.tappingTermMs, 321);
  assert.ok(marked.includes('holdTap') && marked.includes('statusLed'));
  assert.equal((drafts[0] as {set: {config: {brightness: number}}}).set.config.brightness, 42);
  assert.deepEqual(picked, ['left-socket=trackball']);
  assert.ok(staged.some(k => k.startsWith('layer:')), staged.join());
});

test('a file\'s layer colours are fitted to the keyboard\'s layer places: fewer keep the rest, more are left out', async () => {
  const colours = async (file: number[], was: number[]) => {
    const to = full();
    const now = (await to.statusLed!.call({get: {}})).value.current;
    await to.statusLed!.call({set: {config: {...now, layerColors: was}, persist: true}});
    const b = parse(JSON.stringify({...await collect(to, new Set(['device'])), device: {led: {...now, layerColors: file}}}));
    const drafts: {set: {config: {layerColors: number[]}}}[] = [];
    await restore(b, to, {applyMany: async () => true, renameLayer: async () => {}, mark: () => {}, setDraft: (_k, r) => drafts.push(r as never)});
    // What the keyboard shows now, and what the save bar would send, are the same list.
    const shown = (await to.statusLed!.call({get: {}})).value.current.layerColors;
    assert.deepEqual(drafts.at(-1)?.set.config.layerColors ?? shown, shown);
    return shown;
  };
  const was = [1, 2, 3, 4, 5, 6, 7, 8];
  assert.deepEqual(await colours([0xff0000, 0x00ff00], was), [0xff0000, 0x00ff00, 3, 4, 5, 6, 7, 8]);
  // (17 or more in one message is what the keyboard cannot read at all.)
  assert.deepEqual(await colours(Array.from({length: 20}, (_, i) => 0x100 + i), was), [0x100, 0x101, 0x102, 0x103, 0x104, 0x105, 0x106, 0x107]);
  assert.deepEqual(await colours(was, was), was);
});

test('layers the keyboard lacks are added, and keys that switch layers point at the added layer', async () => {
  const kb = keyboard();
  kb.behaviors.push({id: 9, name: 'Momentary Layer', alias: 'mo', metadata: []});
  const file = parse(JSON.stringify({format: '4mple-keeb-studio-backup', version: 1, createdAt: '', keyboard: {deviceName: 'LisM'}, keymap: {layers: [
    {id: 0, name: 'Base', bindings: [{behavior: 'mo', param1: 5, param2: 0}, {behavior: 'kp', param1: 0x70005, param2: 0}]},
    {id: 5, name: 'Fn', bindings: [{behavior: 'kp', param1: 0x7003a, param2: 0}, {behavior: 'kp', param1: 0x7003b, param2: 0}]},
  ]}}));
  assert.match(preview(file, kb).lines[0], /レイヤーを 1 個足します/);
  const writes: {layerId: number; position: number; binding: {behaviorId: number; param1: number}}[] = [], names: string[] = [];
  await restore(file, kb, {applyMany: async w => { writes.push(...w as never); return true; }, renameLayer: async (id, n) => { names.push(`${id}:${n}`); }, mark: () => {},
    addLayer: async () => ({id: 7, name: '', bindings: [{behaviorId: 0, param1: 0, param2: 0}, {behaviorId: 0, param1: 0, param2: 0}]})});
  assert.deepEqual(writes.find(w => w.layerId === 0 && w.position === 0)?.binding, {behaviorId: 9, param1: 7, param2: 0});
  assert.equal(writes.filter(w => w.layerId === 7).length, 2);
  assert.ok(names.includes('7:Fn'));
  // A layer the file has no name for keeps this keyboard's (the keyboard does not take a name away).
  names.length = 0;
  const unnamed = structuredClone(file); unnamed.keymap!.layers[0].name = ''; unnamed.keymap!.layers[1].name = 'Fn2';
  await restore(unnamed, kb, {applyMany: async () => true, renameLayer: async (id, n) => { names.push(`${id}:${n}`); }, mark: () => {},
    addLayer: async () => ({id: 7, name: '', bindings: [{behaviorId: 0, param1: 0, param2: 0}, {behaviorId: 0, param1: 0, param2: 0}]})});
  assert.deepEqual(names, ['7:Fn2']);
});

test('layers are put in the file\'s order, and a connection\'s layer follows its layer there', async () => {
  const kp = (code: number) => ({behaviorId: 1, param1: code, param2: 0});
  const file = parse(JSON.stringify({format: '4mple-keeb-studio-backup', version: 1, createdAt: '', keyboard: {deviceName: 'LisM'},
    keymap: {layers: [
      {id: 0, name: 'Base', bindings: [{behavior: 'kp', param1: 0x70004, param2: 0}]},
      {id: 2, name: 'X', bindings: [{behavior: 'kp', param1: 0x70006, param2: 0}]},
      {id: 1, name: 'Fn', bindings: [{behavior: 'kp', param1: 0x70005, param2: 0}]},
    ]},
    // The second layer of the file (X) on USB.
    connection: {endpoints: [{usb: true, profile: 0, layer: 1}]}}));
  const run = async (move: boolean) => {
    const kb = full();
    kb.layers = [{id: 0, name: 'Base', bindings: [kp(0x70004)]}, {id: 1, name: 'Fn', bindings: [kp(0x70005)]}, {id: 2, name: 'X', bindings: [kp(0x70006)]}];
    const moves: string[] = [], staged: Record<string, unknown> = {};
    await restore(file, kb, {applyMany: async () => true, renameLayer: async () => {}, mark: () => {},
      moveLayer: move ? async (from, to) => { moves.push(`${from}->${to}`); } : undefined,
      stage: (_k, key, _b, after) => { staged[key] = after; }});
    const usb = Object.entries(staged).find(([k]) => k.startsWith('layer:'));
    return {moves, layer: usb?.[1]};
  };
  assert.deepEqual(await run(true), {moves: ['2->1'], layer: 1});
  // Without moving, X stays third here, and the connection points at it there.
  assert.deepEqual(await run(false), {moves: [], layer: 2});
});

test('the radio, LisM Pro\'s settings, the encoder\'s sensitivity and the ball\'s direction go into the file and come back staged', async () => {
  const radio = (tx: number, name: string) => memoryStore([{key: 'tx_power_dbm', source: 0, value: tx}, {key: 'tx_power_dbm', source: 1, value: tx}, {key: 'name', source: 0, value: name}]);
  const pro = (touch: boolean) => memoryStore([{key: 'touch_enabled', source: 0, value: touch}, {key: 'battery_type', source: 1, value: 0},
    {key: 'nimh_full_mv', source: 0, value: 1320}, {key: 'full_request', source: 0, value: 0}]);
  const from = {...keyboard(), radio: radio(-4, 'MyLisM'), pro: pro(false)};
  await from.encoder!.call({setSensorClicks: {sensorIndex: 0, clicks: 3}});
  await from.pointer!.call({setRotation: {id: 0, value: 90}});
  const b = parse(JSON.stringify(await collect(from, new Set(['modules', 'connection', 'device']))));
  assert.deepEqual(b.connection?.radio, {txPowerDbm: -4, name: 'MyLisM'});
  // Not the learnt full voltage nor the one-shot request.
  assert.deepEqual(b.device?.pro?.map(i => i.key).sort(), ['battery_type', 'touch_enabled']);
  assert.equal(b.encoders?.[0].clicks, 3);
  assert.equal(b.pointer?.[0].rotationDegrees, 90);
  assert.ok(preview(b, from).lines.some(l => l.includes('電波')) && preview(b, from).lines.some(l => l.includes('LisM Pro')));

  const to = {...keyboard(), radio: radio(8, ''), pro: pro(true)}, staged: string[] = [], handed: unknown[] = [], clicks: number[] = [];
  await restore(b, to, {applyMany: async () => true, renameLayer: async () => {}, mark: () => {},
    // (As Runtime.stage: a value is kept when it differs from the keyboard's.)
    stage: (_k, key, before, after) => { if (JSON.stringify(before) !== JSON.stringify(after)) staged.push(key); }, pointer: async r => { handed.push(...r); }, turn: async () => {}, clicks: (_s, v) => clicks.push(v)});
  assert.deepEqual(staged.sort(), ['pro:touch_enabled:0', 'radio:name', 'radio:tx_power_dbm']);
  assert.deepEqual(clicks, [3]);
  assert.ok(handed.some(r => JSON.stringify(r) === JSON.stringify({setRotation: {id: 0, value: 90}})));
  // Staged only: nothing written to the keyboard yet.
  assert.equal((await to.radio.list()).find(i => i.key === 'tx_power_dbm')?.value, 8);
});

test('a macro made by a restore is removed again by 破棄, also after it was renamed on the screen', async () => {
  const s = keyboard(), made: (() => Promise<unknown>)[] = [];
  const file = parse(JSON.stringify({...(await collect(s, new Set(['runtime']))), combos: undefined, tapdances: undefined, macros: [{name: 'restored', steps: []}]}));
  await restore(file, s, {applyMany: async () => true, renameLayer: async () => {}, mark: () => {}, create: (_k, _id, remove) => { made.push(remove); }});
  assert.equal(made.length, 1);
  await renameMacro(s.macro!, 'restored', 'renamed');
  const names = async () => (await readMacros(s.macro!)).macros.map(m => m.name);
  assert.ok((await names()).includes('renamed'));
  await made[0]();
  assert.equal((await names()).includes('renamed'), false);
  // Already gone (removed on the screen): nothing to do, and no error.
  await made[0]();
});

test('a combo whose behavior this keyboard lacks is not written, and leaves no name behind', async () => {
  const s = keyboard(), asked: string[] = [];
  const combo = s.combo!, call = combo.call.bind(combo);
  combo.call = (async (r: Record<string, unknown>) => { asked.push(Object.keys(r)[0]); return call(r as never); }) as never;
  const b = await collect(s, new Set(['runtime']));
  const file = parse(JSON.stringify({...b, macros: undefined, tapdances: undefined, combos: [{name: 'gone', keys: [0, 1], binding: {behavior: 'nope', param1: 0, param2: 0}, layerMask: 0, enabled: true, timeoutMs: 0, requirePriorIdleMs: 0, slowRelease: 0}]}));
  asked.length = 0;
  await restore(file, s, {applyMany: async () => true, renameLayer: async () => {}, mark: () => {}});
  assert.equal(asked.includes('setCombo'), false);
  assert.equal(asked.includes('setComboName'), false);
});

test('a combo this keyboard cannot do leaves no empty place: the others follow on, and the same file again changes nothing', async () => {
  const s = keyboard(), marked: string[] = [], asked: string[] = [];
  const b = await collect(s, new Set(['runtime']));
  const gone = {name: 'gone', keys: [0, 1], binding: {behavior: 'nope', param1: 0, param2: 0}, layerMask: 0, enabled: true, timeoutMs: 0, requirePriorIdleMs: 0, slowRelease: 0};
  const file = parse(JSON.stringify({...b, macros: undefined, tapdances: undefined, combos: [b.combos![0], gone, b.combos![1], b.combos![2]]}));
  const apply = {applyMany: async () => true, renameLayer: async () => {}, mark: (k: string) => { marked.push(k); }};
  // The keyboard has those three already: the one it cannot do is no reason to write them again.
  await restore(file, s, apply);
  assert.deepEqual(marked, []);
  // With one of them changed they are written, in places 0, 1, 2.
  const other = parse(JSON.stringify({...file, combos: file.combos!.map((c, n) => (n === 3 ? {...c, keys: [0, 1]} : c))}));
  await restore(other, s, apply);
  assert.deepEqual(marked, ['combo']);
  assert.deepEqual((await readCombos(s.combo!, 16)).map(c => c.index), [0, 1, 2]);
  assert.deepEqual((await readCombos(s.combo!, 16))[2].keys, [0, 1]);
  // And the same file a second time is nothing new.
  marked.length = 0;
  const combo = s.combo!, call = combo.call.bind(combo);
  combo.call = (async (r: Record<string, unknown>) => { asked.push(Object.keys(r)[0]); return call(r as never); }) as never;
  await restore(other, s, apply);
  assert.deepEqual(marked, []);
  assert.deepEqual(asked.filter(x => !/^(get|list)/.test(x)), []);
});

test('a tap dance made by a restore is removed again by 破棄, and taps past the third are not written', async () => {
  const s = keyboard(), made: {kind: string; remove: () => Promise<unknown>}[] = [], sets: number[] = [];
  const td = s.tapdance!, call = td.call.bind(td);
  td.call = (async (r: {set?: {tapCount: number}}) => { if (r.set) sets.push(r.set.tapCount); return call(r as never); }) as never;
  const A = {behavior: 'kp', param1: 0x70004, param2: 0};
  const file = parse(JSON.stringify({format: '4mple-keeb-studio-backup', version: 1, createdAt: '', keyboard: {deviceName: 'LisM'}, tapdances: [{name: 'restored', taps: [A, null, A, A]}]}));
  await restore(file, s, {applyMany: async () => true, renameLayer: async () => {}, mark: () => {}, create: (kind, _id, remove) => { made.push({kind, remove}); }});
  // The first and the third tap; the second is "nothing" on a new tap dance already, and there is no fourth.
  assert.deepEqual(sets, [1, 3]);
  assert.deepEqual(made.map(m => m.kind), ['tapdance']);
  const names = async () => (await readTapDances(s.tapdance!)).list.map(x => x.name);
  assert.ok((await names()).includes('restored'));
  await made[0].remove();
  assert.equal((await names()).includes('restored'), false);
});

test('combos that differ only in what they do are written again; the same file a second time changes nothing', async () => {
  const s = keyboard(), marked: string[] = [];
  const b = await collect(s, new Set(['runtime']));
  const file = parse(JSON.stringify({...b, macros: undefined, tapdances: undefined, combos: b.combos!.map((c, n) => (n === 0 ? {...c, binding: {behavior: 'kp', param1: 0x70010, param2: 0}} : c))}));
  const apply = {applyMany: async () => true, renameLayer: async () => {}, mark: (k: string) => { marked.push(k); }};
  await restore(file, s, apply);
  const list = await readCombos(s.combo!, 16);
  assert.equal(list.length, 3);
  assert.deepEqual(list[0].binding, {behaviorId: 1, param1: 0x70010, param2: 0});
  assert.deepEqual(marked, ['combo']);
  marked.length = 0;
  await restore(file, s, apply);
  assert.deepEqual(marked, []);
});

test('each trackball setting that differs is sent, and only that one', async () => {
  const cases: [Record<string, unknown>, Record<string, unknown>[]][] = [
    [{scaleMultiplier: 3, scaleDivisor: 2}, pointerSetters.scale(0, 3, 2)],
    [{activeLayers: 6}, pointerSetters.activeLayers(0, 6)],
    [{xInvert: true}, pointerSetters.invert(0, true, false)],
    [{axisSnapMode: 2}, pointerSetters.snap(0, 2)],
    [{tempLayerEnabled: true}, pointerSetters.tempLayer(0, true)],
    [{tempLayerLayer: 3}, pointerSetters.tempLayerLayer(0, 3)],
    [{tempLayerActivationDelayMs: 120}, pointerSetters.tempLayerOn(0, 120)],
    [{tempLayerDeactivationDelayMs: 900}, pointerSetters.tempLayerOff(0, 900)],
    [{rotationDegrees: 90}, pointerSetters.rotation(0, 90)],
    [{xySwapEnabled: true}, pointerSetters.swap(0, true)],
  ];
  for (const [change, expected] of cases) {
    const s = keyboard(), handed: unknown[] = [];
    const b = await collect(s, new Set(['modules']));
    const file = parse(JSON.stringify({...b, encoders: undefined, pointer: b.pointer!.map(p => (p.name === 'central' ? {...p, ...change} : p))}));
    await restore(file, s, {applyMany: async () => true, renameLayer: async () => {}, mark: () => {}, pointer: async r => { handed.push(...r); }, turn: async () => {}});
    assert.deepEqual(handed, expected, JSON.stringify(change));
  }
});

test('a file without layer ids: the trackball\'s layers stay by place, and its temp layer is the layer at that place', async () => {
  const kp = (code: number) => ({behaviorId: 1, param1: code, param2: 0}), key = (code: number) => ({behavior: 'kp', param1: code, param2: 0});
  const s = keyboard(), handed: unknown[] = [];
  // This keyboard's layers were moved: the second place holds the layer whose id is 2.
  s.layers = [{id: 0, name: 'Base', bindings: [kp(4), kp(5)]}, {id: 2, name: 'A', bindings: [kp(6), kp(7)]}, {id: 1, name: 'B', bindings: [kp(8), kp(9)]}];
  const ball = (await collect(s, new Set(['modules']))).pointer!.find(p => p.name === 'central')!;
  const file = parse(JSON.stringify({format: '4mple-keeb-studio-backup', version: 1, createdAt: '', keyboard: {deviceName: 'LisM'},
    keymap: {layers: [{name: 'Base', bindings: [key(4), key(5)]}, {name: 'A', bindings: [key(6), key(7)]}, {name: 'B', bindings: [key(8), key(9)]}]},
    // On the second layer of the file only; the temp layer is the second layer too.
    pointer: [{...ball, activeLayers: 0b010, tempLayerEnabled: true, tempLayerLayer: 1}]}));
  await restore(file, s, {applyMany: async () => true, renameLayer: async () => {}, mark: () => {}, pointer: async r => { handed.push(...r); }, turn: async () => {}});
  assert.deepEqual(handed, [...pointerSetters.activeLayers(0, 0b010), ...pointerSetters.tempLayer(0, true), ...pointerSetters.tempLayerLayer(0, 2)]);
});
