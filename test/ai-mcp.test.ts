import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleMcp} from '../mcp/core/mcp-http.ts';
import {NOT_OPEN, PageLink} from '../mcp/core/page-link.ts';
import {readPageMessage, readRelayMessage, textResult} from '../mcp/core/protocol.ts';
import {runTool, toolList, type ToolContext} from '../src/lib/ai-tools.ts';
import {settingsClient} from '@4mplelab/keebline-zmk/settings';
import {mockSettings} from '../src/lib/mock-settings.ts';
import {memoryStore} from '../src/lib/custom-store.ts';

const INFO = {name: 'keeb-studio', version: '0.0.0'};
const post = (body: unknown, headers: Record<string, string> = {}) => new Request('http://x/mcp', {method: 'POST', headers: {'content-type': 'application/json', ...headers}, body: JSON.stringify(body)});
const backend = {tools: () => toolList(), call: async (name: string) => textResult(`ran ${name}`)};

test('MCP: initialize answers with the version the client asked for, or the newest it knows', async () => {
  const r = await (await handleMcp(post({jsonrpc: '2.0', id: 1, method: 'initialize', params: {protocolVersion: '2025-06-18'}}), backend, INFO)).json();
  assert.equal(r.result.protocolVersion, '2025-06-18');
  assert.deepEqual(r.result.capabilities, {tools: {listChanged: false}});
  const r2 = await (await handleMcp(post({jsonrpc: '2.0', id: 2, method: 'initialize', params: {protocolVersion: '1999-01-01'}}), backend, INFO)).json();
  assert.equal(r2.result.protocolVersion, '2025-11-25');
});

test('MCP: tools/list, tools/call, ping, unknown methods', async () => {
  const list = await (await handleMcp(post({jsonrpc: '2.0', id: 1, method: 'tools/list'}), backend, INFO)).json();
  assert.deepEqual(list.result.tools.map((t: {name: string}) => t.name), ['get_keyboard', 'list_layers', 'get_key_positions', 'get_keymap', 'list_behaviors', 'get_settings', 'get_changes',
    'set_keys', 'add_layer', 'remove_layer', 'move_layer', 'rename_layer', 'apply_settings', 'discard_changes']);
  const call = await (await handleMcp(post({jsonrpc: '2.0', id: 2, method: 'tools/call', params: {name: 'get_keymap', arguments: {}}}), backend, INFO)).json();
  assert.deepEqual(call.result, {content: [{type: 'text', text: 'ran get_keymap'}]});
  assert.deepEqual((await (await handleMcp(post({jsonrpc: '2.0', id: 3, method: 'ping'}), backend, INFO)).json()).result, {});
  assert.equal((await (await handleMcp(post({jsonrpc: '2.0', id: 4, method: 'nope'}), backend, INFO)).json()).error.code, -32601);
});

test('MCP: notifications get 202, GET 405, a browser origin 403', async () => {
  assert.equal((await handleMcp(post({jsonrpc: '2.0', method: 'notifications/initialized'}), backend, INFO)).status, 202);
  assert.equal((await handleMcp(new Request('http://x/mcp'), backend, INFO)).status, 405);
  assert.equal((await handleMcp(post({jsonrpc: '2.0', id: 1, method: 'ping'}, {origin: 'https://evil.example'}), backend, INFO)).status, 403);
  assert.equal((await handleMcp(new Request('http://x/mcp', {method: 'POST', body: 'not json'}), backend, INFO)).status, 400);
});

test('PageLink: a call goes to the page and its answer comes back; a closed page gets an error', async () => {
  const sent: string[] = [];
  const link = new PageLink(() => (t: string) => sent.push(t));
  link.receive(JSON.stringify({type: 'hello', protocol: 1, app: 'keeb-studio', tools: toolList()}));
  const pending = link.call('get_keyboard', {});
  const m = readRelayMessage(sent[0]);
  assert.equal(m?.name, 'get_keyboard');
  link.receive(JSON.stringify({type: 'result', id: m!.id, result: textResult('ok')}));
  assert.deepEqual(await pending, textResult('ok'));
  const waiting = link.call('get_keymap', {});
  link.closed();
  assert.deepEqual(await waiting, textResult(NOT_OPEN, true));
  assert.equal((await new PageLink(() => null).call('get_keymap', {})).isError, true);
  assert.equal((await link.call('nope', {})).isError, true);
});

test('PageLink: no answer in time is an error', async () => {
  const link = new PageLink(() => () => {}, {timeoutMs: 10, tools: toolList()});
  const r = await link.call('get_keyboard', {});
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /did not answer/);
});

test('protocol: messages from outside are checked', () => {
  assert.equal(readPageMessage('{"type":"hello","protocol":1,"app":"x","tools":[{"name":1}]}'), null);
  assert.equal(readPageMessage('not json'), null);
  assert.equal(readPageMessage('{"type":"result","id":"a","result":{"content":[{"type":"image"}]}}'), null);
  assert.deepEqual(readRelayMessage('{"type":"call","id":"a","name":"x"}'), {type: 'call', id: 'a', name: 'x', arguments: {}});
});

const snapshot = {schemaVersion: 1, deviceName: 'LisM', layoutName: 'LisM', firmware: 'v2.3.0', demo: false, keys: [{}, {}], layers: [{id: 0, name: 'Base', labels: []}, {id: 3, name: 'Fn', labels: []}]} as unknown as ToolContext['snapshot'];
const ctx = (c: Partial<ToolContext>): ToolContext => ({snapshot, state: 'locked', transport: 'ble', model: 'LisM', sources: null, layout: 'us', ...c});
const body = (r: {content: {text: string}[]}) => JSON.parse(r.content[0].text);

test('tools: get_keyboard says what is connected, marks the demo, and says when nothing is', async () => {
  const kb = body(await runTool('get_keyboard', {}, ctx({})));
  assert.deepEqual({...kb, cannot: undefined}, {connected: true, name: 'LisM', model: 'LisM', firmware: 'v2.3.0', connection: 'ble', unlocked: false, layers: 2, keys: 2, cannot: undefined});
  // What is left to the user, with why and where, also before a keyboard is connected.
  assert.ok(kb.cannot.some((x: {what: string; user: string}) => /Save/.test(x.what) && /キーボードに保存/.test(x.user)));
  assert.ok(body(await runTool('get_keyboard', {}, ctx({state: null}))).cannot.length > 0);
  assert.equal(body(await runTool('get_keyboard', {}, ctx({state: null}))).connected, false);
  assert.equal(body(await runTool('get_keyboard', {}, ctx({demo: true}))).demo, true);
  assert.equal(body(await runTool('get_keyboard', {}, ctx({}))).demo, undefined);
});

test('tools: list_layers works while locked; get_keymap asks for the unlock', async () => {
  assert.deepEqual(body(await runTool('list_layers', {}, ctx({}))), [{index: 0, id: 0, name: 'Base'}, {index: 1, id: 3, name: 'Fn'}]);
  const r = await runTool('get_keymap', {}, ctx({}));
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /locked/);
  assert.equal((await runTool('list_layers', {}, ctx({snapshot: null}))).isError, true);
  assert.equal((await runTool('nope', {}, ctx({}))).isError, true);
});

// A keyboard read and unlocked: kp, trans and mo; two layers of two keys.
const behaviors = [{id: 1, name: 'Key Press', alias: 'kp', metadata: []}, {id: 2, name: 'Transparent', alias: 'trans', metadata: []}, {id: 3, name: 'Momentary Layer', alias: 'mo', metadata: []}];
const A = 0x07_0004, B = 0x07_0005;
const sources = () => ({deviceName: 'LisM', layers: [{id: 0, name: 'Base', bindings: [{behaviorId: 1, param1: A, param2: 0}, {behaviorId: 3, param1: 3, param2: 0}]}, {id: 3, name: 'Fn', bindings: [{behaviorId: 2, param1: 0, param2: 0}, {behaviorId: 2, param1: 0, param2: 0}]}],
  behaviors, combo: null, macro: null, tapdance: null, pointer: null, encoder: null, sensors: []}) as unknown as NonNullable<ToolContext['sources']>;
function editing() {
  const calls: unknown[][] = [], notes: string[] = [];
  const edit = {
    apply: {applyMany: async (w: unknown) => { calls.push(['applyMany', w]); return true; }, renameLayer: async (id: number, n: string) => { calls.push(['rename', id, n]); return true; },
      addLayer: async () => { calls.push(['add']); return {id: 5, name: '', bindings: []}; }, moveLayer: async (f: number, t: number) => { calls.push(['move', f, t]); return true; }, mark: () => {}},
    removeLayer: async (i: number) => { calls.push(['remove', i]); return true; },
    discard: async () => { calls.push(['discard']); },
    unsaved: () => ({keys: [{layerId: 3, position: 1, before: {behaviorId: 2, param1: 0, param2: 0}, after: {behaviorId: 1, param1: B, param2: 0}}], other: ['レイヤーを追加：X'], fromKeyboard: false}),
    notify: () => { notes.push('notified'); },
  };
  return {calls, notes, c: ctx({state: 'ready', sources: sources(), edit})};
}

test('tools: get_keymap gives one layer by meaning; list_behaviors says how to write them', async () => {
  const {c} = editing();
  assert.deepEqual(body(await runTool('get_keymap', {layer: 0}, c)), {index: 0, id: 0, name: 'Base', bindings: [{type: 'key', usage: 4, usagePage: 'keyboard'}, {type: 'mo', layer: 3}]});
  assert.equal((await runTool('get_keymap', {layer: 9}, c)).isError, true);
  const b = body(await runTool('list_behaviors', {}, c));
  assert.deepEqual(b.behaviors.map((x: {type: string}) => x.type), ['key', 'trans', 'mo']);
  assert.match(b.howToWrite, /layer's id/);
});

test('tools: set_keys writes by layer index and position as one step, and says so on the screen', async () => {
  const {c, calls, notes} = editing();
  const r = await runTool('set_keys', {keys: [{layer: 1, position: 0, binding: {type: 'key', usage: 5}}, {layer: 1, position: 1, binding: {type: 'trans'}}]}, c);
  assert.equal(r.isError, undefined);
  assert.deepEqual(calls, [['applyMany', [{layerId: 3, position: 0, binding: {behaviorId: 1, param1: B, param2: 0}}, {layerId: 3, position: 1, binding: {behaviorId: 2, param1: 0, param2: 0}}]]]);
  assert.equal(notes.length, 1);
  // Nothing is written when one of them is wrong.
  assert.match((await runTool('set_keys', {keys: [{layer: 0, position: 0, binding: {type: 'key', usage: 5}}, {layer: 0, position: 7, binding: {type: 'trans'}}]}, c)).content[0].text, /No key 7/);
  assert.match((await runTool('set_keys', {keys: [{layer: 0, position: 0, binding: {type: 'caps_word'}}]}, c)).content[0].text, /no behavior/);
  assert.equal(calls.length, 1);
});

test('tools: layers are added, renamed, moved and removed through the editor', async () => {
  const {c, calls} = editing();
  const made = body(await runTool('add_layer', {name: 'Mouse'}, c));
  assert.deepEqual([made.index, made.id, made.name], [2, 5, 'Mouse']);
  await runTool('rename_layer', {layer: 1, name: 'Num'}, c);
  await runTool('move_layer', {from: 1, to: 0}, c);
  await runTool('remove_layer', {layer: 1}, c);
  assert.deepEqual(calls, [['add'], ['rename', 5, 'Mouse'], ['rename', 3, 'Num'], ['move', 1, 0], ['remove', 1]]);
  assert.equal((await runTool('move_layer', {from: 0, to: 4}, c)).isError, true);
});

test('tools: get_changes lists keys by meaning; discard takes everything back', async () => {
  const {c, calls} = editing();
  assert.deepEqual(body(await runTool('get_changes', {}, c)), {unsaved: true, keys: [{layer: 1, position: 1, before: {type: 'trans'}, after: {type: 'key', usage: 5, usagePage: 'keyboard'}}], other: ['レイヤーを追加：X']});
  assert.equal((await runTool('discard_changes', {}, c)).isError, undefined);
  assert.deepEqual(calls, [['discard']]);
  // The keymap could not be put back: not answered as done.
  c.edit!.discard = async () => false;
  assert.match((await runTool('discard_changes', {}, c)).content[0].text, /did not put the keys and layers back/);
});

test('tools: changing refuses while locked, in the demo, and with nothing to apply', async () => {
  const {c} = editing();
  const set = {keys: [{layer: 0, position: 0, binding: {type: 'trans'}}]};
  assert.match((await runTool('set_keys', set, ctx({}))).content[0].text, /locked/);
  // Unlocked, but the keymap is not read yet: not "locked" (pressing the unlock key again would not help).
  assert.match((await runTool('set_keys', set, ctx({state: 'ready'}))).content[0].text, /has not read its keymap yet/);
  assert.match((await runTool('get_keymap', {}, ctx({state: 'ready'}))).content[0].text, /has not read its keymap yet/);
  assert.match((await runTool('remove_layer', {layer: 0}, {...c, demo: true})).content[0].text, /sample keyboard/);
  assert.match((await runTool('apply_settings', {}, c)).content[0].text, /at least one/);
  assert.match((await runTool('apply_settings', {combos: [{keys: [0], binding: {type: 'trans'}}]}, c)).content[0].text, /2 or more/);
});

test('tools: get_key_positions says the side, row and column of each key', async () => {
  const keys = [{x: 0, y: 0, width: 100, height: 100, r: 0}, {x: 100, y: 0, width: 100, height: 100, r: 0}, {x: 500, y: 0, width: 100, height: 100, r: 0}, {x: 0, y: 100, width: 150, height: 100, r: 1500}].map((k, position) => ({position, rx: 0, ry: 0, ...k}));
  const r = body(await runTool('get_key_positions', {}, ctx({snapshot: {...snapshot!, keys, layers: [{id: 0, name: 'Base', labels: ['A', 'B', 'C', 'D']}]}})));
  assert.deepEqual(r.map((k: {side: string; row: number; column: number}) => [k.side, k.row, k.column]), [['left', 1, 1], ['left', 1, 2], ['right', 1, 1], ['left', 2, 1]]);
  assert.deepEqual(r[3], {position: 3, side: 'left', row: 2, column: 1, x: 0, y: 1, width: 1.5, height: 1, rotation: 15, label: 'D'});
});

test('tools: apply_settings writes combos and macros the way get_settings reads them; keys can then run the macro', async () => {
  const handlers = mockSettings();
  const session = {find: (id: string) => (handlers[id] ? {index: 1} : undefined), custom: async (id: string, _c: unknown, r: Record<string, unknown>) => handlers[id](r), subscribe: () => () => {}};
  const client = (k: string) => settingsClient(session as never, k as never);
  const all = [...behaviors, {id: 8, name: 'Runtime Macro', alias: '', metadata: [{param1: [{name: 'Slot', range: {min: 0, max: 7}}], param2: []}]}];
  const {c, calls} = editing();
  const marked: string[] = [];
  c.sources = {...sources(), behaviors: all, combo: client('combo'), macro: client('macro'), tapdance: client('tapdance')} as never;
  c.edit!.apply.mark = (k: string) => { marked.push(k); };
  const r = await runTool('apply_settings', {combos: [{keys: [0, 1], binding: {type: 'key', usage: 5}}], macros: [{name: 'hi', steps: [{kind: 'tap', binding: {type: 'key', usage: 4}}]}]}, c);
  assert.equal(r.isError, undefined, r.content[0].text);
  assert.deepEqual([...new Set(marked)].sort(), ['combo', 'macro']);   // (a kind is marked before each of its writes)
  // A macro the AI made is deleted again by 破棄, as one made on the screen.
  const made: [string, number, () => Promise<unknown>][] = [];
  c.edit!.apply.create = (k: string, id: number, remove: () => Promise<unknown>) => { made.push([k, id, remove]); };
  await runTool('apply_settings', {macros: [{name: 'new one', steps: []}]}, c);
  assert.deepEqual(made.map(([k]) => k), ['macro']);
  await made[0][2]();
  assert.equal(body(await runTool('get_settings', {parts: ['macros']}, c)).macros.some((m: {name: string}) => m.name === 'new one'), false);
  const got = body(await runTool('get_settings', {parts: ['combos', 'macros']}, c));
  assert.deepEqual(got.combos.map((x: {keys: number[]; binding: unknown}) => [x.keys, x.binding]), [[[0, 1], {type: 'key', usage: 5, usagePage: 'keyboard'}]]);
  const hi = got.macros.find((m: {name: string}) => m.name === 'hi');
  assert.deepEqual(hi.steps, [{kind: 'tap', binding: {type: 'key', usage: 4, usagePage: 'keyboard'}}]);
  await runTool('set_keys', {keys: [{layer: 0, position: 0, binding: {type: 'macro', macro: 'hi'}}]}, c);
  const w = (calls.find(x => x[0] === 'applyMany')![1] as {binding: {behaviorId: number}}[])[0];
  assert.equal(w.binding.behaviorId, 8);
  assert.match((await runTool('set_keys', {keys: [{layer: 0, position: 0, binding: {type: 'macro', macro: 'nope'}}]}, c)).content[0].text, /No macro named "nope"/);
});

test('tools: a change that leaves no way to Studio Unlock is told to the AI (the screen asks when saving)', async () => {
  const {c} = editing();
  const unlock = {id: 9, name: 'Studio Unlock', alias: 'studio_unlock', metadata: []};
  // Base: A, mo(Fn). Fn: trans, Studio Unlock.
  const s = sources(); s.behaviors = [...behaviors, unlock]; s.layers[1].bindings[1] = {behaviorId: 9, param1: 0, param2: 0};
  c.sources = s;
  const ok = await runTool('set_keys', {keys: [{layer: 0, position: 0, binding: {type: 'key', usage: 5}}]}, c);
  assert.doesNotMatch(ok.content[0].text, /WARNING/);
  // The base layer's mo(Fn) replaced: Fn and its unlock key can no longer be reached.
  const cut = await runTool('set_keys', {keys: [{layer: 0, position: 1, binding: {type: 'key', usage: 5}}]}, c);
  assert.match(cut.content[0].text, /WARNING.*layer "Fn"/);
  // The layer with it removed: no unlock key at all.
  assert.match((await runTool('remove_layer', {layer: 1}, c)).content[0].text, /WARNING: after this change no key can press Studio Unlock\./);
});

test('tools: settings are checked as the screen checks them — refused before anything is written, or warned', async () => {
  const handlers = mockSettings();
  const session = {find: (id: string) => (handlers[id] ? {index: 1} : undefined), custom: async (id: string, _c: unknown, r: Record<string, unknown>) => handlers[id](r), subscribe: () => () => {}};
  const client = (k: string) => settingsClient(session as never, k as never);
  const {c} = editing();
  c.snapshot = {...snapshot!, keys: Array.from({length: 6}, (_, position) => ({position, x: position * 100, y: 0, width: 100, height: 100, r: 0, rx: 0, ry: 0}))};
  c.sources = {...sources(), combo: client('combo'), macro: client('macro'), tapdance: client('tapdance')} as never;
  const key = {type: 'key', usage: 4};
  const refused = async (args: Record<string, unknown>, why: RegExp) => { const r = await runTool('apply_settings', args, c); assert.equal(r.isError, true); assert.match(r.content[0].text, why); };
  await refused({combos: [{keys: [0, 1, 2, 3, 4], binding: key}]}, /at most 4 keys/);
  await refused({combos: [{keys: [0, 9], binding: key}]}, /positions are 0 to 5/);
  await refused({macros: [{name: 'x'.repeat(30), steps: []}]}, /name of 1 to 24 bytes/);
  await refused({macros: [{name: 'long', steps: Array.from({length: 100}, () => ({kind: 'tap', binding: key}))}]}, /too long/);
  await refused({tapdances: [{name: 'td', taps: [key, key, key, key]}]}, /up to 3/);
  const warned = await runTool('apply_settings', {combos: [{keys: [0, 1], binding: key}, {keys: [1, 0], binding: {type: 'trans'}}], macros: [{name: 'hold', steps: [{kind: 'down', binding: {type: 'key', usage: 0xe1}}]}]}, c);
  assert.equal(warned.isError, undefined);
  assert.match(warned.content[0].text, /same keys as combos\[0\]/);
  assert.match(warned.content[0].text, /still held/);
  c.edit!.maxLayerName = 5;
  assert.match((await runTool('rename_layer', {layer: 0, name: 'Too long'}, c)).content[0].text, /at most 5/);
  assert.match((await runTool('add_layer', {name: 'Too long'}, c)).content[0].text, /at most 5/);
});

test('tools: a behavior that shares its type with another is read and written back as itself', async () => {
  const {c, calls} = editing();
  const s = sources();
  // Two mod-taps: &mt (what the type "mt" is written to) and &mtls.
  s.behaviors = [...behaviors, {id: 20, name: 'Mod-Tap', alias: 'mt', metadata: []}, {id: 21, name: 'Mod-Tap LS', alias: 'mtls', metadata: []}];
  s.layers[0].bindings = [{behaviorId: 20, param1: 0x700e1, param2: A}, {behaviorId: 21, param1: 0x700e1, param2: A}];
  c.sources = s;
  const got = body(await runTool('get_keymap', {layer: 0}, c)).bindings;
  assert.deepEqual(got, [{type: 'mt', mod: 'LSHIFT', usage: 4, usagePage: 'keyboard'}, {type: 'mt', mod: 'LSHIFT', usage: 4, usagePage: 'keyboard', behavior: 'mtls'}]);
  await runTool('set_keys', {keys: [{layer: 1, position: 0, binding: got[0]}, {layer: 1, position: 1, binding: got[1]}]}, c);
  assert.deepEqual((calls[0][1] as {binding: {behaviorId: number}}[]).map(w => w.binding.behaviorId), [20, 21]);
  const list = body(await runTool('list_behaviors', {}, c)).behaviors;
  assert.equal(list.find((b: {alias: string}) => b.alias === 'mtls').behavior, 'mtls');
  assert.equal(list.find((b: {alias: string}) => b.alias === 'mt').behavior, undefined);
  assert.match((await runTool('set_keys', {keys: [{layer: 1, position: 0, binding: {...got[1], behavior: 'nope'}}]}, c)).content[0].text, /no behavior/);
});

test('tools: settings come with what they mean; a part sent in part keeps the rest; what the keyboard lacks is refused', async () => {
  const handlers = mockSettings();
  const session = {find: (id: string) => (handlers[id] ? {index: 1} : undefined), custom: async (id: string, _c: unknown, r: Record<string, unknown>) => handlers[id](r), subscribe: () => () => {}};
  const client = (k: string) => settingsClient(session as never, k as never);
  const {c} = editing();
  c.sources = {...sources(), combo: client('combo'), macro: client('macro'), tapdance: client('tapdance'), holdTap: client('holdTap')} as never;
  const marked: string[] = []; c.edit!.apply.mark = (k: string) => { marked.push(k); };
  const before = body(await runTool('get_settings', {parts: ['timing', 'modules']}, c));
  assert.match(before.notes.holdTaps, /flavor: 0 hold-preferred/);
  const mt = before.holdTaps[0];
  // Only the tapping term is sent: the flavor, quick tap… stay as the keyboard has them.
  const r = await runTool('apply_settings', {holdTaps: [{name: mt.name, params: {tappingTermMs: mt.params.tappingTermMs + 10}}]}, c);
  assert.equal(r.isError, undefined, r.content[0].text);
  const after = body(await runTool('get_settings', {parts: ['timing']}, c)).holdTaps[0];
  assert.deepEqual(after.params, {...mt.params, tappingTermMs: mt.params.tappingTermMs + 10});
  const refused = async (args: Record<string, unknown>, why: RegExp) => { const x = await runTool('apply_settings', args, c); assert.equal(x.isError, true, x.content[0].text); assert.match(x.content[0].text, why); };
  await refused({holdTaps: [{name: 'nope', params: {}}]}, /No hold-tap named "nope"/);
  await refused({holdTaps: [{name: mt.name, params: {flavor: 7}}]}, /flavor: a whole number from 0 to 3/);
  await refused({timing: {comboMs: 5000}}, /comboMs: a whole number from 10 to 200/);
  await refused({connection: {priority: 1}}, /connection: this keyboard's firmware does not have it/);
  await refused({device: {led: {brightness: 50}}}, /device.led: this keyboard's firmware does not have it/);
  await refused({sockets: [{slot: 'left-socket', type: 'trackball'}]}, /sockets: this keyboard's firmware does not have it/);
  await refused({macros: [{name: 'm', steps: [{kind: 'tap'}]}]}, /each step is/);
  await refused({macros: [{name: 'm', steps: [{kind: 'text', text: 'あ'}]}]}, /US-layout ASCII/);
});

test('tools: a macro\'s typed text is text, both ways', async () => {
  const handlers = mockSettings();
  const session = {find: (id: string) => (handlers[id] ? {index: 1} : undefined), custom: async (id: string, _c: unknown, r: Record<string, unknown>) => handlers[id](r), subscribe: () => () => {}};
  const {c} = editing();
  c.sources = {...sources(), macro: settingsClient(session as never, 'macro' as never)} as never;
  const r = await runTool('apply_settings', {macros: [{name: 'sig', steps: [{kind: 'text', text: 'Hi!'}, {kind: 'delay', ms: 10}]}]}, c);
  assert.equal(r.isError, undefined, r.content[0].text);
  const m = body(await runTool('get_settings', {parts: ['macros']}, c)).macros.find((x: {name: string}) => x.name === 'sig');
  assert.deepEqual(m.steps, [{kind: 'text', text: 'Hi!'}, {kind: 'delay', ms: 10}]);
});

test('tools: the sample keyboard says what can be read from it, not that it is locked', async () => {
  const r = await runTool('get_keymap', {}, ctx({state: 'ready', demo: true}));
  assert.match(r.content[0].text, /sample keyboard/);
  assert.doesNotMatch(r.content[0].text, /locked/);
});

test('tools: an encoder turn not set on a layer is null; pointer settings that only show are refused', async () => {
  const handlers = mockSettings();
  const session = {find: (id: string) => (handlers[id] ? {index: 1} : undefined), custom: async (id: string, _c: unknown, r: Record<string, unknown>) => handlers[id](r), subscribe: () => () => {}};
  const client = (k: string) => settingsClient(session as never, k as never);
  const {c} = editing();
  const turns: unknown[][] = [];
  c.sources = {...sources(), pointer: client('pointer'), encoder: client('encoder'), sensors: [0]} as never;
  Object.assign(c.edit!.apply, {turn: async (...x: unknown[]) => { turns.push(x); }, pointer: async () => {}});
  const got = body(await runTool('get_settings', {parts: ['modules']}, c));
  assert.match(got.notes.pointer, /bit i is the layer at index i/);
  const e = got.encoders[0];
  assert.ok(e.layers.every((l: {cw: unknown}) => l.cw === null || typeof (l.cw as {type?: string}).type === 'string'));
  // Clearing a turn: null is written as no binding.
  const r = await runTool('apply_settings', {encoders: [{sensor: 0, layers: [{layer: 3, cw: null, ccw: {type: 'key', usage: 5, tapMs: 20}}]}]}, c);
  assert.equal(r.isError, undefined, r.content[0].text);
  assert.deepEqual(turns.map(x => [x[1], x[2], (x[3] as {behaviorId: number}).behaviorId, x[4]]), [[3, 'cw', 0, 0], [3, 'ccw', 1, 20]]);
  const name = got.pointer[0].name;
  const bad = await runTool('apply_settings', {pointer: [{name, inertiaEnabled: true}]}, c);
  assert.match(bad.content[0].text, /inertiaEnabled cannot be changed here/);
  assert.equal((await runTool('apply_settings', {pointer: [{name, xInvert: true}]}, c)).isError, undefined);
  assert.match((await runTool('apply_settings', {pointer: [{name, rotationDegrees: 200}]}, c)).content[0].text, /a whole number from -180 to 180/);
});

const mocked = () => {
  const handlers = mockSettings();
  const session = {find: (id: string) => (handlers[id] ? {index: 1} : undefined), custom: async (id: string, _c: unknown, r: Record<string, unknown>) => handlers[id](r), subscribe: () => () => {}};
  return (k: string) => settingsClient(session as never, k as never);
};
const refusal = (c: ToolContext) => async (tool: string, args: Record<string, unknown>, why: RegExp) => { const x = await runTool(tool, args, c); assert.equal(x.isError, true, x.content[0].text); assert.match(x.content[0].text, why); };

test('tools: a binding with a wrong or missing value is refused, not written as another key', async () => {
  const {c, calls} = editing();
  const refused = refusal(c), key = (binding: unknown) => ({keys: [{layer: 0, position: 0, binding}]});
  await refused('set_keys', key({type: 'mt', mod: 'LCTL', usage: 4}), /"mod" is one of LCTRL/);
  await refused('set_keys', key({type: 'key'}), /"usage" is a HID usage/);
  await refused('set_keys', key({type: 'key', usage: 4, mods: ['LSFT']}), /"mods" is a list of/);
  await refused('set_keys', key({type: 'key', usage: 4, usagePage: 'media'}), /"usagePage" is/);
  // Layers 0 and 3: 1 is an index, not an id.
  await refused('set_keys', key({type: 'mo', layer: 1}), /"layer" is a layer id, one of 0, 3/);
  await refused('set_keys', key({type: 'mo'}), /"layer" is a layer id/);
  await refused('set_keys', key({type: 'bluetooth', action: 'sel', profile: 0}), /"action" is one of/);
  await refused('set_keys', key({type: 'bluetooth', action: 'select'}), /"profile" is/);
  await refused('set_keys', key({type: 'mouse_move', direction: 'north'}), /"direction" is/);
  await refused('set_keys', key({type: 'mouse_button', button: 9}), /"button" is 1 to 5/);
  await refused('set_keys', key({type: 'raw', zmk: 'kp A'}), /"zmk" is/);
  assert.deepEqual(calls, []);
  assert.equal((await runTool('set_keys', key({type: 'mo', layer: 3}), c)).isError, undefined);
});

test('tools: a key the format cannot say by meaning is read as raw, so it is written back as itself', async () => {
  const {c, calls} = editing();
  const s = sources(), SHIFT = 0x02 << 24;
  s.behaviors = [...behaviors, {id: 20, name: 'Mod-Tap', alias: 'mt', metadata: []}, {id: 21, name: 'Layer-Tap', alias: 'lt', metadata: []}];
  // A tap with Shift, a hold of two modifiers (Ctrl+Shift), and a key of another usage page.
  s.layers[0].bindings = [{behaviorId: 20, param1: 0x700e1, param2: (SHIFT | A) >>> 0}, {behaviorId: 20, param1: (0x01 << 24 | 0x700e1) >>> 0, param2: A}];
  s.layers[1].bindings = [{behaviorId: 21, param1: 3, param2: (SHIFT | A) >>> 0}, {behaviorId: 1, param1: 0x01_0081, param2: 0}];
  c.sources = s;
  const top = body(await runTool('get_keymap', {layer: 0}, c)).bindings, fn = body(await runTool('get_keymap', {layer: 1}, c)).bindings;
  assert.deepEqual([...top, ...fn].map((b: {type: string}) => b.type), ['raw', 'raw', 'raw', 'raw']);
  assert.equal(top[0].zmk, `&mt ${0x700e1} ${(SHIFT | A) >>> 0}`);
  await runTool('set_keys', {keys: [{layer: 1, position: 0, binding: top[0]}, {layer: 1, position: 1, binding: top[1]}]}, c);
  assert.deepEqual((calls[0][1] as {binding: unknown}[]).map(w => w.binding), s.layers[0].bindings);
});

test('tools: a macro named in a tap dance is that macro, also one made by the same change; a null tap is cleared', async () => {
  const client = mocked(), {c} = editing();
  c.sources = {...sources(), behaviors: [...behaviors, {id: 8, name: 'Runtime Macro', alias: '', metadata: []}], macro: client('macro'), tapdance: client('tapdance')} as never;
  const refused = refusal(c);
  const r = await runTool('apply_settings', {macros: [{name: 'first', steps: []}, {name: 'second', steps: [{kind: 'tap', binding: {type: 'key', usage: 4}}]}],
    tapdances: [{name: 'td', taps: [{type: 'macro', macro: 'second'}, {type: 'key', usage: 5}]}]}, c);
  assert.equal(r.isError, undefined, r.content[0].text);
  const read = async () => body(await runTool('get_settings', {parts: ['tapdances']}, c)).tapdances.find((d: {name: string}) => d.name === 'td').taps;
  assert.deepEqual(await read(), [{type: 'macro', macro: 'second'}, {type: 'key', usage: 5, usagePage: 'keyboard'}, null]);
  await runTool('apply_settings', {tapdances: [{name: 'td', taps: [{type: 'macro', macro: 'first'}, null]}]}, c);
  assert.deepEqual(await read(), [{type: 'macro', macro: 'first'}, null, null]);
  // A shorter list leaves the later taps.
  await runTool('apply_settings', {tapdances: [{name: 'td', taps: [{type: 'macro', macro: 'first'}, {type: 'key', usage: 6}]}]}, c);
  await runTool('apply_settings', {tapdances: [{name: 'td', taps: [{type: 'key', usage: 7}]}]}, c);
  assert.deepEqual((await read()).map((x: {usage?: number} | null) => x?.usage), [7, 6, undefined]);
  await refused('apply_settings', {tapdances: [{name: 'td', taps: [{type: 'macro', macro: 'nope'}]}]}, /No macro named "nope"/);
  await refused('apply_settings', {macros: Array.from({length: 9}, (_, i) => ({name: `more ${i}`, steps: []}))}, /room for 8 macros/);
  await refused('apply_settings', {tapdances: [{name: 'x', taps: 'A'}]}, /taps is a list/);
});

test('tools: connections are found however they are written; a setting or a map that is not there is refused', async () => {
  const client = mocked(), {c} = editing();
  const staged: unknown[][] = [];
  c.sources = {...sources(), defaultLayer: client('defaultLayer'), layoutShift: client('layoutShift'), osDetection: client('osDetection'), ble: client('ble'), holdTap: client('holdTap'), statusLed: client('statusLed')} as never;
  Object.assign(c.edit!.apply, {stage: (...x: unknown[]) => { staged.push(x.slice(0, 4)); }});
  const refused = refusal(c);
  const got = body(await runTool('get_settings', {parts: ['connection', 'device']}, c));
  assert.match(got.notes.connection, /layout_shift_map_us_to_jis/);
  // A Bluetooth profile given without usb: false.
  const r = await runTool('apply_settings', {connection: {endpoints: [{profile: 0, layer: 1}, {usb: true, maps: ['layout_shift_map_us_to_jis']}]}}, c);
  assert.equal(r.isError, undefined, r.content[0].text);
  assert.deepEqual(staged.map(x => [String(x[1]).split(':')[0], x[3]]), [['layer', 1], ['shift', 1]]);
  await refused('apply_settings', {connection: {endpoints: [{usb: true, maps: ['jis']}]}}, /maps: one of layout_shift_map_us_to_jis/);
  await refused('apply_settings', {connection: {endpoints: [{usb: true, layer: 9}]}}, /layer \(an index\): a whole number from 0 to 1/);
  await refused('apply_settings', {connection: {layers: []}}, /no setting named layers/);
  // The firmware keeps 31 bytes of a profile's name: 32 letters, or 11 Japanese characters (33 bytes), would fail when saving.
  await refused('apply_settings', {connection: {names: [{profile: 0, name: 'x'.repeat(32)}]}}, /1 to 31 bytes/);
  await refused('apply_settings', {connection: {names: [{profile: 0, name: 'あ'.repeat(11)}]}}, /1 to 31 bytes/);
  await refused('apply_settings', {connection: {names: [{profile: 0, name: ''}]}}, /1 to 31 bytes/);
  assert.equal((await runTool('apply_settings', {connection: {names: [{profile: 0, name: 'あ'.repeat(10)}]}}, c)).isError, undefined);
  // A field an entry must give: left out, it would be written as 0.
  await refused('apply_settings', {connection: {osLayers: [{os: 2}]}}, /osLayers: value: missing/);
  await refused('apply_settings', {connection: {overrides: [{profile: 0}]}}, /overrides: os: missing/);
  await refused('apply_settings', {timing: {tappingTermMs: 200}}, /timing: no setting named tappingTermMs/);
  await refused('apply_settings', {holdTaps: [{name: got.holdTaps?.[0]?.name ?? 'mod_tap', params: {holdTriggerKeyPositions: [1]}}]}, /no setting named holdTriggerKeyPositions/);
  const led = got.device.led;
  await refused('apply_settings', {device: {led: {batteryLow: led.batteryHigh}}}, /batteryCritical < batteryLow < batteryHigh/);
  await refused('apply_settings', {device: {led: {layerColors: [0xff0000]}}}, /layerColors: \d+ colours/);
  await refused('apply_settings', {device: {leds: {}}}, /device: no setting named leds/);
  await refused('apply_settings', {combos: {keys: [0, 1]}}, /combos: a list/);
});

test('tools: what get_settings gives can be sent back whole, and changes nothing it should not', async () => {
  const client = mocked(), {c} = editing();
  const staged: unknown[][] = [];
  c.sources = {...sources(), behaviors: [...behaviors, {id: 8, name: 'Runtime Macro', alias: '', metadata: []}], combo: client('combo'), macro: client('macro'), tapdance: client('tapdance'), holdTap: client('holdTap'),
    pointer: client('pointer'), encoder: client('encoder'), sensors: [0, 1], defaultLayer: client('defaultLayer'), layoutShift: client('layoutShift'), osDetection: client('osDetection'), ble: client('ble'),
    activity: client('activity'), statusLed: client('statusLed')} as never;
  const marked: string[] = [], sent: unknown[] = [];
  Object.assign(c.edit!.apply, {stage: (...x: unknown[]) => { if (JSON.stringify(x[2]) !== JSON.stringify(x[3])) staged.push(x.slice(0, 4)); }, turn: async () => {}, pointer: async (r: unknown[]) => { sent.push(...r); }, setDraft: () => {}, mark: (k: string) => { marked.push(k); }});
  c.snapshot = {...snapshot, keys: Array.from({length: 60}, () => ({}))} as never;
  const {notes: _notes, ...got} = body(await runTool('get_settings', {}, c));
  // Only this keymap's layers (ids 0 and 3) of the encoder's rows.
  assert.deepEqual(got.encoders[0].layers.map((l: {layer: number}) => l.layer), [0, 3]);
  assert.deepEqual(Object.keys(got.device.power), ['idleMs', 'sleepMs']);
  const r = await runTool('apply_settings', got, c);
  assert.equal(r.isError, undefined, r.content[0].text);
  assert.deepEqual(staged, []);
  // Nothing differs, so nothing is counted as a change to save.
  assert.deepEqual(marked, []);
  assert.deepEqual(sent, []);
  // One field of one processor: only that request, in one go.
  await runTool('apply_settings', {pointer: [{name: got.pointer[0].name, xInvert: !got.pointer[0].xInvert}]}, c);
  assert.equal(sent.length, 2);
  const {notes: _n, ...again} = body(await runTool('get_settings', {}, c));
  assert.deepEqual(again, got);
});

test('tools: one call reads each list from the keyboard once, and a failure names the request that got no answer', async () => {
  const handlers = mockSettings(), asked: string[] = [];
  let fail = '';
  const session = {find: (id: string) => (handlers[id] ? {index: 1} : undefined), subscribe: () => () => {}, custom: async (id: string, _c: unknown, r: Record<string, unknown>) => {
    const kind = Object.keys(r)[0]; asked.push(`${id}.${kind}${JSON.stringify(r[kind])}`);
    if (kind === fail) throw Error('通信がタイムアウトしました');
    return handlers[id](r);
  }};
  const client = (k: string) => settingsClient(session as never, k as never);
  const {c} = editing();
  c.sources = {...sources(), behaviors: [...behaviors, {id: 8, name: 'Runtime Macro', alias: '', metadata: []}], combo: client('combo'), macro: client('macro'), tapdance: client('tapdance'), holdTap: client('holdTap'), pointer: client('pointer')} as never;
  c.snapshot = {...snapshot, keys: Array.from({length: 60}, () => ({}))} as never;
  Object.assign(c.edit!.apply, {pointer: async () => {}});
  const {notes: _notes, ...got} = body(await runTool('get_settings', {}, c));
  asked.length = 0;
  const r = await runTool('apply_settings', got, c);
  assert.equal(r.isError, undefined, r.content[0].text);
  // Nothing differs, so nothing is written: every request is a read, and none is asked twice.
  assert.deepEqual(asked.filter((x, i) => asked.indexOf(x) !== i), []);
  fail = 'setTimeoutMs';
  const bad = await runTool('apply_settings', {timing: {comboMs: 77}}, c);
  // It stopped while writing: the AI is told that some of it may already be changed, and which request got no answer.
  assert.match(bad.content[0].text, /タイムアウト.* it stopped partway, so some of timing may already be changed: get_changes .*the last request to the keyboard: combo\.setTimeoutMs, request \d+ of this call/);
});

test('tools: a layer or a position that is not a whole number is refused, not read as 0', async () => {
  const {c, calls} = editing();
  const refused = refusal(c), trans = {type: 'trans'};
  await refused('set_keys', {keys: [{layer: 0, position: null, binding: trans}]}, /No key null: positions are whole numbers 0 to 1/);
  await refused('set_keys', {keys: [{layer: 0, position: 0.5, binding: trans}]}, /No key 0\.5/);
  await refused('set_keys', {keys: [{layer: null, position: 0, binding: trans}]}, /No layer null: layers are whole numbers 0 to 1/);
  await refused('set_keys', {keys: [{layer: '1', position: 0, binding: trans}]}, /No layer "1"/);
  await refused('set_keys', {keys: [null]}, /keys\[0\]: each key is/);
  await refused('remove_layer', {layer: null}, /No layer null/);
  await refused('remove_layer', {}, /No layer undefined/);
  await refused('rename_layer', {layer: null, name: 'x'}, /No layer null/);
  await refused('rename_layer', {layer: 0, name: 5}, /name: a text/);
  await refused('move_layer', {from: null, to: 1}, /whole numbers 0 to 1/);
  await refused('get_keymap', {layer: '0'}, /No layer "0"/);
  // Moving a layer to where it is changes nothing.
  assert.match((await runTool('move_layer', {from: 1, to: 1}, c)).content[0].text, /nothing was changed/);
  assert.deepEqual(calls, []);
  // null is how some clients leave a field out: the whole keymap.
  assert.equal(body(await runTool('get_keymap', {layer: null}, c)).layers.length, 2);
});

test('tools: set_keys says when it stopped partway; a new layer keeps its own name when the keyboard does not take the new one', async () => {
  const {c} = editing();
  c.edit!.apply.applyMany = async () => false;
  const r = await runTool('set_keys', {keys: [{layer: 0, position: 0, binding: {type: 'trans'}}]}, c);
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /Some of the keys may already be set: get_changes/);
  c.edit!.apply.renameLayer = async () => false;
  const made = body(await runTool('add_layer', {name: 'Mouse'}, c));
  assert.equal(made.name, '');
  assert.match(made.note, /did not take the name/);
});

test('tools: apply_settings refuses a part that is not one (it would be left out without a word)', async () => {
  const client = mocked(), {c} = editing();
  c.sources = {...sources(), combo: client('combo'), macro: client('macro'), tapdance: client('tapdance')} as never;
  const asked: string[] = []; c.edit!.apply.mark = (k: string) => { asked.push(k); };
  await refusal(c)('apply_settings', {timing: {comboMs: 51}, modules: {pointer: []}}, /no part named modules \(the parts are combos, macros, tapdances, timing, holdTaps, pointer, encoders, ballRatio, ballStraighten, sockets, connection, device\)/);
  assert.deepEqual(asked, []);
  // notes is what get_settings adds: sent back with the rest, it is left out.
  assert.equal((await runTool('apply_settings', {timing: {comboMs: 51}, notes: {timing: '…'}}, c)).isError, undefined);
  assert.deepEqual(asked, ['combo']);
});

test('tools: the limits are the firmware\'s and the screens\', so a value is not refused only when saving', async () => {
  const client = mocked(), {c} = editing();
  const pro = memoryStore([{key: 'hall_fade_ms', source: 0, value: 500}, {key: 'hall_delay_ms', source: 0, value: 1000}]);
  c.sources = {...sources(), combo: client('combo'), macro: client('macro'), pointer: client('pointer'), encoder: client('encoder'), sensors: [0], pro} as never;
  c.snapshot = {...snapshot, keys: Array.from({length: 6}, () => ({}))} as never;
  const staged: unknown[] = [], clicks: unknown[] = [];
  Object.assign(c.edit!.apply, {stage: (...x: unknown[]) => { staged.push(x[3]); }, clicks: (...x: unknown[]) => { clicks.push(x); }, turn: async () => {}, pointer: async () => {}});
  const refused = refusal(c), key = {type: 'key', usage: 4};
  // The encoder's sensitivity: the firmware takes 1 to 8.
  await refused('apply_settings', {encoders: [{sensor: 0, clicks: 9}]}, /clicks: a whole number from 1 to 8/);
  assert.equal((await runTool('apply_settings', {encoders: [{sensor: 0, clicks: 8}]}, c)).isError, undefined);
  // (The sensor, the value, and what the keyboard has: the same again would be nothing to save.)
  assert.deepEqual(clicks, [[0, 8, 1]]);
  // LisM Pro's fade: 0 to 3000.
  await refused('apply_settings', {device: {pro: [{key: 'hall_fade_ms', source: 0, value: 5000}]}}, /hall_fade_ms: a whole number from 0 to 3000/);
  assert.equal((await runTool('apply_settings', {device: {pro: [{key: 'hall_fade_ms', source: 0, value: 3000}]}}, c)).isError, undefined);
  assert.deepEqual(staged, [3000]);
  // A combo's name: 63 bytes in the firmware (22 Japanese characters are 66).
  await refused('apply_settings', {combos: [{keys: [0, 1], binding: key, name: 'あ'.repeat(22)}]}, /63 bytes/);
  await refused('apply_settings', {macros: [{name: 'm', steps: [{kind: 'delay', ms: 20000}]}]}, /0 to 10000/);
  await refused('apply_settings', {macros: [{name: 5, steps: []}]}, /macro 5: a name of/);
  const name = body(await runTool('get_settings', {parts: ['modules']}, c)).pointer[0].name;
  await refused('apply_settings', {pointer: [{name, tempLayerDeactivationDelayMs: 10}]}, /tempLayerDeactivationDelayMs: a whole number from 50 to 5000/);
  await refused('apply_settings', {pointer: [{name, tempLayerActivationDelayMs: 3000}]}, /tempLayerActivationDelayMs: a whole number from 0 to 2000/);
  // An entry must say which one and what: left out, it would be skipped, or written as nothing.
  await refused('apply_settings', {encoders: [{clicks: 2}]}, /encoders: sensor: missing/);
  await refused('apply_settings', {encoders: [{sensor: 0, layers: [{cw: null, ccw: null}]}]}, /layer: missing/);
  await refused('apply_settings', {holdTaps: [{name: 'x', params: 5}]}, /hold-tap|holdTaps/);
});

test('tools: the LED\'s level order is checked only for the levels the change touches', async () => {
  const client = mocked(), {c} = editing();
  const led = client('statusLed')!;
  // A keyboard whose charge levels are out of order: it must not stop every other LED setting from changing.
  const cur = (await led.call({get: {}})).value.current;
  await led.call({set: {config: {...cur, chargeLow: 90}, persist: false}});
  c.sources = {...sources(), statusLed: led} as never;
  Object.assign(c.edit!.apply, {setDraft: () => {}});
  const ok = await runTool('apply_settings', {device: {led: {brightness: 40, batteryLow: cur.batteryLow}}}, c);
  assert.equal(ok.isError, undefined, ok.content[0].text);
  assert.equal(body(await runTool('get_settings', {parts: ['device']}, c)).device.led.brightness, 40);
  const refused = refusal(c);
  await refused('apply_settings', {device: {led: {chargeHigh: 85}}}, /chargeCritical < chargeLow < chargeHigh \(now 5, 90, 85\)/);
  await refused('apply_settings', {device: {led: {batteryLow: 99}}}, /batteryCritical < batteryLow < batteryHigh/);
  assert.equal((await runTool('apply_settings', {device: {led: {chargeLow: 20}}}, c)).isError, undefined);
});

test('tools: calls to the keyboard run one at a time, in order, each with the screen as it is at its turn; what needs no keyboard answers at once', async () => {
  const handlers = mockSettings(), log: string[] = [];
  // A keyboard that takes a moment for each request, as over Bluetooth.
  const session = {find: (id: string) => (handlers[id] ? {index: 1} : undefined), subscribe: () => () => {}, custom: async (id: string, _c: unknown, r: Record<string, unknown>) => {
    await new Promise(x => setTimeout(x, 3));
    if ('setTimeoutMs' in r) log.push(`write ${(r.setTimeoutMs as {timeoutMs: number}).timeoutMs}`);
    return handlers[id](r);
  }};
  const {c} = editing();
  c.sources = {...sources(), combo: settingsClient(session as never, 'combo' as never), tapdance: settingsClient(session as never, 'tapdance' as never)} as never;
  const call = (n: number, tool: string, args: Record<string, unknown>) => runTool(tool, args, () => { log.push(`start ${n}`); return c; }).then(r => { log.push(`end ${n}`); return r; });
  const all = Promise.all([call(1, 'apply_settings', {timing: {comboMs: 61}}), call(2, 'apply_settings', {timing: {comboMs: 62}}), call(3, 'get_settings', {parts: ['timing']}), call(4, 'get_keyboard', {})]);
  const [a, b, read] = await all;
  assert.equal(a.isError ?? b.isError ?? read.isError, undefined);
  // Each began after the one before had ended, and wrote within its own turn.
  assert.deepEqual(log.filter(x => !x.endsWith(' 4')), ['start 1', 'write 61', 'end 1', 'start 2', 'write 62', 'end 2', 'start 3', 'end 3']);
  // get_keyboard (4) did not wait its turn: answered before the first of the others had ended.
  assert.ok(log.indexOf('end 4') < log.indexOf('end 1'), log.join());
});

test('tools: a call that is no longer wanted when its turn comes is not run', async () => {
  const {c, calls} = editing();
  // The connection it came through has gone (「AI とつなぐ」 turned off): lib/ai-link refuses the context.
  const gone = () => { throw Error('closed'); };
  const r = await runTool('set_keys', {keys: [{layer: 0, position: 0, binding: {type: 'trans'}}]}, gone);
  assert.deepEqual([r.isError, r.content[0].text], [true, 'Not run: closed']);
  assert.equal((await runTool('get_keyboard', {}, gone)).isError, true);
  assert.deepEqual(calls, []);
  // The next call is not held back by it.
  assert.equal((await runTool('rename_layer', {layer: 0, name: 'B'}, c)).isError, undefined);
});

/**
 * A keyboard that has every part (all the settings modules and a socket). `stores`: also LisM Pro's settings, the ball's
 * ratio and the radio (read like the real ones, a moment each: only where a test needs them). `lacking`: parts taken away.
 */
function whole(stores = false, lacking: string[] = []) {
  const client = mocked(), {c, calls} = editing();
  const pro = memoryStore([{key: 'battery_type', source: 0, value: 0}, {key: 'hall_delay_ms', source: 0, value: 1000}, {key: 'hall_fade_ms', source: 0, value: 500}, {key: 'hall_color', source: 0, value: 0xff0000}]);
  const all: Record<string, unknown> = {combo: client('combo'), macro: client('macro'), tapdance: client('tapdance'), holdTap: client('holdTap'), pointer: client('pointer'), encoder: client('encoder'),
    defaultLayer: client('defaultLayer'), layoutShift: client('layoutShift'), osDetection: client('osDetection'), ble: client('ble'), activity: client('activity'), statusLed: client('statusLed'), pro,
    paw: memoryStore([{key: 'y_percent', source: 0, value: 100}]), straighten: memoryStore([{key: 'central', source: 0, value: 0}]), radio: memoryStore([{key: 'tx_power_dbm', source: 0, value: 8}, {key: 'name', source: 0, value: ''}]), sockets: [{slot: 'left-socket', savedType: 'trackball'}]};
  for (const k of [...lacking, ...(stores ? [] : ['pro', 'paw', 'straighten', 'radio'])]) all[k] = null;
  c.sources = {...sources(), behaviors: [...behaviors, {id: 8, name: 'Runtime Macro', alias: '', metadata: []}], sensors: [0, 1], ...all} as never;
  c.snapshot = {...snapshot, keys: Array.from({length: 60}, () => ({}))} as never;
  const written: unknown[] = [];
  const note = (what: string) => (...x: unknown[]) => { written.push([what, ...x]); };
  Object.assign(c.edit!.apply, {stage: (...x: unknown[]) => { if (JSON.stringify(x[2]) !== JSON.stringify(x[3])) written.push(['stage', x[1]]); }, turn: async (...x: unknown[]) => { written.push(['turn', ...x]); },
    pointer: async (r: unknown[]) => { written.push(...r); }, setDraft: note('draft'), mark: note('mark'), clicks: note('clicks'), pickModule: note('pick')});
  Object.assign(c.edit!, {moduleTypes: ['trackball', 'switch']});
  return {c, calls, written};
}
const KEY = {type: 'key', usage: 4};
const combo = (x: object) => ({combos: [{keys: [0, 1], binding: KEY, ...x}]});
const pointer = (x: object) => ({pointer: [{name: 'central', ...x}]});
const hold = (x: object) => ({holdTaps: [{name: 'mod_tap', params: x}]});
const pro = (key: string, value: unknown) => ({device: {pro: [{key, source: 0, value}]}});
const led = (x: object) => ({device: {led: x}});
const turn = (x: object) => ({encoders: [{sensor: 0, layers: [{layer: 0, cw: KEY, ccw: KEY, ...x}]}]});

test('tools: every number has its limits — the value just outside is refused, the one just inside is taken', async () => {
  // [the name in the answer, the change, the least, the most, other values taken, whether the ends themselves can be tried alone]
  const limits: [string, (v: number) => Record<string, unknown>, number, number, number[]?, boolean?][] = [
    ['timing.comboMs', v => ({timing: {comboMs: v}}), 10, 200], ['timing.tapMs', v => ({timing: {tapMs: v}}), 50, 600],
    ['combos[0].timeoutMs', v => combo({timeoutMs: v}), 0, 2000], ['combos[0].requirePriorIdleMs', v => combo({requirePriorIdleMs: v}), 0, 2000],
    ['combos[0].slowRelease', v => combo({slowRelease: v}), 0, 2], ['combos[0].layerMask', v => combo({layerMask: v}), 0, 0xffffffff],
    ['holdTaps "mod_tap".tappingTermMs', v => hold({tappingTermMs: v}), 50, 2000], ['holdTaps "mod_tap".quickTapMs', v => hold({quickTapMs: v}), 0, 2000, [-1]],
    ['holdTaps "mod_tap".requirePriorIdleMs', v => hold({requirePriorIdleMs: v}), 0, 2000, [-1]], ['holdTaps "mod_tap".flavor', v => hold({flavor: v}), 0, 3],
    ['pointer "central".scaleMultiplier', v => pointer({scaleMultiplier: v}), 1, 10000], ['pointer "central".scaleDivisor', v => pointer({scaleDivisor: v}), 1, 10000],
    ['pointer "central".axisSnapMode', v => pointer({axisSnapMode: v}), 0, 2], ['pointer "central".activeLayers', v => pointer({activeLayers: v}), 0, 0xffffffff],
    ['pointer "central".tempLayerActivationDelayMs', v => pointer({tempLayerActivationDelayMs: v}), 0, 2000], ['pointer "central".tempLayerDeactivationDelayMs', v => pointer({tempLayerDeactivationDelayMs: v}), 50, 5000],
    ['encoder 0.clicks', v => ({encoders: [{sensor: 0, clicks: v}]}), 1, 8],
    ['encoder 0.tapMs', v => turn({cw: {...KEY, tapMs: v}}), 0, 1000], ['encoder 0.tapMs', v => turn({ccw: {...KEY, tapMs: v}}), 0, 1000],
    ['ballStraighten.value', v => ({ballStraighten: [{name: 'central', value: v}]}), 0, 100], ['pointer "central".rotationDegrees', v => pointer({rotationDegrees: v}), -180, 180, [270]],
    ['ballRatio.value', v => ({ballRatio: [{source: 0, value: v}]}), 17, 600],
    ['connection.osLayers: os', v => ({connection: {osLayers: [{os: v, value: -1}]}}), 0, 5], ['connection.osLayers: value (a layer index)', v => ({connection: {osLayers: [{os: 1, value: v}]}}), 0, 1, [-1]],
    ['connection.overrides: os', v => ({connection: {overrides: [{profile: 0, os: v}]}}), 0, 6], ['connection.endpoints: layer (an index)', v => ({connection: {endpoints: [{usb: true, layer: v}]}}), 0, 1, [-1, -2]],
    ['device.pro hall_delay_ms', v => pro('hall_delay_ms', v), 200, 10000], ['device.pro hall_fade_ms', v => pro('hall_fade_ms', v), 0, 3000], ['device.pro hall_color', v => pro('hall_color', v), 0, 0xffffff],
    ['device.power.idleMs', v => ({device: {power: {idleMs: v, sleepMs: 0}}}), 5000, 3600000], ['device.power.sleepMs', v => ({device: {power: {idleMs: 5000, sleepMs: v}}}), 0, 86400000],
    ...['batteryColorHigh', 'batteryColorMedium', 'batteryColorLow', 'batteryColorCritical', 'connColorConnected', 'connColorAdvertising', 'connColorDisconnected', 'connColorUsb', 'chargeColor', 'chargeColorHigh',
      'chargeColorMedium', 'chargeColorLow', 'chargeColorCritical', 'capsColor', 'studioColor', 'chargeFullColor'].map((k): [string, (v: number) => Record<string, unknown>, number, number] => [`device.led.${k}`, v => led({[k]: v}), 0, 0xffffff]),
    ['device.led.brightness', v => led({brightness: v}), 1, 100], ['device.led.steadyBrightness', v => led({steadyBrightness: v}), 1, 100],
    // The levels are also kept in order (とても少ない < 少ない < 多い), so an end alone is not a change that can be made.
    ...['batteryHigh', 'batteryLow', 'batteryCritical', 'chargeHigh', 'chargeLow', 'chargeCritical'].map((k): [string, (v: number) => Record<string, unknown>, number, number, number[], boolean] => [`device.led.${k}`, v => led({[k]: v}), 0, 100, [], false]),
    ['device.led.chargeMode', v => led({chargeMode: v}), 0, 2], ['device.led.layerMode', v => led({layerMode: v}), 0, 3],
    ['device.led.showMs', v => led({showMs: v}), 500, 5000], ['device.led.connShowMs', v => led({connShowMs: v}), 500, 5000],
    ['device.led.layerShowMs', v => led({layerShowMs: v}), 50, 2000], ['device.led.criticalMs', v => led({criticalMs: v}), 50, 2000],
    ['device.led.criticalBlinks', v => led({criticalBlinks: v}), 1, 10], ['device.led.criticalRepeatMin', v => led({criticalRepeatMin: v}), 0, 1440],
  ];
  // Every setting of the LED that is a number is in the table (one added to the firmware later has to be given its limits here).
  const {c: first} = whole();
  const ledNow = body(await runTool('get_settings', {parts: ['device']}, first)).device.led as Record<string, unknown>;
  assert.deepEqual(Object.keys(ledNow).filter(k => typeof ledNow[k] === 'number').sort(), limits.flatMap(l => (l[0].startsWith('device.led.') ? [l[0].slice(11)] : [])).sort());
  for (const [name, change, least, most, also = [], ends = true] of limits) {
    const stores = /^(device\.pro|ball)/.test(name);
    let below = least - 1; while (also.includes(below)) below--;
    for (const v of [below, most + 1, least + 0.5]) {
      const {c, calls, written} = whole(stores), r = await runTool('apply_settings', change(v), c), what = `${name} = ${v}: ${r.content[0].text}`;
      assert.equal(r.isError, true, what);
      assert.ok(r.content[0].text.includes(`Nothing was changed: `) && r.content[0].text.includes(`${name}: a whole number from ${least} to ${most}`) && r.content[0].text.includes(`not ${v}.`), what);
      assert.deepEqual([calls, written], [[], []], what);
    }
    if (ends) for (const v of [least, most, ...also]) {
      const {c} = whole(stores), r = await runTool('apply_settings', change(v), c);
      assert.equal(r.isError, undefined, `${name} = ${v}: ${r.content[0].text}`);
    }
  }
});

test('tools: apply_settings refuses what is not a setting, what is missing and what is not one of the choices — and writes nothing', async () => {
  const many = (n: number, x: (i: number) => object) => Array.from({length: n}, (_, i) => x(i));
  // [the change, what the answer says, the stores (LisM Pro, the ball's ratio, the radio) are needed]
  const cases: [Record<string, unknown>, RegExp, boolean?][] = [
    // A name that is not a setting of the part: it would be left out without a word.
    [combo({foo: 1}), /combos\[0\]: no setting named foo/], [{macros: [{name: 'm', steps: [], foo: 1}]}, /macro "m": no setting named foo/],
    [{tapdances: [{name: 't', taps: [], foo: 1}]}, /tap dance "t": no setting named foo/], [{timing: {foo: 1}}, /timing: no setting named foo/],
    [{holdTaps: [{name: 'mod_tap', foo: 1}]}, /holdTaps "mod_tap": no setting named foo/], [hold({foo: 1}), /holdTaps "mod_tap"\.params: no setting named foo/],
    [pointer({foo: 1}), /pointer "central": foo cannot be changed here/], [pointer({xyToScrollEnabled: true}), /xyToScrollEnabled cannot be changed here/],
    [{encoders: [{sensor: 0, foo: 1}]}, /encoder 0: no setting named foo/], [turn({foo: 1}), /encoder 0: a layer's turn: no setting named foo/],
    [{ballRatio: [{source: 0, value: 100, foo: 1}]}, /ballRatio: no setting named foo/, true], [{sockets: [{slot: 'left-socket', type: 'trackball', foo: 1}]}, /sockets: no setting named foo/],
    [{connection: {foo: 1}}, /connection: no setting named foo/], [{connection: {radio: {foo: 1}}}, /connection\.radio: no setting named foo/, true],
    [{connection: {endpoints: [{usb: true, foo: 1}]}}, /connection\.endpoints: no setting named foo/], [{connection: {osLayers: [{os: 1, value: -1, foo: 1}]}}, /connection\.osLayers: no setting named foo/],
    [{connection: {overrides: [{profile: 0, os: 0, foo: 1}]}}, /connection\.overrides: no setting named foo/], [{connection: {names: [{profile: 0, name: 'x', foo: 1}]}}, /connection\.names: no setting named foo/],
    [{device: {foo: {}}}, /device: no setting named foo/], [{device: {power: {idleMs: 5000, foo: 1}}}, /device\.power: no setting named foo/], [led({foo: 1}), /device\.led\.foo: no such setting/],
    [pro('nope', 1), /device\.pro: no setting "nope" on source 0/, true], [{device: {pro: [{key: 'hall_fade_ms', source: 1, value: 1}]}}, /no setting "hall_fade_ms" on source 1/, true],
    // What an entry must say.
    [{ballStraighten: [{name: 'central', value: 60, foo: 1}]}, /ballStraighten: no setting named foo/, true], [{ballStraighten: [{value: 60}]}, /ballStraighten: name: missing/, true], [{ballStraighten: [{name: 'central'}]}, /ballStraighten: value: missing/, true],
    [{ballStraighten: [{name: 'periph', value: 60}]}, /ballStraighten: name: one of central, not "?periph/, true],
    [{ballRatio: [{value: 100}]}, /ballRatio: source: missing/, true], [{ballRatio: [{source: 0}]}, /ballRatio: value: missing/, true],
    [{sockets: [{type: 'trackball'}]}, /sockets: slot: missing/], [{sockets: [{slot: 'left-socket'}]}, /sockets: type: missing/],
    [{combos: [{keys: [0, 1]}]}, /Each combo needs keys \(2 or more positions\) and binding/], [{combos: [{keys: [0], binding: KEY}]}, /Each combo needs keys/],
    // One of the choices.
    [pointer({tempLayerLayer: 2}), /tempLayerLayer \(a layer id\): one of 0, 3, not 2/],
    [turn({layer: 1}), /encoder 0: layer \(a layer id\): one of 0, 3, not 1/], [{encoders: [{sensor: 7, clicks: 2}]}, /encoders: sensor: one of 0, 1, not 7/],
    [{ballRatio: [{source: 9, value: 100}]}, /ballRatio: source: one of 0, not 9/, true], [{sockets: [{slot: 'nope', type: 'trackball'}]}, /sockets: slot: one of left-socket, not "nope"/],
    [{sockets: [{slot: 'left-socket', type: 'nope'}]}, /socket left-socket: type: one of trackball, switch, not "nope"/], [{connection: {priority: 2}}, /connection\.priority: one of 0, 1, not 2/],
    [{connection: {radio: {txPowerDbm: 5}}}, /connection\.radio\.txPowerDbm: one of 8, 4, 0, -4, -8, not 5/, true], [pro('battery_type', 2), /device\.pro battery_type: one of 0, 1, not 2/, true],
    // true or false.
    [combo({enabled: 'yes'}), /combos\[0\]\.enabled: true or false, not "yes"/], [hold({retroTap: 1}), /holdTaps "mod_tap"\.retroTap: true or false, not 1/],
    [hold({holdWhileUndecided: 1}), /holdWhileUndecided: true or false/], [hold({holdWhileUndecidedLinger: 1}), /holdWhileUndecidedLinger: true or false/], [hold({holdTriggerOnRelease: 1}), /holdTriggerOnRelease: true or false/],
    [pointer({xInvert: 1}), /pointer "central"\.xInvert: true or false, not 1/], [pointer({yInvert: 1}), /yInvert: true or false/], [pointer({tempLayerEnabled: 1}), /tempLayerEnabled: true or false/], [pointer({xySwapEnabled: 1}), /xySwapEnabled: true or false/],
    [led({connShowUsb: 1}), /device\.led\.connShowUsb: true or false/], [led({layerPeripheral: 'no'}), /device\.led\.layerPeripheral: true or false/], [led({connProfileBlinks: 0}), /device\.led\.connProfileBlinks: true or false/],
    // What does not fit, or is not there.
    [combo({keys: [0, 0]}), /combos\[0\]: the same key twice/], [combo({keys: [0, 1, 2, 3, 4]}), /at most 4 keys pressed together/], [combo({keys: [0, 60]}), /key positions are 0 to 59/],
    [{combos: many(17, i => ({keys: [i, i + 20], binding: KEY}))}, /room for 16 combos, not 17/], [combo({name: 'x'.repeat(33)}), /combos\[0\]\.name: up to 32 characters/],
    [{tapdances: many(16, i => ({name: `t${i}`, taps: [KEY]}))}, /room for 16 tap dances \(it has 1\), so 16 more do not fit/], [{tapdances: [{name: 'あ'.repeat(9), taps: [KEY]}]}, /tap dance "あ+": a name of 1 to 23 bytes/],
    [{tapdances: [{name: '', taps: [KEY]}]}, /tap dance "": a name of 1 to 23 bytes/], [{tapdances: [{name: 't', taps: [KEY, KEY, KEY, KEY]}]}, /tap dance "t": taps is a list of up to 3/],
    [{macros: many(8, i => ({name: `m${i}`, steps: []}))}, /room for 8 macros \(it has 1\), so 8 more do not fit/], [{macros: [{name: 'あ'.repeat(9), steps: []}]}, /a name of 1 to 24 bytes/],
    [{macros: [{name: 'm', steps: [{kind: 'hold', binding: KEY}]}]}, /macro "m": each step is/], [{macros: [{name: 'm', steps: [{kind: 'tap'}]}]}, /macro "m": each step is/],
    [combo({binding: {type: 'macro', macro: 'nope'}}), /No macro named "nope"/],
    [{connection: {endpoints: [{usb: false, profile: 9, layer: 0}]}}, /connection\.endpoints: no connection \{"usb":false,"profile":9\}/], [{connection: {endpoints: [{usb: true, maps: 'x'}]}}, /maps is a list of map names/],
    [{connection: {endpoints: [{usb: true, maps: ['nope']}]}}, /connection\.endpoints: maps: one of .*not "nope"/], [{connection: {osLayers: [{os: 9, value: -1}]}}, /this firmware has no layer setting for os 9/],
    [{connection: {overrides: [{profile: 9, os: 0}]}}, /connection\.overrides: no Bluetooth profile 9/], [{connection: {names: [{profile: 0, name: ''}]}}, /connection\.names: a name of 1 to 31 bytes/],
    [{connection: {radio: {name: 'x'.repeat(17)}}}, /connection\.radio\.name: up to 16 bytes/, true], [{connection: {radio: {name: 5}}}, /connection\.radio\.name: up to 16 bytes/, true],
    [pro('hall_delay_ms', 'x'), /device\.pro hall_delay_ms: a number, as read/, true],
    [{device: {power: {idleMs: 60000, sleepMs: 60000}}}, /sleepMs must be longer than idleMs/], [{device: {power: {idleMs: 60000, sleepMs: 5000}}}, /sleepMs must be longer than idleMs/],
    [led({layerColors: 5}), /device\.led\.layerColors: a list of colours/], [led({layerColors: [0, 0, 0, 0, 0, 0, 0, 0x1000000]}), /device\.led\.layerColors: a list of colours/],
    [led({layerColors: [0, 0]}), /device\.led\.layerColors: 8 colours, one for each layer place/],
    // The wrong shape.
    [{combos: {}}, /combos: a list/], [{macros: 5}, /macros: a list of entries/], [{pointer: [5]}, /pointer: a list of entries/], [{timing: 5}, /timing: an object/], [{device: []}, /device: an object/],
    [{macros: [{name: 'm', steps: 5}]}, /macro "m": steps is a list of steps/], [{macros: [{name: 'm', steps: [5]}]}, /macro "m": steps is a list of steps/], [{tapdances: [{name: 't', taps: 5}]}, /tap dance "t": taps is a list of up to 3/],
    [{macros: [{name: 'm', steps: [{kind: 'text'}]}]}, /macro "m": a text step is/], [{encoders: [{sensor: 0, layers: 5}]}, /encoders: layers is a list of/], [{encoders: [{sensor: 0, layers: [5]}]}, /encoders: layers is a list of/],
    [{connection: {osLayers: 5}}, /connection\.osLayers: a list/], [{connection: {endpoints: {}}}, /connection\.endpoints: a list/], [{connection: {overrides: 5}}, /connection\.overrides: a list/], [{connection: {names: 5}}, /connection\.names: a list/],
    [{holdTaps: [{name: 'mod_tap', params: 5}]}, /holdTaps "mod_tap": params is an object/], [{holdTaps: [{name: 'nope'}]}, /No hold-tap named "nope": the keyboard has mod_tap, layer_tap/],
    [{pointer: [{name: 'nope'}]}, /No pointer named "nope": the keyboard has central, periph, scrl_c, scrl_p/],
  ];
  for (const [change, why, stores] of cases) {
    const {c, calls, written} = whole(!!stores), r = await runTool('apply_settings', change, c), what = `${JSON.stringify(change).slice(0, 160)} → ${r.content[0].text}`;
    assert.equal(r.isError, true, what);
    assert.match(r.content[0].text, why, what);
    assert.deepEqual([calls, written], [[], []], what);
    // …and the keyboard has what it had.
    if (!stores) assert.deepEqual(body(await runTool('get_settings', {}, c)), body(await runTool('get_settings', {}, whole().c)), what);
  }
});

test('tools: a part this firmware does not have is refused by name, not skipped', async () => {
  // [what the keyboard lacks, the change, what the answer says]
  const cases: [string[], Record<string, unknown>, RegExp, boolean?][] = [
    [['combo'], combo({}), /combos: this firmware has no runtime combos/], [['macro'], {macros: [{name: 'm', steps: []}]}, /macros: this firmware has no runtime macros/],
    [['tapdance'], {tapdances: [{name: 't', taps: [KEY]}]}, /tapdances: this firmware has no runtime tap dances/], [['holdTap'], hold({flavor: 1}), /holdTaps: this firmware cannot change hold-tap timing/],
    [['pointer'], pointer({xInvert: true}), /pointer: this firmware has no pointer settings/], [['activity'], {device: {power: {idleMs: 60000}}}, /device\.power: this firmware has no power saving settings/],
    [['combo'], {timing: {comboMs: 60}}, /timing\.comboMs: this keyboard's firmware does not have it/], [['tapdance'], {timing: {tapMs: 300}}, /timing\.tapMs: this keyboard's firmware does not have it/],
    [['encoder'], {encoders: [{sensor: 0, clicks: 2}]}, /encoders: this keyboard's firmware does not have it/], [['straighten'], {ballStraighten: [{name: 'central', value: 60}]}, /ballStraighten: this keyboard's firmware does not have it/, true], [['paw'], {ballRatio: [{source: 0, value: 100}]}, /ballRatio: this keyboard's firmware does not have it/, true],
    [['sockets'], {sockets: [{slot: 'left-socket', type: 'switch'}]}, /sockets: this keyboard's firmware does not have it/], [['statusLed'], led({brightness: 50}), /device\.led: this keyboard's firmware does not have it/],
    [['pro'], pro('hall_fade_ms', 100), /device\.pro: this keyboard's firmware does not have it/, true], [['osDetection'], {connection: {endpoints: [{usb: true, layer: -2}]}}, /layer -2 \(the OS's layer\) needs OS detection/],
    [['defaultLayer'], {connection: {endpoints: [{usb: true, layer: 0}]}}, /connection\.endpoints: layer: this keyboard's firmware does not have it/],
    [['layoutShift'], {connection: {endpoints: [{usb: true, maps: []}]}}, /connection\.endpoints: maps: this keyboard's firmware does not have it/],
    [['ble'], {connection: {priority: 1}}, /connection\.priority: this keyboard's firmware does not have it/], [['radio'], {connection: {radio: {txPowerDbm: 4}}}, /connection\.radio: this keyboard's firmware does not have it/, true],
  ];
  for (const [lacking, change, why, stores] of cases) {
    const {c, calls, written} = whole(!!stores, lacking), r = await runTool('apply_settings', change, c), what = `without ${lacking}: ${JSON.stringify(change)} → ${r.content[0].text}`;
    assert.equal(r.isError, true, what);
    assert.match(r.content[0].text, why, what);
    assert.deepEqual([calls, written], [[], []], what);
  }
  // A firmware from before the ball's direction and the encoder's sensitivity: those two are refused, the rest is taken.
  const {c, written} = whole();
  const strip = (client: {call: (r: never) => Promise<{value: Record<string, unknown>}>}, fix: (v: Record<string, unknown>) => void) => {
    const call = client.call.bind(client);
    client.call = (async (r: never) => { const x = await call(r); fix(x.value); return x; }) as never;
  };
  strip(c.sources!.pointer as never, v => { const p = v.processor as Record<string, unknown> | undefined; if (p) { delete p.rotationDegrees; delete p.xySwapEnabled; } });
  strip(c.sources!.encoder as never, v => { for (const x of (v.sensors ?? []) as Record<string, unknown>[]) delete x.clicks; });
  const refused = refusal(c);
  await refused('apply_settings', pointer({rotationDegrees: 90}), /pointer "central"\.rotationDegrees: this firmware does not have it/);
  await refused('apply_settings', pointer({xySwapEnabled: true}), /pointer "central"\.xySwapEnabled: this firmware does not have it/);
  await refused('apply_settings', {encoders: [{sensor: 0, clicks: 2}]}, /encoder 0\.clicks: this firmware cannot change it/);
  assert.deepEqual(written, []);
  assert.equal((await runTool('apply_settings', pointer({xInvert: true}), c)).isError, undefined);
});

test('tools: each tool says why it cannot run (locked, not read yet, not connected, the sample keyboard), and when the keyboard did not take a change', async () => {
  const text = async (name: string, args: Record<string, unknown>, c: ToolContext) => { const r = await runTool(name, args, c); assert.equal(r.isError, true, `${name}: ${r.content[0].text}`); return r.content[0].text; };
  const set = {keys: [{layer: 0, position: 0, binding: {type: 'trans'}}]};
  const reads: [string, Record<string, unknown>][] = [['get_keymap', {}], ['list_behaviors', {}], ['get_settings', {}], ['get_changes', {}]];
  const writes: [string, Record<string, unknown>][] = [['set_keys', set], ['add_layer', {}], ['remove_layer', {layer: 1}], ['move_layer', {from: 0, to: 1}], ['rename_layer', {layer: 0, name: 'x'}],
    ['apply_settings', {timing: {comboMs: 60}}], ['discard_changes', {}]];
  for (const [name, args] of [...reads, ...writes]) {
    assert.match(await text(name, args, ctx({})), /^The keyboard is locked\. Ask the user to unlock/, name);
    assert.match(await text(name, args, ctx({state: 'ready'})), /has not read its keymap yet/, name);
    assert.match(await text(name, args, ctx({snapshot: null})), /^No keyboard is connected in Keeb Studio/, name);
  }
  for (const name of ['list_layers', 'get_key_positions', 'get_keyboard']) {
    const r = await runTool(name, {}, ctx({snapshot: null}));
    if (name === 'get_keyboard') assert.equal(body(r).connected, false); else assert.match(r.content[0].text, /^No keyboard is connected in Keeb Studio/, name);
  }
  // The sample keyboard: nothing is changed, and its keymap is not read.
  for (const [name, args] of writes) assert.match(await text(name, args, {...editing().c, demo: true}), /sample keyboard: it cannot be changed/, name);
  // (What is not saved: there is nothing to list on a keyboard that cannot be changed.)
  for (const [name, args] of reads) assert.match(await text(name, args, ctx({demo: true})), name === 'get_changes' ? /sample keyboard: it cannot be changed/ : /sample keyboard: these tools read only its layers/, name);

  // The editor did not take the change (it shows why on the screen): the AI is told, not answered as done.
  const {c, calls} = editing();
  assert.match(await text('set_keys', {keys: []}, c), /keys: give at least one key/);
  assert.equal(await text('apply_settings', {combos: 5}, c), 'combos: a list.');
  c.edit!.apply.addLayer = (async () => null) as never;
  assert.equal(await text('add_layer', {name: 'x'}, c), 'The keyboard did not add a layer (Keeb Studio shows why): it may have no room for another one. list_layers shows the layers it has now.');
  c.edit!.removeLayer = (async () => false) as never;
  assert.match(await text('remove_layer', {layer: 1}, c), /The keyboard did not remove the layer/);
  c.edit!.apply.moveLayer = (async () => false) as never;
  assert.match(await text('move_layer', {from: 0, to: 1}, c), /The keyboard did not move the layer/);
  c.edit!.apply.renameLayer = (async () => false) as never;
  assert.match(await text('rename_layer', {layer: 0, name: 'x'}, c), /The keyboard did not rename the layer/);
  assert.deepEqual(calls, []);
  const one = editing();
  one.c.sources = {...sources(), layers: sources().layers.slice(0, 1)} as never;
  assert.match(await text('remove_layer', {layer: 0}, one.c), /The keyboard needs at least one layer/);
  assert.deepEqual(one.calls, []);
});

test('tools: a name for a Bluetooth profile is kept for a registered one (also one with no name yet); for one with no device it is refused', async () => {
  const {c, written} = whole();
  // Profile 0 has a device (and a name): renamed, with nothing to add.
  const named = await runTool('apply_settings', {connection: {names: [{profile: 0, name: 'Mac'}]}}, c);
  assert.equal(named.isError, undefined, named.content[0].text);
  assert.equal(named.content[0].text.includes('\n'), false, named.content[0].text);
  assert.deepEqual(written, [['stage', 'name:0']]);
  // Profile 1 has a device and no name (get_settings does not list it): named all the same.
  await c.sources!.ble!.call({setProfileName: {index: 1, name: ''}});
  assert.deepEqual(body(await runTool('get_settings', {parts: ['connection']}, c)).connection.names.map((n: {profile: number}) => n.profile), [0]);
  written.length = 0;
  const unnamed = await runTool('apply_settings', {connection: {names: [{profile: 1, name: 'Tablet'}]}}, c);
  assert.equal(unnamed.isError, undefined, unnamed.content[0].text);
  assert.equal(unnamed.content[0].text.includes('\n'), false, unnamed.content[0].text);
  assert.deepEqual(written, [['stage', 'name:1']]);
  // Profile 4 has no device: it would be skipped, so it is refused, with the ones that can be named.
  written.length = 0;
  const open = await runTool('apply_settings', {connection: {names: [{profile: 0, name: 'Mac'}, {profile: 4, name: 'Later'}]}}, c);
  assert.equal(open.isError, true);
  assert.equal(open.content[0].text, 'Nothing was changed: connection.names: profile 4 has no device registered, so there is no name to set (registered: profile 0, 1; the user pairs devices).');
  assert.deepEqual(written, []);
});
