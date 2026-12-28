import {test} from 'node:test';
import assert from 'node:assert/strict';
import {definition, keyboard, screen, type Keyboard, type Screen} from './screen.ts';
import {history} from '../src/lib/history.ts';

/*
 * What waits for 「キーボードに保存」, over several calls: the AI's tools on the app's real state (test/screen.ts).
 * One call alone is checked in ai-mcp.test.ts; here, what the next call reads, what 保存 writes and what 破棄 leaves.
 */
const A = {type: 'key', usage: 4, usagePage: 'keyboard'}, B = {type: 'key', usage: 5, usagePage: 'keyboard'};
/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = {name: string; change: object; back: object; read: (s: any) => unknown; to: unknown; line: string; kept?: boolean};
/** One setting of each kind: how the AI changes it and puts it back, where get_settings shows it, and the save bar's line for it. */
const ROWS: Row[] = [
  // Kept on the screen until the save (their firmware modules save every write at once).
  {name: 'power saving', change: {device: {power: {idleMs: 360000}}}, back: {device: {power: {idleMs: 300000}}}, read: s => s.device.power.idleMs, to: 360000, line: '省電力の変更', kept: true},
  {name: 'a connection\'s layer', change: {connection: {endpoints: [{usb: true, layer: 1}]}}, back: {connection: {endpoints: [{usb: true, layer: -1}]}}, read: s => s.connection.endpoints[0].layer, to: 1, line: '接続の設定の変更', kept: true},
  {name: 'an OS\'s layer', change: {connection: {osLayers: [{os: 2, value: 2}]}}, back: {connection: {osLayers: [{os: 2, value: -1}]}}, read: s => s.connection.osLayers.find((o: any) => o.os === 2).value, to: 2, line: '接続の設定の変更', kept: true},
  {name: 'a connection\'s layout shift', change: {connection: {endpoints: [{usb: false, profile: 0, maps: ['layout_shift_map_us_to_jis']}]}}, back: {connection: {endpoints: [{usb: false, profile: 0, maps: []}]}}, read: s => s.connection.endpoints[1].maps, to: ['layout_shift_map_us_to_jis'], line: '接続の設定の変更', kept: true},
  {name: 'a profile\'s OS', change: {connection: {overrides: [{profile: 0, os: 3}]}}, back: {connection: {overrides: [{profile: 0, os: 0}]}}, read: s => s.connection.overrides[0].os, to: 3, line: '接続の設定の変更', kept: true},
  {name: 'a profile\'s name', change: {connection: {names: [{profile: 1, name: 'タブレット'}]}}, back: {connection: {names: [{profile: 1, name: 'iPad'}]}}, read: s => s.connection.names.find((n: any) => n.profile === 1).name, to: 'タブレット', line: '接続の設定の変更', kept: true},
  {name: 'USB or BLE first', change: {connection: {priority: 1}}, back: {connection: {priority: 0}}, read: s => s.connection.priority, to: 1, line: '接続の設定の変更', kept: true},
  {name: 'the radio\'s power', change: {connection: {radio: {txPowerDbm: 0}}}, back: {connection: {radio: {txPowerDbm: 8}}}, read: s => s.connection.radio.txPowerDbm, to: 0, line: '本体の設定の変更', kept: true},
  {name: 'the Bluetooth name', change: {connection: {radio: {name: 'My LisM'}}}, back: {connection: {radio: {name: ''}}}, read: s => s.connection.radio.name, to: 'My LisM', line: '本体の設定の変更', kept: true},
  {name: 'a LisM Pro setting', change: {device: {pro: [{key: 'hall_delay_ms', source: 0, value: 2000}]}}, back: {device: {pro: [{key: 'hall_delay_ms', source: 0, value: 1000}]}}, read: s => s.device.pro[0].value, to: 2000, line: '本体の設定の変更', kept: true},
  {name: 'an encoder\'s turn', change: {encoders: [{sensor: 0, layers: [{layer: 1, cw: A, ccw: B}]}]}, back: {encoders: [{sensor: 0, layers: [{layer: 1, cw: null, ccw: null}]}]}, read: s => s.encoders[0].layers[1].cw?.usage ?? null, to: 4, line: 'エンコーダーを回したときの動作（2 か所）', kept: true},
  {name: 'an encoder\'s sensitivity', change: {encoders: [{sensor: 1, clicks: 2}]}, back: {encoders: [{sensor: 1, clicks: 1}]}, read: s => s.encoders[1].clicks, to: 2, line: 'エンコーダーの感度', kept: true},
  {name: 'a socket\'s module', change: {sockets: [{slot: 'left-socket', type: 'switch'}]}, back: {sockets: [{slot: 'left-socket', type: 'encoder-v'}]}, read: s => s.sockets[0].type, to: 'switch', line: 'モジュール（左側）：キースイッチ', kept: true},
  // Tried on the keyboard at once (its working copy), written to its storage by the save.
  {name: 'the LED', change: {device: {led: {brightness: 60}}}, back: {device: {led: {brightness: 100}}}, read: s => s.device.led.brightness, to: 60, line: 'LEDの変更'},
  {name: 'the ball\'s ratio', change: {ballRatio: [{source: 0, value: 150}]}, back: {ballRatio: [{source: 0, value: 100}]}, read: s => s.ballRatio[0].value, to: 150, line: '本体の設定の変更'},
  {name: 'the ball straightened', change: {ballStraighten: [{name: 'periph', value: 60}]}, back: {ballStraighten: [{name: 'periph', value: 0}]}, read: s => s.ballStraighten.find((x: any) => x.name === 'periph').value, to: 60, line: '本体の設定の変更'},
  {name: 'the ball turned', change: {pointer: [{name: 'periph', rotationDegrees: 3}]}, back: {pointer: [{name: 'periph', rotationDegrees: 0}]}, read: s => s.pointer.find((x: any) => x.name === 'periph').rotationDegrees, to: 3, line: 'トラックボールの設定'},
  {name: 'the trackball', change: {pointer: [{name: 'central', scaleMultiplier: 2}]}, back: {pointer: [{name: 'central', scaleMultiplier: 1}]}, read: s => s.pointer[0].scaleMultiplier, to: 2, line: 'トラックボールの設定'},
  {name: 'a hold-tap', change: {holdTaps: [{name: 'mod_tap', params: {tappingTermMs: 250}}]}, back: {holdTaps: [{name: 'mod_tap', params: {tappingTermMs: 300}}]}, read: s => s.holdTaps[0].params.tappingTermMs, to: 250, line: '長押しの判定時間の変更'},
  {name: 'the combo time', change: {timing: {comboMs: 60}}, back: {timing: {comboMs: 50}}, read: s => s.timing.comboMs, to: 60, line: 'コンボの変更'},
  {name: 'the tap dance time', change: {timing: {tapMs: 250}}, back: {timing: {tapMs: 200}}, read: s => s.timing.tapMs, to: 250, line: 'タップダンスの変更'},
  {name: 'a macro', change: {macros: [{name: '署名', steps: [{kind: 'text', text: 'Yo'}]}]}, back: {macros: [{name: '署名', steps: [{kind: 'text', text: 'Hi'}, {kind: 'delay', ms: 30}]}]}, read: s => s.macros[0].steps[0].text, to: 'Yo', line: 'マクロの変更'},
];
const settings = async (s: Screen) => { const all = await s.tool('get_settings'); delete all.notes; return all; };
/** Requests that only read (by name). */
const READS = /^(get|list|read|describe)/i;
const changes = async (s: Screen): Promise<string[]> => (await s.tool('get_changes')).other;
const apply = async (s: Screen, args: object) => { const r = await s.text('apply_settings', args as Record<string, unknown>); assert.equal(r.failed, false, r.text); return r.text; };
const everything = async (s: Screen) => { for (const r of ROWS) await apply(s, r.change); };

test('unsaved: what the AI changed is what it reads next, and what the save bar lists', async () => {
  const s = await screen(), first = await settings(s);
  for (const r of ROWS) {
    assert.notDeepEqual(r.read(first), r.to, r.name);
    const said = await apply(s, r.change);
    // The answer says which it is (the next test checks that the keyboard agrees): the AI tells the user whether to try it now.
    assert.equal(/ (is|are) kept on Keeb Studio's screen and starts? working on the keyboard only when the user saves\. Nothing is saved: /.test(said), !!r.kept, `${r.name}: ${said}`);
    assert.equal(/\. It is tried on the keyboard now and not saved: /.test(said), !r.kept, `${r.name}: ${said}`);
    assert.deepEqual(r.read(await s.tool('get_settings')), r.to, `${r.name}: read after the change`);
    assert.ok((await changes(s)).includes(r.line), `${r.name}: ${r.line} in ${JSON.stringify(await changes(s))}`);
  }
});

test('unsaved: the answer to a change names the parts that wait for the save, and says the rest is tried now', async () => {
  const s = await screen();
  const end = 'the user saves it with 「キーボードに保存」, or takes every unsaved change back with 破棄 (Discard, in the save button\'s menu).';
  assert.equal(await apply(s, {timing: {comboMs: 61}, macros: [{name: '署名', steps: [{kind: 'text', text: 'Yo'}]}]}),
    `Applied macros, timing. It is tried on the keyboard now and not saved: ${end}`);
  assert.equal(await apply(s, {device: {power: {idleMs: 360000}}}),
    `Applied device. device.power is kept on Keeb Studio's screen and starts working on the keyboard only when the user saves. Nothing is saved: ${end}`);
  assert.equal(await apply(s, {connection: {priority: 1}, encoders: [{sensor: 1, clicks: 2}]}),
    `Applied encoders, connection. encoders, connection are kept on Keeb Studio's screen and start working on the keyboard only when the user saves. Nothing is saved: ${end}`);
  // Of device, the LED is tried at once and the rest waits.
  assert.equal(await apply(s, {timing: {comboMs: 62}, device: {led: {brightness: 60}, pro: [{key: 'hall_delay_ms', source: 0, value: 2000}]}}),
    `Applied timing, device. device.pro is kept on Keeb Studio's screen and starts working on the keyboard only when the user saves; the rest is tried on the keyboard now. Nothing is saved: ${end}`);
  assert.equal(await apply(s, {device: {led: {brightness: 70}}}), `Applied device. It is tried on the keyboard now and not saved: ${end}`);
  // (…also when the LED is the only part tried.)
  assert.equal(await apply(s, {device: {led: {brightness: 80}, power: {sleepMs: 3600000}}}),
    `Applied device. device.power is kept on Keeb Studio's screen and starts working on the keyboard only when the user saves; the rest is tried on the keyboard now. Nothing is saved: ${end}`);
});

test('unsaved: until the save the keyboard has only what is tried on it; the save writes what was shown, and nothing is left to save', async () => {
  const kb = keyboard(), s = await screen(kb), first = await settings(s);
  await everything(s);
  const shown = await settings(s);
  // Another screen on the same keyboard has nothing kept: it shows what the keyboard itself has.
  const before = await settings(await screen(kb));
  for (const r of ROWS) assert.deepEqual(r.read(before), r.kept ? r.read(first) : r.to, `${r.name}: on the keyboard before the save`);
  assert.equal(await s.save(), null);
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  // (A module picked is what the keyboard has saved now: it is no longer a pick.)
  assert.deepEqual(s.now.moduleChanges.choice, {});
  assert.deepEqual(await settings(s), shown, 'the same screen after the save');
  assert.deepEqual(await settings(await screen(kb)), shown, 'the keyboard after the save');
  // …to stay: a keyboard that drops what was only tried still has all of it.
  await kb.dropTried();
  assert.deepEqual(await settings(await screen(kb)), shown, 'kept over power-off');
});

test('unsaved: until the save nothing is kept over power-off — no request asks for it, and a keyboard that drops what was tried is as it was', async () => {
  const kb = keyboard(), s = await screen(kb), first = await settings(s), keys = await s.tool('get_keymap');
  await everything(s);
  await apply(s, {combos: [{keys: [0, 1], binding: A}], tapdances: [{name: 'Q / 2回 Esc', taps: [B, A]}]});
  await s.tool('set_keys', {keys: [{layer: 0, position: 3, binding: A}, {layer: 1, position: 4, binding: B}]});
  await s.tool('rename_layer', {layer: 1, name: 'Nav'});
  await s.tool('move_layer', {from: 2, to: 1});
  await s.tool('add_layer', {name: 'X'});
  assert.notDeepEqual(await settings(await screen(kb)), first);
  // The modules that keep every write at once (接続, 本体, the encoders, the sockets) get none; the others are asked to try, not to keep.
  const tried = ['cormoran__runtime_combo', 'cormoran__runtime_macro', 'cormoran__runtime_tapdance', 'keeb__hold_tap', 'keeb__status_led', 'cormoran_rip', 'paw', 'straighten'];
  const writes = kb.sent.filter(x => !READS.test(x.request));
  assert.ok(writes.length >= 10, `${writes.length} requests`);
  assert.deepEqual(writes.filter(x => x.keep || /^save/i.test(x.request) || !tried.includes(x.to)), []);
  assert.deepEqual(kb.core.filter(x => x.endsWith('/saveChanges')), []);
  assert.ok(kb.core.includes('keymap/setLayerBinding'), kb.core.join());
  await kb.dropTried();
  const fresh = await screen(kb);
  assert.deepEqual(await settings(fresh), first);
  assert.deepEqual(await fresh.tool('get_keymap'), keys);
});

test('unsaved: when one write of the save gets no answer, what was written before it is saved and not listed any more; saving again finishes', async () => {
  const kb = keyboard(), s = await screen(kb);
  await apply(s, {connection: {priority: 1}, device: {power: {idleMs: 360000}}});
  assert.deepEqual(s.now.unsaved, ['接続の設定の変更', '省電力の変更']);
  kb.failing(x => x.request === 'setActivitySettings');
  await assert.rejects(s.save(), /通信がタイムアウトしました/);
  kb.failing(null);
  await s.settle();
  // The connection's setting went through: the keyboard has it, and it is not listed any more.
  assert.equal((await settings(await screen(kb))).connection.priority, 1);
  assert.equal((await settings(s)).connection.priority, 1);
  assert.deepEqual(s.now.unsaved, ['省電力の変更']);
  // Putting it back is now a change from what the keyboard has: it is kept and written.
  await apply(s, {connection: {priority: 0}});
  assert.deepEqual(s.now.unsaved, ['接続の設定の変更', '省電力の変更']);
  assert.equal(await s.save(), null);
  const after = await settings(await screen(kb));
  assert.deepEqual([after.connection.priority, after.device.power.idleMs], [0, 360000]);
  assert.deepEqual(s.now.unsaved, []);
});

test('unsaved: a registered device with no name yet can be named, and the name is read back before the save', async () => {
  const kb = keyboard(), first = await screen(kb);
  await first.keyboardNow('ble')!.call({setProfileName: {index: 1, name: ''}});
  const s = await screen(kb), names = async (of = s) => (await settings(of)).connection.names.map((n: any) => [n.profile, n.name]);
  const named = await names();
  // (Only the ones with a name are listed: the one without is not there yet.)
  assert.deepEqual(named.map(([profile]: [number]) => profile), [0]);
  await apply(s, {connection: {names: [{profile: 1, name: 'Tablet'}]}});
  assert.deepEqual(await names(), [...named, [1, 'Tablet']]);
  assert.equal(await s.save(), null);
  assert.deepEqual(await names(await screen(kb)), [...named, [1, 'Tablet']]);
});

test('unsaved: 破棄 takes everything back, on the screen and on the keyboard', async () => {
  const kb = keyboard(), s = await screen(kb), first = await settings(s);
  await everything(s);
  assert.equal((await s.text('discard_changes')).failed, false);
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  assert.deepEqual(await settings(s), first, 'the same screen');
  assert.deepEqual(await settings(await screen(kb)), first, 'the keyboard');
  // Nothing is left behind for a later save either.
  const sent = kb.sent.length;
  assert.equal(await s.save(), null);
  assert.deepEqual(kb.since(sent, 'set', 'write', 'save', 'create', 'delete'), []);
  assert.deepEqual(await settings(await screen(kb)), first);
});

test('unsaved: a setting put back to what the keyboard has is nothing to save (the kept ones leave the list)', async () => {
  const kb = keyboard(), s = await screen(kb), first = await settings(s);
  for (const r of ROWS) {
    await apply(s, r.change);
    await apply(s, r.back);
    assert.deepEqual(r.read(await s.tool('get_settings')), r.read(first), `${r.name}: put back`);
    // (A kind tried on the keyboard stays listed once touched: the save then writes the same values again.)
    if (r.kept) assert.ok(!(await changes(s)).includes(r.line), `${r.name}: still listed as ${r.line}`);
  }
  assert.equal(await s.save(), null);
  assert.deepEqual(await settings(await screen(kb)), first);
});

test('unsaved: a kept setting put back is not written by a later save: the save writes only what differs', async () => {
  const kb = keyboard(), s = await screen(kb);
  for (const r of ROWS.filter(r => r.kept)) { await apply(s, r.change); await apply(s, r.back); }
  assert.deepEqual(s.now.unsaved, []);
  await apply(s, {device: {power: {idleMs: 360000}}});
  const sent = kb.sent.length;
  assert.equal(await s.save(), null);
  assert.deepEqual(kb.since(sent, 'set', 'write', 'save', 'create', 'delete'), ['setActivitySettings']);
});

test('unsaved: what get_settings gives can be sent back whole at any time — before a change, and with every kind changed', async () => {
  const kb = keyboard(), s = await screen(kb);
  const sent = kb.sent.length;
  await apply(s, await settings(s));
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []}, 'sent back with nothing changed');
  assert.deepEqual(kb.since(sent, 'set', 'write', 'save', 'create', 'delete'), [], 'nothing is written');
  await everything(s);
  const shown = await settings(s), listed = await changes(s);
  await apply(s, shown);
  assert.deepEqual(await settings(s), shown, 'sent back with everything changed: the same settings');
  assert.deepEqual(await changes(s), listed, 'and the same list to save');
  assert.equal(await s.save(), null);
  assert.deepEqual(await settings(await screen(kb)), shown, 'the save writes them');
});

test('unsaved: a part changed in two calls keeps both changes', async () => {
  const kb = keyboard(), s = await screen(kb);
  await apply(s, {device: {power: {idleMs: 360000}}});
  await apply(s, {device: {power: {sleepMs: 1860000}}});
  await apply(s, {connection: {endpoints: [{usb: true, layer: 1}]}});
  await apply(s, {connection: {osLayers: [{os: 2, value: 2}]}});
  await apply(s, {device: {led: {brightness: 60}}});
  await apply(s, {device: {led: {showMs: 3000}}});
  const check = (x: any, where: string) => {
    assert.deepEqual(x.device.power, {idleMs: 360000, sleepMs: 1860000}, where);
    assert.deepEqual([x.connection.endpoints[0].layer, x.connection.osLayers.find((o: any) => o.os === 2).value], [1, 2], where);
    assert.deepEqual([x.device.led.brightness, x.device.led.showMs], [60, 3000], where);
  };
  check(await settings(s), 'shown');
  assert.equal(await s.save(), null);
  check(await settings(await screen(kb)), 'on the keyboard after the save');
});

test('unsaved: calls sent together are taken one after another, each with what the one before changed', async () => {
  const kb = keyboard(), s = await screen(kb);
  const done = await Promise.all([s.text('apply_settings', {device: {power: {idleMs: 360000}}}), s.text('apply_settings', {device: {power: {sleepMs: 1860000}}}), s.text('get_settings', {parts: ['device']})]);
  assert.deepEqual(done.map(r => r.failed), [false, false, false]);
  assert.deepEqual(JSON.parse(done[2].text).device.power, {idleMs: 360000, sleepMs: 1860000});
});

// ---- with what the user changed on the screen and has not saved ----
const {readActivity, writeActivity} = await import('../src/lib/device.ts');
const {readLed} = await import('../src/lib/status-led.ts');
const {createMacro, deleteMacro, deleteTapDance, readHoldTaps, readMacros, readTapDances, setComboTimeout, setHoldTap, setTap} = await import('../src/lib/runtime-behaviors.ts');
const {pointerSetters} = await import('../src/lib/pointer.ts');

test('unsaved: the AI reads what the user changed on the screen, and a change of its own keeps it', async () => {
  const kb = keyboard(), s = await screen(kb);
  // 本体: the time before power saving (kept for the save), as the page stages it.
  const power = s.now.clientOf('activity')!, times = await readActivity(power), next = {...times, idleMs: 600000};
  s.now.runtime.stage('power', 'activity', times, next, () => writeActivity(power, next));
  // LED: a value changed on the page and not sent to the keyboard yet.
  const led = s.now.clientOf('statusLed')!, before = (await readLed(led)).current, draft = {...before, showMs: 4000};
  s.now.runtime.setDraft('statusLed', {set: {config: draft, persist: true}}); s.now.runtime.change('statusLed', 'config', before, draft);
  // モジュール: a turn and the sensitivity of an encoder, and the module picked for a socket.
  await s.now.moduleSettings.loadTurns(0); await s.now.moduleSettings.loadClicks(); await s.settle();
  s.now.moduleSettings.setTurn(0, 2, 'cw', {behaviorId: 1, param1: 0x70004, param2: 0}, 0); s.now.moduleSettings.setClicks(0, 3);
  s.now.moduleChanges.pick('left-socket', 'switch');
  const shown = await settings(s);
  assert.deepEqual([shown.device.power.idleMs, shown.device.led.showMs, shown.encoders[0].layers[2].cw.usage, shown.encoders[0].clicks, shown.sockets[0].type], [600000, 4000, 4, 3, 'switch']);
  // Each part changed in part: what the user set in it stays.
  await apply(s, {device: {power: {sleepMs: 1860000}, led: {brightness: 60}}, encoders: [{sensor: 0, layers: [{layer: 2, ccw: B, cw: shown.encoders[0].layers[2].cw}]}]});
  const after = await settings(s);
  assert.deepEqual(after.device.power, {idleMs: 600000, sleepMs: 1860000});
  assert.deepEqual([after.device.led.showMs, after.device.led.brightness], [4000, 60]);
  assert.deepEqual([after.encoders[0].layers[2].cw.usage, after.encoders[0].layers[2].ccw.usage, after.encoders[0].clicks], [4, 5, 3]);
  // The whole of it sent back changes nothing, and the socket's keys are still fitted to its module on the save.
  const keys = s.now.moduleChanges.keyCount;
  assert.ok(keys > 0);
  await apply(s, after);
  assert.deepEqual(await settings(s), after);
  assert.equal(s.now.moduleChanges.keyCount, keys);
  assert.equal(await s.save(), null);
  assert.deepEqual(await settings(await screen(kb)), after, 'the keyboard after the save');
});

test('unsaved: the power times changed on the page and put back by the AI are nothing to save (and the other way round)', async () => {
  const s = await screen();
  // (The keyboard's answer also says which half it is from; only the two times are compared.)
  const power = s.now.clientOf('activity')!, times = await readActivity(power);
  assert.deepEqual(Object.keys(times).sort(), ['idleMs', 'sleepMs']);
  // 本体, as the page stages it: from what it shows to the same with one time changed.
  const page = (next: typeof times) => s.now.runtime.stage('power', 'activity', times, next, () => writeActivity(power, next));
  page({...times, idleMs: 600000});
  await s.settle();
  assert.deepEqual(s.now.unsaved, ['省電力の変更']);
  await apply(s, {device: {power: times}});
  assert.deepEqual(s.now.unsaved, []);
  // Changed by the AI, put back on the page.
  await apply(s, {device: {power: {idleMs: 600000}}});
  assert.deepEqual(s.now.unsaved, ['省電力の変更']);
  page(times);
  await s.settle();
  assert.deepEqual(s.now.unsaved, []);
  // And after a save the keyboard's answer (with its half) still compares as the same times.
  await apply(s, {device: {power: {idleMs: 600000}}});
  assert.equal(await s.save(), null);
  await apply(s, {device: {power: {idleMs: 600000, sleepMs: times.sleepMs}}});
  assert.deepEqual(s.now.unsaved, []);
});

test('unsaved: a macro or tap dance the user removed on the screen is not one to use; written again, it stays', async () => {
  const gone = async (again: boolean) => {
    const kb = keyboard(), s = await screen(kb);
    s.now.runtime.stage('macro', 'delete:0', false, true, () => deleteMacro(s.now.clientOf('macro')!, '署名'));
    s.now.runtime.stage('tapdance', 'delete:0', false, true, () => deleteTapDance(s.now.clientOf('tapdance')!, 0));
    const list = await s.tool('list_behaviors'), shown = await settings(s);
    assert.deepEqual([list.macros, list.tapdances, shown.macros, shown.tapdances], [[], [], [], []]);
    // A key cannot be given a macro that goes with the save.
    const refused = await s.text('set_keys', {keys: [{layer: 0, position: 0, binding: {type: 'macro', macro: '署名'}}]});
    assert.equal(refused.failed, true);
    assert.match(refused.text, /^Nothing was changed: No macro named "署名"\.$/);
    if (again) {
      await apply(s, {macros: [{name: '署名', steps: [{kind: 'text', text: 'Yo'}]}], tapdances: [{name: 'Q / 2回 Esc', taps: [A, B, null]}]});
      assert.deepEqual((await s.tool('list_behaviors')).macros, ['署名']);
    }
    assert.equal(await s.save(), null);
    return settings(await screen(kb));
  };
  const removed = await gone(false);
  assert.deepEqual([removed.macros, removed.tapdances], [[], []]);
  const kept = await gone(true);
  assert.deepEqual(kept.macros, [{name: '署名', steps: [{kind: 'text', text: 'Yo'}]}]);
  assert.deepEqual(kept.tapdances.map((d: any) => [d.name, d.taps.map((x: any) => x?.usage ?? null)]), [['Q / 2回 Esc', [4, 5, null]]]);
});

test('unsaved: a file that uses a macro removed on the screen leaves that key alone — the macro goes with the save', async () => {
  const {collect, parse, restore} = await import('../src/lib/backup.ts');
  const kb = keyboard(), s = await screen(kb);
  const was = (await s.tool('get_keymap', {layer: 0})).bindings[0], macro = {type: 'macro', macro: '署名'};
  // A file with the keymap alone, one key running the macro by name (as a KeyboardHub keymap read in names it).
  await s.tool('set_keys', {keys: [{layer: 0, position: 0, binding: macro}]});
  const taken = await collect(s.now.ctx.sources!, new Set(['keymap']));
  taken.keymap!.layers[0].bindings[0].macro = '署名';
  const file = parse(JSON.stringify(taken));
  assert.equal(file.macros, undefined);
  assert.equal((await s.text('discard_changes')).failed, false);
  // Without the macro removed, the file puts the key back on it.
  await restore(file, s.now.ctx.sources!, s.now.ctx.edit!.apply);
  await s.settle();
  assert.deepEqual((await s.tool('get_keymap', {layer: 0})).bindings[0], macro);
  assert.equal((await s.text('discard_changes')).failed, false);
  // With it removed on the screen (it goes with the save), the key is left as it is.
  s.now.runtime.stage('macro', 'delete:0', false, true, () => deleteMacro(s.now.clientOf('macro')!, '署名'));
  await s.settle();
  await restore(file, s.now.ctx.sources!, s.now.ctx.edit!.apply);
  await s.settle();
  assert.deepEqual((await s.tool('get_keymap', {layer: 0})).bindings[0], was);
  assert.deepEqual(await s.tool('get_changes'), {unsaved: true, keys: [], other: ['マクロの変更']});
});

// ---- the connection: another keyboard, a lock, a request that gets no answer ----
const KEPT_LINES = ['省電力の変更', '接続の設定の変更', '本体の設定の変更', 'エンコーダーを回したときの動作（2 か所）', 'エンコーダーの感度', 'モジュール（左側）：キースイッチ'];

test('unsaved: another keyboard gets nothing of what was kept for the one before, and lists nothing of what was tried on it', async () => {
  const s = await screen(), other = keyboard();
  await everything(s);
  const led = s.now.clientOf('statusLed')!, before = (await readLed(led)).current, draft = {...before, showMs: 4000};
  s.now.runtime.setDraft('statusLed', {set: {config: draft, persist: true}}); s.now.runtime.change('statusLed', 'config', before, draft);
  const first = await settings(await screen(other));
  await s.disconnect();
  await s.connect(other);
  // What was only on the screen is gone with the connection. What was tried on the keyboard before is on that one,
  // not on this one (another serial): nothing is listed, and 保存 asks this one to keep or to drop nothing.
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  assert.deepEqual(await settings(s), first, 'the screen shows the new keyboard');
  const sent = other.sent.length, core = other.core.length;
  assert.equal(await s.save(), null);
  assert.deepEqual(other.since(sent, 'set', 'write', 'create', 'delete', 'save', 'discard'), []);
  assert.deepEqual(other.core.slice(core).filter(r => /save|discard/i.test(r)), []);
  assert.deepEqual(await settings(await screen(other)), first, 'the new keyboard is as it was');
});

test('unsaved: keyboards that do not say which one they are cannot be told apart — what was tried on the one before stays listed, and saving it writes nothing of it to the other', async () => {
  const one = keyboard(), other = keyboard();
  for (const k of [one, other]) (k.session as {serial?: string}).serial = undefined;
  const s = await screen(one);
  assert.equal(s.now.ctx.snapshot!.deviceId, undefined);
  await everything(s);
  const first = await settings(await screen(other));
  await s.disconnect();
  await s.connect(other);
  // (This could be the same keyboard, which would still have what was tried: it stays for 保存 or 破棄 to deal with.)
  const listed = await changes(s);
  for (const line of ['コンボの変更', 'マクロの変更', 'タップダンスの変更', '長押しの判定時間の変更', 'LEDの変更', 'トラックボールの設定']) assert.ok(listed.includes(line), `${line} in ${JSON.stringify(listed)}`);
  for (const line of KEPT_LINES) assert.ok(!listed.includes(line), `${line} in ${JSON.stringify(listed)}`);
  assert.deepEqual(await settings(s), first, 'the screen shows the new keyboard');
  const sent = other.sent.length;
  assert.equal(await s.save(), null);
  assert.deepEqual(other.since(sent, 'set', 'write', 'create', 'delete'), []);
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  assert.deepEqual(await settings(await screen(other)), first, 'the new keyboard is as it was');
  // One that says which it is, after one that does not, is another keyboard.
  await apply(s, {timing: {comboMs: 60}});
  assert.deepEqual(await changes(s), ['コンボの変更']);
  await s.disconnect(); await s.connect(keyboard());
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
});

test('unsaved: locking and unlocking the keyboard loses no change', async () => {
  const kb = keyboard(), s = await screen(kb);
  await everything(s);
  await s.tool('set_keys', {keys: [{layer: 1, position: 3, binding: A}]});
  const shown = await settings(s), listed = await changes(s);
  assert.ok(listed.includes('モジュール（左側）：キースイッチ'), listed.join());
  await s.lock();
  assert.equal((await s.text('get_settings')).failed, true, 'locked');
  await s.unlock();
  assert.deepEqual(await changes(s), listed);
  assert.deepEqual(await settings(s), shown);
  assert.equal(await s.save(), null);
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  const fresh = await screen(kb);
  assert.deepEqual(await settings(fresh), shown, 'the keyboard after the save');
  assert.deepEqual((await fresh.tool('get_keymap', {layer: 1})).bindings[3], A);
});

test('unsaved: a module picked by the AI (as by a file) leaves the socket\'s keys as they were given: the save rewrites none of them', async () => {
  const kb = keyboard(), s = await screen(kb);
  // The 4-way stick uses three more keys of the socket than the encoder: picked on the モジュール page they get the
  // firmware's defaults; here the keys are the AI's (a file has its own), so they stay.
  await s.tool('set_keys', {keys: [{layer: 0, position: 42, binding: A}, {layer: 0, position: 33, binding: B}]});
  await apply(s, {sockets: [{slot: 'left-socket', type: 'stick4'}]});
  assert.equal(s.now.moduleChanges.keyCount, 0);
  assert.equal(await s.save(), null);
  const fresh = await screen(kb), keys = (await fresh.tool('get_keymap', {layer: 0})).bindings;
  assert.deepEqual([keys[42], keys[33]], [A, B]);
  assert.equal((await settings(fresh)).sockets[0].type, 'stick4');
  // (The page's own pick does rewrite them: the same pick there counts keys to write.)
  await apply(fresh, {sockets: [{slot: 'left-socket', type: 'encoder-v'}]});
  fresh.now.moduleChanges.pick('left-socket', 'trackball'); await fresh.settle();
  assert.ok(fresh.now.moduleChanges.keyCount > 0);
});

test('unsaved: a save with a module changed keeps the keymap once, with the module — a key changed here, and the changes the keyboard already had when it was read', async () => {
  const saves = (kb: Keyboard, from: number) => kb.core.slice(from).filter(x => x === 'keymap/saveChanges').length;
  const key = {keys: [{layer: 0, position: 42, binding: A}]}, module = {sockets: [{slot: 'left-socket', type: 'stick4'}]};
  let kb = keyboard(), s = await screen(kb);
  await s.tool('set_keys', key);
  await apply(s, module);
  let from = kb.core.length;
  assert.equal(await s.save(), null);
  assert.equal(saves(kb, from), 1);
  await s.settle();
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  // (A key the screen before left unsaved: this one lists none, and is told by the keyboard that there are changes.)
  kb = keyboard();
  await (await screen(kb)).tool('set_keys', key);
  s = await screen(kb);
  assert.equal(s.now.edit.fromKeyboard, true);
  await apply(s, module);
  from = kb.core.length;
  assert.equal(await s.save(), null);
  assert.equal(saves(kb, from), 1);
  await s.settle();
  assert.equal((await s.tool('get_changes')).unsaved, false);
  // And without a module: once as well.
  kb = keyboard(); s = await screen(kb);
  await s.tool('set_keys', key);
  from = kb.core.length;
  assert.equal(await s.save(), null);
  assert.equal(saves(kb, from), 1);
});

/** The sockets' module: once a module was written, its readings get no answer (the keyboard has what was written). */
const noReadingAfterWrite = (kb: Keyboard) => { let wrote = false; kb.failing(x => x.to === 'zeroshift__v1' && (x.request === 'write' ? (wrote = true, false) : wrote && x.request === 'read')); };
const savedModule = (s: Screen, slot: string): string | null => s.now.mods.sockets.find((x: any) => x.slot.id === slot).savedType;

test('unsaved: a module saved is saved from the keyboard\'s answer on — while the sockets are not read again yet, or cannot be', async () => {
  for (const reading of ['late', 'lost']) {
    const kb = keyboard(), s = await screen(kb);
    await kb.startOnRestart();
    s.now.moduleChanges.pick('left-socket', 'stick4'); await s.settle();
    assert.deepEqual(await changes(s), ['モジュール（左側）：4wayスティック']);
    // The reading that follows the save takes a while, or gets no answer.
    if (reading === 'late') kb.slow(15); else noReadingAfterWrite(kb);
    assert.equal(await s.save(), null, reading);
    assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []}, reading);
    assert.deepEqual([savedModule(s, 'left-socket'), s.now.moduleChanges.choice, (await settings(s)).sockets[0].type], ['stick4', {}, 'stick4'], reading);
    // A second save has nothing of it to write.
    const from = kb.sent.length;
    assert.equal(await s.save(), null, reading);
    assert.deepEqual(kb.since(from, 'write'), [], reading);
    // The module of before, picked again, is a change now: the keyboard has the stick saved. 破棄 takes it back, to the stick.
    s.now.moduleChanges.pick('left-socket', 'encoder-v'); await s.settle();
    assert.deepEqual(await changes(s), ['モジュール（左側）：垂直ロータリーエンコーダー'], reading);
    await s.discard();
    assert.deepEqual([await changes(s), savedModule(s, 'left-socket'), (await settings(s)).sockets[0].type], [[], 'stick4', 'stick4'], reading);
    // And the keyboard has it.
    kb.failing(null); kb.slow(0);
    assert.equal((await settings(await screen(kb))).sockets[0].type, 'stick4', reading);
  }
});

test('unsaved: after a module was saved, the socket\'s keys are fitted from that module — also when the sockets could not be read again', async () => {
  const kb = keyboard(), s = await screen(kb);
  await kb.startOnRestart();
  noReadingAfterWrite(kb);
  // The right socket has the trackball (no key of its own). A key switch is saved, and its key is given a letter.
  s.now.moduleChanges.pick('right-socket', 'switch'); await s.settle();
  assert.equal(await s.save(), null);
  await s.tool('set_keys', {keys: [{layer: 0, position: 38, binding: A}]});
  // (The save of the letter writes no module again: from the trackball, the key would get the firmware's own back.)
  const from = kb.sent.length;
  assert.equal(await s.save(), null);
  assert.deepEqual(kb.since(from, 'write'), []);
  // The encoder uses the same key, so it stays as it is.
  kb.failing(null);
  s.now.moduleChanges.pick('right-socket', 'encoder-v'); await s.settle();
  assert.equal(s.now.moduleChanges.keyCount, 0);
  assert.equal(await s.save(), null);
  const fresh = await screen(kb);
  assert.deepEqual([(await settings(fresh)).sockets[1].type, (await fresh.tool('get_keymap', {layer: 0})).bindings[38]], ['encoder-v', A]);
});

test('unsaved: a module is not saved while the keymap is being read (after an unlock): its keys could not be fitted — once it is read, the same save goes through', async () => {
  const kb = keyboard(), s = await screen(kb);
  s.now.moduleChanges.pick('right-socket', 'switch'); await s.settle();
  const count = s.now.moduleChanges.keyCount;
  assert.ok(count > 0);
  await s.lock();
  kb.slow(60); kb.unlock();
  for (let i = 0; i < 2000 && !(s.now.status?.state === 'ready' && !s.now.edit.ready); i++) await new Promise(done => setTimeout(done, 5));
  assert.deepEqual([s.now.status?.state, s.now.edit.ready, s.now.moduleChanges.pending.length], ['ready', false, 1]);
  const from = kb.sent.length;
  assert.equal(await s.now.moduleChanges.save(), '割り当てを読み込めていないので、保存できません。');
  assert.deepEqual(kb.since(from, 'write'), []);
  kb.slow(0);
  for (let i = 0; i < 2000 && !s.now.ctx.edit; i++) await new Promise(done => setTimeout(done, 5));
  await s.settle();
  assert.equal(s.now.moduleChanges.keyCount, count);
  assert.equal(await s.save(), null);
  assert.equal((await settings(await screen(kb))).sockets[1].type, 'switch');
});

test('unsaved: a module save for a half that does not answer changes nothing: the socket\'s keys are not written for it', async () => {
  const kb = keyboard(), s = await screen(kb);
  await kb.startOnRestart();
  // Picked on its page, the key switch's key gets the firmware's own and the socket's other keys are cleared, on the save.
  s.now.moduleChanges.pick('right-socket', 'switch'); await s.settle();
  assert.ok(s.now.moduleChanges.keyCount > 0);
  const keys = (await s.tool('get_keymap', {layer: 0})).bindings, from = [kb.core.length, kb.sent.length];
  // (The half is switched off: it answers no reading, and would take no save.)
  kb.failing(x => x.to === 'zeroshift__v1' && x.request !== 'describe');
  assert.deepEqual(await s.save(), {what: 'module', why: '通信がタイムアウトしました'});
  assert.deepEqual([kb.core.slice(from[0]).filter(x => /setLayerBinding|saveChanges/.test(x)), kb.since(from[1], 'write')], [[], []]);
  assert.deepEqual([await changes(s), (await s.tool('get_changes')).keys, s.now.moduleChanges.keyCount > 0], [['モジュール（右側）：キースイッチ'], [], true]);
  // It is switched on again: the same save goes through.
  kb.failing(null);
  assert.equal(await s.save(), null);
  const fresh = await screen(kb);
  assert.equal((await settings(fresh)).sockets[1].type, 'switch');
  assert.notDeepEqual((await fresh.tool('get_keymap', {layer: 0})).bindings, keys);
});

test('unsaved: when one half does not take the module save, the half before it is saved and only the other is left to save', async () => {
  for (const then of ['save', '破棄']) {
    const kb = keyboard(), s = await screen(kb);
    await kb.startOnRestart();
    await apply(s, {sockets: [{slot: 'left-socket', type: 'stick4'}, {slot: 'right-socket', type: 'switch'}]});
    let writes = 0;
    kb.failing(x => x.to === 'zeroshift__v1' && x.request === 'write' && ++writes === 2);
    assert.deepEqual(await s.save(), {what: 'module', why: '通信がタイムアウトしました'}, then);
    assert.deepEqual(await changes(s), ['モジュール（右側）：キースイッチ'], then);
    assert.deepEqual([savedModule(s, 'left-socket'), savedModule(s, 'right-socket')], ['stick4', 'trackball'], then);
    assert.equal(s.now.moduleChanges.message, '通信がタイムアウトしました', then);
    kb.failing(null);
    const from = kb.sent.length;
    if (then === 'save') {
      // Only the other half is written.
      assert.equal(await s.save(), null);
      assert.deepEqual(kb.since(from, 'write'), ['write']);
    } else await s.discard();
    assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []}, then);
    const shown = (await settings(s)).sockets, has = (await settings(await screen(kb))).sockets;
    assert.deepEqual(shown, has, then);
    assert.deepEqual(has.map((x: any) => x.type), ['stick4', then === 'save' ? 'switch' : 'trackball'], then);
  }
});

test('unsaved: the half that took a module save is to restart from then on — it is not told as failing to start, also while the other half\'s save is under way or lost', async () => {
  const kb = keyboard(), s = await screen(kb);
  // The left socket runs no module (saved so, and started); from here on a module saved starts when its half restarts.
  await apply(s, {sockets: [{slot: 'left-socket', type: 'none'}]});
  assert.equal(await s.save(), null);
  await kb.startOnRestart();
  await apply(s, {sockets: [{slot: 'left-socket', type: 'stick4'}, {slot: 'right-socket', type: 'switch'}]});
  // The right half's save takes a while and gets no answer. All the while, the left one is not "saved but not running".
  let writes = 0;
  kb.failing(x => x.to === 'zeroshift__v1' && x.request === 'write' && ++writes === 2);
  kb.slow(15);
  const told = new Set<string>(), watch = setInterval(() => { for (const m of s.now.moduleChanges.failed) told.add(m.slot.id); }, 1);
  assert.deepEqual(await s.save(), {what: 'module', why: '通信がタイムアウトしました'});
  await new Promise(done => setTimeout(done, 100)); await s.settle();
  clearInterval(watch); kb.slow(0); kb.failing(null);
  const left = () => s.now.mods.sockets.find((x: any) => x.slot.id === 'left-socket');
  assert.deepEqual([[...told], [left().savedType, left().type], [...s.now.moduleChanges.restartPending], s.now.moduleChanges.watching, await changes(s)],
    [[], ['stick4', 'none'], [['left-socket', 'stick4']], true, ['モジュール（右側）：キースイッチ']]);
  // The left half restarts: the page reads the sockets again and says that the module runs.
  await kb.restartHalf('left');
  s.now.moduleChanges.reload();
  await new Promise(done => setTimeout(done, 100)); await s.settle();
  assert.deepEqual([[left().savedType, left().type], [...s.now.moduleChanges.restartPending], s.now.moduleChanges.failed, s.now.moduleChanges.message],
    [['stick4', 'stick4'], [], [], '切り替わりました（左側：4wayスティック）。']);
});

test('unsaved: a reading of the sockets begun before a module was saved is not taken — also when it answers before the screen is drawn again', async () => {
  const {render, useState} = await import('./react.ts'), {useModules} = await import('../src/lib/use-modules.ts');
  // A keyboard that answers each reading when the test says.
  const asked: {answer: (side: unknown) => void; fail: (e: Error) => void}[] = [];
  const open = () => ({describe: async () => ({central: 'right'}), read: () => new Promise((answer, fail) => asked.push({answer, fail}))}) as never;
  const mode = (type: string) => definition.modules!.find(m => m.type === type)!.zeroshiftMode, was = {saved: [mode('encoder-v')], active: [mode('encoder-v')]};
  const answer = async (side: unknown) => { asked.shift()!.answer(side); for (let i = 0; i < 5; i++) await null; };
  // (`unlocked`: the sockets are read only while the keyboard is unlocked.)
  const view = render(() => { const [unlocked, setUnlocked] = useState(true); return {...useModules(unlocked ? open : null, 0, definition), setUnlocked}; });
  const left = () => view.current.sockets.find(x => x.slot.id === 'left-socket')!;
  await view.settle(); await answer(was); await answer(was); await view.settle();
  assert.equal(left().savedType, 'encoder-v');
  // A reading is under way (one half has answered) when the left half answers a save.
  view.current.refresh(); await view.settle();
  await answer(was);
  view.current.written('left', {saved: [mode('stick4')], active: [mode('encoder-v')]});
  await answer(was);
  // The reading that follows the save gets no answer: what the half answered to the save stays.
  await view.settle();
  asked.shift()!.fail(Error('通信がタイムアウトしました')); await view.settle();
  assert.deepEqual([left().savedType, left().type, view.current.error, asked.length], ['stick4', 'encoder-v', '通信がタイムアウトしました', 0]);
  // Nor is one under way when the keyboard is locked (nothing is known of the sockets then): not its answer…
  view.current.refresh(); await view.settle();
  view.current.setUnlocked(false); await view.settle();
  await answer(was); await answer(was); await view.settle();
  assert.deepEqual([view.current.known, left().savedType, view.current.error, asked.length], [false, null, '', 0]);
  // …and not its failure.
  view.current.setUnlocked(true); await view.settle();
  view.current.setUnlocked(false); await view.settle();
  asked.shift()!.fail(Error('接続が切れました')); await view.settle();
  assert.deepEqual([view.current.known, view.current.error, asked.length], [false, '', 0]);
});

test('unsaved: with the peripheral off, the central\'s module is shown and saved as ever, and the other half\'s is read once it is on', async () => {
  const kb = keyboard(); kb.away('left');
  const s = await screen(kb), of = (slot: string) => s.now.mods.sockets.find((x: any) => x.slot.id === slot);
  const again = async (missing: boolean) => { s.now.mods.refresh(); for (let i = 0; i < 400 && of('left-socket').missing !== missing; i++) await new Promise(done => setTimeout(done, 5)); await s.settle(); };
  await kb.startOnRestart();
  assert.deepEqual([s.now.mods.known, s.now.mods.error, of('left-socket').missing, of('left-socket').savedType, of('right-socket').missing, of('right-socket').savedType], [true, '', true, null, false, 'trackball']);
  // The AI is told which half is not there, and cannot pick its module (nor can a backup: the save would fail).
  assert.deepEqual((await settings(s)).sockets.map((x: any) => x.slot), ['right-socket']);
  const refused = await s.text('apply_settings', {sockets: [{slot: 'left-socket', type: 'stick4'}]});
  assert.equal(refused.failed, true); assert.match(refused.text, /left-socket: its half of the keyboard is not connected/);
  const {restore} = await import('../src/lib/backup.ts'), picked: string[] = [];
  await restore({sockets: [{slot: 'left-socket', type: 'stick4'}, {slot: 'right-socket', type: 'switch'}]} as never, s.now.ctx.sources as never, {pickModule: (slot: string) => picked.push(slot)} as never);
  assert.deepEqual(picked, ['right-socket']);
  s.now.moduleChanges.pick('right-socket', 'switch'); await s.settle();
  assert.equal(await s.save(), null);
  assert.equal(of('right-socket').savedType, 'switch');
  // On again: read, and it can be changed. Off once more: what it last told stays, it is not told as failed to start, and a save says why.
  kb.away(null); await again(false);
  assert.deepEqual([of('left-socket').missing, of('left-socket').savedType], [false, 'encoder-v']);
  s.now.moduleChanges.pick('left-socket', 'stick4'); await s.settle();
  kb.away('left'); await again(true);
  assert.deepEqual([of('left-socket').missing, of('left-socket').savedType, s.now.moduleChanges.failed], [true, 'encoder-v', []]);
  assert.deepEqual(await s.save(), {what: 'module', why: '左側から返事がありません。電源が入っているか確かめてください。'});
});

test('unsaved: which half is the central is the firmware\'s to say; the sockets are read again by themselves only while watched and one is missing', async () => {
  const {render, useState} = await import('./react.ts'), {useModules, RETRY_MS} = await import('../src/lib/use-modules.ts');
  const mode = definition.modules!.find(m => m.type === 'trackball')!.zeroshiftMode, asked: string[] = [];
  let off = true;
  const open = () => ({describe: async () => ({central: 'left'}), read: async (side: string) => { asked.push(side); if (off && side === 'right') throw Error('ZeroShift の操作に失敗しました（-116）'); return {saved: [mode], active: [mode]}; }}) as never;
  const timers: (() => void)[] = [], was = [globalThis.setInterval, globalThis.clearInterval, (globalThis as any).document];
  globalThis.setInterval = ((f: () => void, ms: number) => { assert.equal(ms, RETRY_MS); timers.push(f); return f; }) as never;
  globalThis.clearInterval = ((f: () => void) => { if (timers.includes(f)) timers.splice(timers.indexOf(f), 1); }) as never;
  (globalThis as any).document = {visibilityState: 'visible'};
  try {
    const view = render(() => { const [watch, setWatch] = useState(false); return {...useModules(open, 0, definition, watch), setWatch}; });
    await view.settle();
    assert.deepEqual([asked, view.current.sockets.map(x => [x.slot.half, x.missing, x.savedType])], [['left', 'right'], [['left', false, 'trackball'], ['right', true, null]]]);
    assert.equal(timers.length, 0);
    view.current.setWatch(true); await view.settle();
    for (const n of [4, 6]) { assert.equal(timers.length, 1); timers[0](); await view.settle(); assert.equal(asked.length, n); }
    off = false; timers[0](); await view.settle();
    assert.deepEqual([view.current.sockets.map(x => [x.missing, x.savedType]), timers.length], [[[false, 'trackball'], [false, 'trackball']], 0]);
  } finally { [globalThis.setInterval, globalThis.clearInterval] = was as never; (globalThis as any).document = was[2]; }
});

test('unsaved: 破棄 after the layers changed (the keymap is read again) still takes the rest back', async () => {
  const kb = keyboard(), s = await screen(kb), first = await settings(s);
  await s.tool('add_layer', {name: 'X'});
  await everything(s);
  assert.equal((await s.text('discard_changes')).failed, false);
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  const fresh = await screen(kb);
  assert.deepEqual(await settings(fresh), first);
  assert.equal((await fresh.tool('list_layers')).length, 5);
});

test('unsaved: 破棄 is done only once the keymap is read again — what is asked right after it is what the keyboard has, however long that read takes (seconds over Bluetooth)', async () => {
  for (const [tool, args] of [['rename_layer', {layer: 1, name: 'Tried'}], ['remove_layer', {layer: 2}], ['add_layer', {}]] as const) {
    const kb = keyboard(), s = await screen(kb), layers = await s.tool('list_layers'), keymap = await s.tool('get_keymap');
    await s.tool(tool, args);
    assert.equal((await s.tool('get_changes')).unsaved, true, tool);
    kb.slow(20);
    assert.equal((await s.text('discard_changes')).failed, false, tool);
    // (The next call comes as soon as the answer is out: the screen has drawn, the keyboard may still be answering.)
    assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []}, tool);
    assert.deepEqual(await s.tool('get_keymap'), keymap, tool);
    assert.deepEqual(await s.tool('list_layers'), layers, tool);
    kb.slow(0);
  }
});

// A call of the AI takes several requests, and so do 保存 and 破棄 (seconds over Bluetooth): the button is pressed while
// a call is under way, or a call comes while the button's work is. Woven together, the save counted everything as
// saved (破棄: as taken back) — the call's change was then on the keyboard, listed nowhere and kept nowhere, or the
// save wrote the value of before over it. They take turns (lib/ai-tools inTurn), so each sees what the other left.
const row = (name: string) => ROWS.find(r => r.name === name)!;
const LATE: {name: string; call: (s: Screen) => Promise<{text: string; failed: boolean}>; read?: (s: any) => unknown; to?: unknown; line?: string}[] = [
  // (A kind the save already has in its list, one it has not, the trackball's own save, one kept on the screen, a key.)
  {name: 'the LED again', call: s => s.text('apply_settings', {device: {led: {brightness: 70}}}), read: s => s.device.led.brightness, to: 70, line: 'LEDの変更'},
  ...['the combo time', 'the trackball', 'power saving'].map(n => ({name: n, call: (s: Screen) => s.text('apply_settings', row(n).change as Record<string, unknown>), read: row(n).read, to: row(n).to, line: row(n).line})),
  {name: 'a key', call: s => s.text('set_keys', {keys: [{layer: 1, position: 3, binding: A}]})},
];
const keyAt = async (s: Screen) => (await s.tool('get_keymap', {layer: 1})).bindings[3];

/** How many requests `work` sends on a screen of its own. */
const requests = async (ready: (s: Screen) => Promise<unknown>, work: (s: Screen) => Promise<unknown>) => {
  const kb = keyboard(), s = await screen(kb);
  await ready(s);
  let n = 0;
  kb.each(() => { n++; });
  await work(s);
  return n;
};

test('unsaved: 保存 or 破棄 pressed while a call of the AI is under way waits for the call — at whichever request of it the button is pressed, the save keeps what the call changed and 破棄 takes it back, and nothing is left unlisted', async () => {
  const ready = async (s: Screen) => { await apply(s, row('the LED').change); await apply(s, row('a hold-tap').change); };
  for (const l of LATE) {
    // Pressed as the call sends its 1st request, its 2nd… its last: every one for the LED, the last three for the
    // others (the call's write is among its last requests; pressed there, the change was lost).
    const count = await requests(ready, l.call);
    assert.ok(count >= 3, `${l.name}: ${count} requests`);
    const points = [...Array(count).keys()].map(i => i + 1).filter(at => l.name === 'the LED again' || at >= count - 2);
    for (const press of ['save', 'discard'] as const) for (const at of points) {
      const kb = keyboard(), s = await screen(kb), first = press === 'discard' ? await settings(s) : null, keyFirst = await keyAt(s);
      await ready(s);
      let n = 0, pressed: Promise<unknown> | undefined;
      kb.each(() => { if (++n === at) pressed = (press === 'save' ? s.save() : s.discard()).catch(e => e); });
      // (These calls last longer than the moment the button's work gives the screen to draw: waiting for the call is
      // told from waiting a moment. The trackball's requests and a key's are none of those the save bar's kinds
      // count — lib/use-runtime settled() — so only the turn makes the button wait for them.)
      kb.slow(l.name === 'the LED again' ? 12 : ['the trackball', 'a key'].includes(l.name) ? 40 : 3);
      const said = await l.call(s);
      kb.each(null);
      const what = `${l.name}, ${press} pressed at request ${at} of ${count} of the call`;
      assert.ok(pressed, what);
      const done = await pressed;
      kb.slow(0);
      assert.equal(said.failed, false, `${what}: ${said.text}`);
      assert.equal(done, press === 'save' ? null : true, what);
      assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []}, what);
      const shown = await settings(s), keyShown = await keyAt(s);
      if (press === 'discard') { assert.deepEqual(shown, first, what); assert.deepEqual(keyShown, keyFirst, what); }
      else if (l.read) assert.deepEqual(l.read(shown), l.to, what);
      else assert.deepEqual(keyShown, A, what);
      // What the screen shows is what the keyboard keeps over power-off.
      await kb.dropTried();
      const fresh = await screen(kb);
      assert.deepEqual(await settings(fresh), shown, `${what}: after power-off`);
      assert.deepEqual(await keyAt(fresh), keyShown, `${what}: the key after power-off`);
    }
  }
});

test('unsaved: a call of the AI that comes while 保存 or 破棄 is under way waits for it — a change is made afterwards, is the one thing listed and is not kept until the next save; a read answers with what is left', async () => {
  // (A key, a layer's name, two kinds tried on the keyboard and the trackball: the save and 破棄 send a request for
  // each, and 破棄 reads the keymap again for the name.)
  const ready = async (s: Screen) => {
    await s.tool('set_keys', {keys: [{layer: 2, position: 5, binding: B}]}); await s.tool('rename_layer', {layer: 2, name: 'Tried'});
    await apply(s, row('the LED').change); await apply(s, row('a hold-tap').change); await apply(s, {pointer: [{name: 'central', scaleDivisor: 2}]});
  };
  const calls = [...LATE.filter(x => ['the LED again', 'a key'].includes(x.name)), {name: 'a read', call: (s: Screen) => s.text('get_changes'), reads: true}];
  for (const press of ['save', 'discard'] as const) {
    const count = await requests(ready, s => (press === 'save' ? s.save() : s.discard()));
    assert.ok(count >= 3, `${press}: ${count} requests`);
    // The call comes as the first request of the save is sent, one in the middle, and the last.
    for (const l of calls as (typeof LATE[number] & {reads?: boolean})[]) for (const at of [1, Math.ceil(count / 2), count]) {
      const kb = keyboard(), s = await screen(kb), first = await settings(s);
      await ready(s);
      const before = await settings(s);
      let n = 0, called: Promise<{text: string; failed: boolean}> | undefined;
      kb.each(() => { if (++n === at) called = l.call(s); });
      kb.slow(3);
      const done = await (press === 'save' ? s.save() : s.discard()).catch(e => e);
      kb.each(null);
      const what = `${l.name}, called at request ${at} of ${count} of ${press}`;
      assert.ok(called, what);
      const said = await called;
      kb.slow(0);
      assert.equal(done, press === 'save' ? null : true, what);
      assert.equal(said.failed, false, `${what}: ${said.text}`);
      // (Not the list of before, nor of halfway through: the save and 破棄 leave nothing.)
      if (l.reads) { assert.deepEqual(JSON.parse(said.text), {unsaved: false, keys: [], other: []}, what); continue; }
      const c = await s.tool('get_changes'), shown = await settings(s);
      assert.equal(c.keys.length, l.line ? 0 : 1, what);
      assert.deepEqual(c.other, l.line ? [l.line] : [], what);
      if (l.read) assert.deepEqual(l.read(shown), l.to, what); else assert.deepEqual(await keyAt(s), A, what);
      // Over power-off: what was saved (or, after 破棄, what the keyboard had), without the call's change.
      await kb.dropTried();
      const fresh = await screen(kb);
      assert.deepEqual(await settings(fresh), press === 'save' ? before : first, `${what}: after power-off`);
      assert.notDeepEqual(await keyAt(fresh), A, `${what}: the key after power-off`);
    }
  }
});

/**
 * Changes as the pages make them (their handlers' own lines): the request, then the note that the change waits for
 * the save — until the answer comes, the keyboard is about to have a change the screen does not list yet. `held`: kept
 * on the screen until the save (no request). `ready`: what the page shows before (it has read it).
 */
type PageChange = {name: string; held?: boolean; ready: (s: Screen) => Promise<any>; make: (s: Screen, was: any) => Promise<unknown>; read: (all: any) => unknown; to: unknown; line: string;
  /** The save and 破棄 wait for it: sent through the clients the save bar's kinds use (lib/use-runtime), or in the trackball's own line of requests (lib/use-module-settings). `stays`: 破棄 leaves it on the keyboard (see the macro). */
  waited?: boolean; stays?: boolean};
const KP_B = {behaviorId: 1, param1: 0x70005, param2: 0};
const PAGE: PageChange[] = [
  // 判定時間 (TimingPage): the number box of the combo time, a hold-tap's slider.
  {name: 'the combo time', ready: async () => 50, make: async (s, was) => { await setComboTimeout(s.now.runtime.clients.combo!, 60); s.now.runtime.change('combo', 'timeout', was, 60); },
    read: s => s.timing.comboMs, to: 60, line: 'コンボの変更', waited: true},
  {name: 'a hold-tap', ready: async s => (await readHoldTaps(s.now.runtime.clients.holdTap!)).list.find((h: any) => h.name === 'mod_tap')!.current,
    make: async (s, was) => { const next = await setHoldTap(s.now.runtime.clients.holdTap!, 'mod_tap', {...was, tappingTermMs: 250}); s.now.runtime.change('holdTap', 'mod_tap', was, next.list.find((h: any) => h.name === 'mod_tap')?.current); },
    read: s => s.holdTaps[0].params.tappingTermMs, to: 250, line: '長押しの判定時間の変更', waited: true},
  // タップダンス (ComboPage): two taps of one — a request and a note for each.
  {name: 'a tap dance\'s taps', ready: async s => (await readTapDances(s.now.runtime.clients.tapdance!)).list[0].taps,
    make: async (s, was) => { for (const i of [0, 1]) { await setTap(s.now.runtime.clients.tapdance!, 0, (i + 1) as 1 | 2, KP_B); s.now.runtime.change('tapdance', `0:${i}`, was[i], KP_B); } },
    read: s => s.tapdances[0].taps.map((x: any) => x?.usage ?? null), to: [5, 5, null], line: 'タップダンスの変更', waited: true},
  // マクロ (ComboPage): one made — its request, the list read again, then the note with the way to remove it; and as
  // when the list does not tell its slot (noted by its kind alone: 破棄 then leaves it on the keyboard, empty).
  {name: 'a macro made', ready: async () => null, make: async s => {
    const c = s.now.runtime.clients.macro!;
    await createMacro(c, 'made'); const slot = (await readMacros(c)).macros.find((m: any) => m.name === 'made')!.slot;
    s.now.runtime.create('macro', slot, async () => { const now = (await readMacros(c)).macros.find((m: any) => m.slot === slot); if (now) await deleteMacro(c, now.name); });
  }, read: s => s.macros.some((m: any) => m.name === 'made'), to: true, line: 'マクロの変更', waited: true},
  {name: 'a macro made, its slot not told', ready: async () => null, make: async s => { await createMacro(s.now.runtime.clients.macro!, 'made'); s.now.runtime.mark('macro'); },
    read: s => s.macros.some((m: any) => m.name === 'made'), to: true, line: 'マクロの変更', waited: true, stays: true},
  // モジュール (ModulePanel): the trackball's speed.
  {name: 'the trackball', ready: async s => { await s.now.moduleSettings.loadPointer(); await s.settle(); return s.now.moduleSettings.processors!.find((x: any) => x.name === 'central'); },
    make: (s, was) => s.now.moduleSettings.setPointer(pointerSetters.scale(was.id, 2, 1), was), read: s => s.pointer[0].scaleMultiplier, to: 2, line: 'トラックボールの設定', waited: true},
  // 本体: the ball's ratio — tried on the keyboard at once (in memory), and kept for the save with the way back.
  {name: 'the ball\'s ratio', ready: async () => 100, make: async (s, was) => { const kb = s.keyboard; await kb.paw.write('y_percent', 0, 150, false); s.now.runtime.stage('device', 'paw:y_percent:0', was, 150, {store: 'paw', key: 'y_percent', source: 0}); },
    read: s => s.ballRatio[0].value, to: 150, line: '本体の設定の変更'},
  // 本体 and LED: the time before power saving, the LED's brightness — kept on the screen until the save.
  {name: 'power saving', held: true, ready: s => readActivity(s.now.clientOf('activity')!),
    make: async (s, was) => { const power = s.now.clientOf('activity')!, next = {...was, idleMs: 360000}; s.now.runtime.stage('power', 'activity', was, next, () => writeActivity(power, next)); },
    read: s => s.device.power.idleMs, to: 360000, line: '省電力の変更'},
  {name: 'the LED', held: true, ready: async s => (s.now.runtime.draft('statusLed') as any)?.set.config ?? (await readLed(s.now.clientOf('statusLed')!)).current,
    make: async (s, was) => { const next = {...was, brightness: 60}; s.now.runtime.setDraft('statusLed', {set: {config: next, persist: true}}); s.now.runtime.change('statusLed', 'config', was, next); },
    read: s => s.device.led.brightness, to: 60, line: 'LEDの変更'},
];
const NOTHING = {unsaved: false, keys: [], other: []};

test('unsaved: 保存 or 破棄 pressed while a change made on a page is still on its way to the keyboard waits for it — whatever else waits for the save, the save keeps the change and 破棄 (the user\'s, the AI\'s) takes it back, and nothing is left unlisted', async () => {
  // What already waits, so that the save bar is there to press: another kind tried on the keyboard, one kept on the screen, a key,
  // the trackball (another one's value: with nothing of the trackball waiting, the save left the trackball out).
  const WAITING: [string, (s: Screen) => Promise<unknown>][] = [
    ['a macro', s => apply(s, row('a macro').change)], ['a connection\'s layer', s => apply(s, row('a connection\'s layer').change)], ['a key', s => s.tool('set_keys', {keys: [{layer: 2, position: 5, binding: B}]})],
    ['the trackball', s => apply(s, {pointer: [{name: 'periph', scaleDivisor: 2}]})]];
  const PRESS: [string, (s: Screen) => Promise<unknown>, unknown][] = [
    ['save', s => s.save(), null], ['discard', s => s.discard(), true], ['the AI\'s discard', async s => (await s.text('discard_changes')).failed, false]];
  for (const p of PAGE.filter(x => x.waited)) {
    const count = await requests(async s => { (s as any).was = await p.ready(s); }, s => p.make(s, (s as any).was));
    assert.ok(count >= 1, `${p.name}: ${count} requests`);
    for (const [waiting, wait] of WAITING) for (const [press, act, good] of PRESS.filter(([name]) => name === 'save' || !p.stays)) for (let at = 1; at <= count; at++) {
      const kb = keyboard(), s = await screen(kb), first = await settings(s), keyFirst = (await s.tool('get_keymap', {layer: 2})).bindings[5];
      await wait(s);
      const was = await p.ready(s);
      await s.settle();
      let n = 0, pressed: Promise<unknown> | undefined;
      kb.each(() => { if (++n === at) pressed = act(s).catch(e => e); });
      kb.slow(12);
      await p.make(s, was);
      kb.each(null);
      const what = `${p.name} changed on its page, ${press} pressed at request ${at} of ${count} of the change, with ${waiting} waiting`;
      assert.ok(pressed, what);
      const done = await pressed;
      kb.slow(0); await s.settle();
      assert.equal(done, good, what);
      assert.deepEqual(await s.tool('get_changes'), NOTHING, what);
      const shown = await settings(s), keyShown = (await s.tool('get_keymap', {layer: 2})).bindings[5];
      if (press === 'save') assert.deepEqual(p.read(shown), p.to, what);
      else { assert.deepEqual(shown, first, what); assert.deepEqual(keyShown, keyFirst, what); }
      // What the screen shows is what the keyboard keeps over power-off.
      await kb.dropTried();
      const fresh = await screen(kb);
      assert.deepEqual(await settings(fresh), shown, `${what}: after power-off`);
      assert.deepEqual((await fresh.tool('get_keymap', {layer: 2})).bindings[5], keyShown, `${what}: the key after power-off`);
    }
  }
});

// キーマップ (the editor, as its pages call it): a key, a layer's name, a layer added, removed and moved.
const KP_C = {behaviorId: 1, param1: 0x70006, param2: 0};
/**
 * What the drawing shows: each layer's id, name and key labels. (A layer with no name is drawn with none until the
 * keymap is read again, and as "Layer <id>" from then on: taken as the same name here.)
 */
const drawn = (s: Screen): [number, string, string[]][] => s.now.ctx.snapshot!.layers.map((l: any) => [l.id, l.name || `Layer ${l.id}`, l.labels]);
const KEYMAP: {name: string; make: (s: Screen) => Promise<unknown>; kept: (now: [number, string, string[]][], first: [number, string, string[]][]) => boolean}[] = [
  {name: 'a key', make: s => s.now.edit.apply(s.now.edit.layers[0].id, 7, KP_C), kept: (now, first) => now[0][2][7] === 'C' && first[0][2][7] !== 'C'},
  {name: 'a layer\'s name', make: s => s.now.edit.renameLayer(s.now.edit.layers[1].id, 'Renamed'), kept: now => now[1][1] === 'Renamed'},
  {name: 'a layer added', make: s => s.now.edit.addLayer(), kept: (now, first) => now.length === first.length + 1},
  {name: 'a layer removed', make: s => s.now.edit.removeLayer(3), kept: (now, first) => now.length === first.length - 1 && !now.some(l => l[0] === first[3][0])},
  {name: 'a layer moved', make: s => s.now.edit.moveLayer(1, 2), kept: (now, first) => now[1][0] === first[2][0] && now[2][0] === first[1][0]},
];

test('unsaved: 保存 or 破棄 coming while a key or a layer changed on its page is still on its way to the keyboard waits for it — the save keeps the change and 破棄 (the user\'s, the AI\'s) takes it back, nothing is left unlisted, and the drawing shows what the keyboard has', async () => {
  // (With another key waiting, 破棄 put back the keys it knew of when asked: the one on its way kept its new label
  // on the drawing, the keyboard was back at the old key and nothing was listed. With nothing of the keymap waiting,
  // both left the keymap out.)
  const WAITING: [string, (s: Screen) => Promise<unknown>][] = [
    ['nothing of the keymap', s => apply(s, row('a macro').change)], ['another key', s => s.tool('set_keys', {keys: [{layer: 2, position: 5, binding: B}]})]];
  const PRESS: [string, (s: Screen) => Promise<unknown>, unknown][] = [
    ['save', s => s.save(), null], ['discard', s => s.discard(), true], ['the AI\'s discard', async s => (await s.text('discard_changes')).failed, false]];
  for (const p of KEYMAP) {
    const count = await requests(async () => {}, s => p.make(s));
    assert.ok(count >= 1, `${p.name}: ${count} requests`);
    for (const [waiting, wait] of WAITING) for (const [press, act, good] of PRESS) for (let at = 1; at <= count; at++) {
      const kb = keyboard(), s = await screen(kb), first = drawn(s), keymapFirst = await s.tool('get_keymap');
      await wait(s);
      await s.settle();
      let n = 0, pressed: Promise<unknown> | undefined;
      kb.each(() => { if (++n === at) pressed = act(s).catch(e => e); });
      kb.slow(12);
      await p.make(s);
      kb.each(null);
      const what = `${p.name} changed on its page, ${press} at request ${at} of ${count} of the change, with ${waiting} waiting`;
      assert.ok(pressed, what);
      const done = await pressed;
      kb.slow(0); await s.settle();
      assert.equal(done, good, what);
      assert.deepEqual(await s.tool('get_changes'), NOTHING, what);
      const shown = drawn(s), keymap = await s.tool('get_keymap');
      if (press === 'save') assert.ok(p.kept(shown, first), `${what}: ${JSON.stringify(shown.map(l => l.slice(0, 2)))}`);
      else { assert.deepEqual(shown, first, what); assert.deepEqual(keymap, keymapFirst, what); }
      // What the screen shows is what the keyboard has, and keeps over power-off.
      await kb.dropTried();
      const fresh = await screen(kb);
      assert.deepEqual(drawn(fresh), shown, `${what}: the drawing after power-off`);
      assert.deepEqual(await fresh.tool('get_keymap'), keymap, `${what}: the keymap after power-off`);
    }
  }
});

test('unsaved: 破棄 goes by the keymap as it is when its turn comes — also when asked by a screen drawn before a save, or before the keymap was read again', async () => {
  // (The editor's queued writes read the latest state. A 破棄 going by the saved keymap of the render it was asked in
  // put a key saved since back on the drawing; going by "the keyboard had no changes of its own" of that render, it
  // left the drawing at a key the keyboard no longer had.)
  {
    // Asked by the screen as drawn before a save: the key saved since stays, the one changed after it goes back.
    const kb = keyboard(), s = await screen(kb);
    await s.now.edit.apply(s.now.edit.layers[0].id, 7, KP_C); await s.settle();
    const before = s.now.edit;
    assert.equal(await s.save(), null);
    const saved = drawn(s);
    await s.now.edit.apply(s.now.edit.layers[0].id, 8, KP_C); await s.settle();
    assert.notDeepEqual(drawn(s), saved, 'the second key did not change, so this checks nothing');
    assert.equal(await before.discard(), true); await s.settle();
    assert.deepEqual(await s.tool('get_changes'), NOTHING);
    assert.deepEqual(drawn(s), saved);
    await kb.dropTried();
    assert.deepEqual(drawn(await screen(kb)), saved, 'the drawing after power-off');
  }
  {
    // Asked by the screen as drawn before the keymap was read again (locked and unlocked): from then on the key
    // tried is a change the keyboard has of its own, which no list names — it goes back on the drawing too.
    const kb = keyboard(), s = await screen(kb), first = drawn(s);
    await s.now.edit.apply(s.now.edit.layers[0].id, 7, KP_C); await s.settle();
    const before = s.now.edit;
    await s.lock(); await s.unlock();
    assert.equal(s.now.edit.fromKeyboard, true, 'the keyboard does not say it has changes, so this checks nothing');
    assert.equal(await before.discard(), true); await s.settle();
    assert.deepEqual(await s.tool('get_changes'), NOTHING);
    assert.deepEqual(drawn(s), first);
  }
});

test('unsaved: a change made on a page while 保存 or 破棄 is under way is not lost — whichever request of the save it comes at, what the keyboard has of it is saved by the next save at the latest, and what the page kept for the save is written then', async () => {
  // (A kind tried on the keyboard, the LED, one kept on the screen and the trackball wait: the save and 破棄 send a
  // request for each, and read the trackball again.)
  const ready = async (s: Screen) => {
    await apply(s, row('a macro').change); await apply(s, {device: {led: {showMs: 4000}}}); await apply(s, row('a connection\'s layer').change); await apply(s, {pointer: [{name: 'periph', scaleDivisor: 2}]});
  };
  for (const press of ['save', 'discard'] as const) {
    const count = await requests(ready, s => (press === 'save' ? s.save() : s.discard()));
    assert.ok(count >= 4, `${press}: ${count} requests`);
    for (const p of PAGE) {
      // At every request for the trackball (between the save of its settings and the read that follows, the change
      // was taken for a saved one); the first, one in the middle and the last for the others.
      const points = [...Array(count).keys()].map(i => i + 1).filter(at => p.name === 'the trackball' || [1, Math.ceil(count / 2), count].includes(at));
      for (const at of points) {
        const kb = keyboard(), s = await screen(kb);
        await ready(s);
        const was = await p.ready(s);
        await s.settle();
        let n = 0, made: Promise<unknown> | undefined;
        kb.each(() => { if (++n === at) made = p.make(s, was).catch(e => e); });
        kb.slow(3);
        const done = await (press === 'save' ? s.save() : s.discard()).catch(e => e);
        kb.each(null);
        const what = `${p.name} changed on its page at request ${at} of ${count} of ${press}`;
        assert.ok(made, what);
        assert.ok(!((await made) instanceof Error), `${what}: ${await made}`);
        kb.slow(0); await s.settle();
        assert.equal(done, press === 'save' ? null : true, what);
        // The next save leaves nothing: what the screen shows then is what the keyboard keeps over power-off — and
        // the page's change is in it (after 破棄, one tried on the keyboard may have been taken back with the rest).
        assert.equal(await s.save(), null, what);
        assert.deepEqual(await s.tool('get_changes'), NOTHING, what);
        const shown = await settings(s);
        if (press === 'save' || p.held) assert.deepEqual(p.read(shown), p.to, what);
        await kb.dropTried();
        assert.deepEqual(await settings(await screen(kb)), shown, `${what}: after power-off`);
      }
    }
  }
});

test('unsaved: what a page notes while 保存 or 破棄 runs is noted after it, in the order made — a change kept and dropped again is not listed, one made and removed again neither, one made is', async () => {
  for (const press of ['save', 'discard'] as const) {
    const kb = keyboard(), s = await screen(kb);
    await apply(s, row('a macro').change);
    const power = s.now.clientOf('activity')!, times = await readActivity(power), next = {...times, idleMs: 360000};
    let n = 0;
    kb.each(() => {
      if (++n !== 1) return;
      const {runtime} = s.now;
      // Kept for the save, then dropped (the keyboard was changed another way); made, then removed; one made that
      // stays; and a kind noted alone.
      runtime.stage('power', 'activity', times, next, () => writeActivity(power, next)); runtime.unstage('power', 'activity');
      runtime.create('tapdance', 7, async () => {}); runtime.dropped('tapdance', 7);
      runtime.create('holdTap', 3, async () => {});
      runtime.mark('combo');
    });
    kb.slow(3);
    assert.equal(await (press === 'save' ? s.save() : s.discard()), press === 'save' ? null : true, press);
    kb.each(null); kb.slow(0);
    assert.equal(n > 0, true, press);
    assert.deepEqual(await changes(s), ['コンボの変更', '長押しの判定時間の変更'], press);
    const from = kb.sent.length;
    assert.equal(await s.save(), null, press);
    assert.deepEqual(WRITES(kb, from), ['cormoran__runtime_combo/save', 'keeb__hold_tap/save'], `${press}: the next save writes only for the kinds noted`);
    assert.deepEqual(await s.tool('get_changes'), NOTHING, press);
  }
});

test('unsaved: a change tried on the keyboard while a save runs stays listed when the page changes it back (the save may have kept it), and one kept on the screen is compared with what the save wrote', async () => {
  // The macros' save goes first, then the tap dances': the page's first tap reaches the keyboard between the two, and
  // is kept by the save; the second comes after it.
  const kb = keyboard(), s = await screen(kb);
  await apply(s, row('a macro').change); await apply(s, row('the tap dance time').change);
  const p = PAGE.find(x => x.name === 'a tap dance\'s taps')!, was = await p.ready(s);
  await s.settle();
  let n = 0, made: Promise<unknown> | undefined;
  kb.each(() => { if (++n === 1) made = p.make(s, was); });
  kb.slow(3);
  assert.equal(await s.save(), null);
  kb.each(null); await made; kb.slow(0); await s.settle();
  // The page puts both taps back (its handler again: the request, then the note).
  for (const i of [0, 1]) { await setTap(s.now.runtime.clients.tapdance!, 0, (i + 1) as 1 | 2, was[i]); s.now.runtime.change('tapdance', `0:${i}`, KP_B, was[i]); }
  await s.settle();
  const listed = await changes(s), shown = await settings(s);
  await kb.dropTried();
  const kept = await settings(await screen(kb));
  assert.notDeepEqual(kept.tapdances, shown.tapdances, 'the save kept the first tap of the page\'s change (else this checks nothing)');
  assert.deepEqual(listed, ['タップダンスの変更'], 'what the keyboard keeps is not what it has now: it stays listed');

  // Kept on the screen: 6 minutes wait for the save; while it is written the page asks for 7 (it has read 5).
  const kb2 = keyboard(), s2 = await screen(kb2);
  await apply(s2, row('power saving').change);
  const power = s2.now.clientOf('activity')!, times = await readActivity(power), seven = {...times, idleMs: 420000};
  let m = 0;
  kb2.each(() => { if (++m === 1) s2.now.runtime.stage('power', 'activity', times, seven, () => writeActivity(power, seven)); });
  assert.equal(await s2.save(), null);
  kb2.each(null);
  assert.equal(m > 0, true);
  assert.deepEqual(await changes(s2), ['省電力の変更']);
  // The page reads the keyboard again (6 now), and the user picks 5 again: not what the keyboard has.
  const now = await readActivity(power);
  assert.equal(now.idleMs, 360000);
  s2.now.runtime.stage('power', 'activity', now, times, () => writeActivity(power, times));
  await s2.settle();
  assert.deepEqual(await changes(s2), ['省電力の変更']);
  assert.equal(await s2.save(), null);
  assert.equal((await settings(s2)).device.power.idleMs, 300000);
  assert.equal((await settings(await screen(kb2))).device.power.idleMs, 300000);
});

test('unsaved: an encoder\'s turn or sensitivity changed on its page while the save writes the encoders\' is not dropped — the screen keeps showing it, and the next save at the latest writes it', async () => {
  const KEY = (usage: number) => ({behaviorId: 1, param1: 0x70000 + usage, param2: 0}), NONE = {behaviorId: 0, param1: 0, param2: 0};
  const AT = ['setLayerCwBinding', 'setLayerCcwBinding', 'setSensorClicks'];
  const EDITS: {name: string; edit: (s: Screen) => void; then?: (s: Screen) => void; read: (all: any) => unknown; to: unknown; at?: string[]}[] = [
    {name: 'another turn', edit: s => s.now.moduleSettings.setTurn(0, 2, 'cw', KEY(4), 0), read: all => all.encoders[0].layers[2].cw?.usage ?? null, to: 4},
    // (the one the save is writing, or has just written: compared with what was written from then on — put back to
    // what the keyboard had before the save, after it, is a change again)
    {name: 'the turn being written', edit: s => s.now.moduleSettings.setTurn(0, 1, 'cw', KEY(6), 0), read: all => all.encoders[0].layers[1].cw?.usage ?? null, to: 6},
    {name: 'the turn being written, and put back after the save', edit: s => s.now.moduleSettings.setTurn(0, 1, 'cw', KEY(6), 0), then: s => s.now.moduleSettings.setTurn(0, 1, 'cw', NONE, 0),
      read: all => all.encoders[0].layers[1].cw?.usage ?? null, to: null},
    {name: 'the turn being written, put back', edit: s => s.now.moduleSettings.setTurn(0, 1, 'cw', NONE, 0), read: all => all.encoders[0].layers[1].cw?.usage ?? null, to: null},
    {name: 'the sensitivity of another', edit: s => s.now.moduleSettings.setClicks(0, 3), read: all => all.encoders[0].clicks, to: 3},
    {name: 'the sensitivity being written', edit: s => s.now.moduleSettings.setClicks(1, 4), read: all => all.encoders[1].clicks, to: 4},
    // (put back before it is written, there is nothing to write: only while it is)
    {name: 'the sensitivity being written, put back', edit: s => s.now.moduleSettings.setClicks(1, 1), read: all => all.encoders[1].clicks, to: 1, at: ['setSensorClicks']},
  ];
  for (const e of EDITS) for (const at of e.at ?? AT) {
    const kb = keyboard(), s = await screen(kb);
    await apply(s, row('an encoder\'s turn').change); await apply(s, row('an encoder\'s sensitivity').change);
    await s.now.moduleSettings.loadTurns(0); await s.now.moduleSettings.loadClicks(); await s.settle();
    // The page's change comes while the save's write is under way, by the screen as it is drawn then (as a click is).
    let edited: Promise<unknown> | undefined;
    kb.each(() => { if (!edited && kb.sent.at(-1)?.request === at) edited = s.settle().then(() => e.edit(s)); });
    kb.slow(15);
    assert.equal(await s.save(), null);
    kb.each(null); kb.slow(0);
    const what = `${e.name}, changed while the save sends ${at}`;
    assert.ok(edited, what);
    await edited; await s.settle();
    if (e.then) { e.then(s); await s.settle(); }
    assert.deepEqual(e.read(await settings(s)), e.to, `${what}: what the screen shows after the save`);
    assert.equal(await s.save(), null, what);
    assert.deepEqual(await s.tool('get_changes'), NOTHING, what);
    const shown = await settings(s);
    assert.deepEqual(e.read(shown), e.to, what);
    // (What the first save wrote is there too, where the page did not change it again.)
    assert.equal(shown.encoders[0].layers[1].ccw?.usage, 5, what);
    assert.deepEqual(await settings(await screen(kb)), shown, `${what}: on the keyboard`);
  }
});

test('unsaved: what a page notes while a save runs is still noted when the save fails partway', async () => {
  const kb = keyboard(), s = await screen(kb);
  await apply(s, {connection: {priority: 1}, device: {power: {idleMs: 360000}}});
  kb.failing(x => x.request === 'setActivitySettings');
  let n = 0;
  kb.each(() => { if (++n === 1) s.now.runtime.mark('combo'); });
  await assert.rejects(s.save(), /通信がタイムアウトしました/);
  kb.each(null); kb.failing(null);
  await s.settle();
  assert.deepEqual(s.now.unsaved, ['コンボの変更', '省電力の変更']);
  assert.equal(await s.save(), null);
  assert.deepEqual(s.now.unsaved, []);
});

test('inTurn starts its work once the one under way has ended, however long that takes, and once the screen has drawn what that one changed', async () => {
  const {inTurn} = await import('../src/lib/ai-tools.ts');
  // (`settled` says at once that no change of a page is on its way: the turn alone holds the work back.)
  const order: string[] = [];
  let release!: () => void;
  const first = inTurn(() => new Promise<void>(done => { release = done; }).then(() => { order.push('the first ended'); }));
  const second = inTurn(async () => { order.push('the second'); }, async () => false);
  await new Promise(done => setTimeout(done, 80));
  assert.deepEqual(order, [], 'longer than the moment given to the screen: the second has not started');
  release();
  await first; await second;
  assert.deepEqual(order, ['the first ended', 'the second']);
  // A screen that draws 10 ms after a change: the work that follows reads it drawn.
  let drawn = false;
  const changes = inTurn(async () => { setTimeout(() => { drawn = true; }, 10); });
  const reads = inTurn(async () => drawn, async () => false);
  await changes;
  assert.equal(await reads, true);
});

test('inTurn starts its work once `settled` says the page\'s own change is on the keyboard, then gives the screen a moment to draw it', async () => {
  const {inTurn} = await import('../src/lib/ai-tools.ts');
  const order: string[] = [];
  let release!: (waited: boolean) => void;
  const gate = new Promise<boolean>(done => { release = done; });
  const work = inTurn(async () => { order.push('work'); }, () => { order.push('asked'); return gate; });
  await new Promise(done => setTimeout(done, 20));
  assert.deepEqual(order, ['asked']);
  const from = Date.now();
  release(true);
  await work;
  assert.deepEqual(order, ['asked', 'work']);
  assert.ok(Date.now() - from >= 25, `the work started ${Date.now() - from} ms after the page's change was done`);
});

test('unsaved: when a request of 破棄 gets no answer, the rest is still taken back, and 破棄 again finishes it', async () => {
  const kb = keyboard(), s = await screen(kb), first = await settings(s);
  await everything(s);
  await apply(s, {macros: [{name: 'new', steps: [{kind: 'delay', ms: 10}]}], tapdances: [{name: 'new-td', taps: [A, B]}]});
  kb.failing(x => x.to === 'keeb__hold_tap' && x.request === 'discard');
  const sent = kb.sent.length, r = await s.text('discard_changes');
  assert.equal(r.failed, true);
  assert.equal(r.text, 'Failed: 通信がタイムアウトしました\nThe other unsaved changes were taken back. get_changes lists what is still not saved; discard_changes again finishes it.');
  // The trackball (after the failed one in the order) is back; what could not be taken back is still listed.
  assert.equal((await settings(await screen(kb))).pointer[0].scaleMultiplier, 1);
  assert.ok((await changes(s)).includes('長押しの判定時間の変更'));
  kb.failing(null);
  assert.equal((await s.text('discard_changes')).failed, false);
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  assert.deepEqual(await settings(await screen(kb)), first);
  // The macro and the tap dance made before were removed once, not again by the second 破棄.
  assert.equal(kb.since(sent, 'deleteMacro').length, 1);
  assert.equal(kb.sent.slice(sent).filter(x => x.request === 'delete').length, 1);
});

test('unsaved: a change that fails partway leaves what went through listed, and 破棄 takes it back', async () => {
  // Each row: a change of several requests, the request that gets no answer (the n-th of that name), and the line listed.
  const rows: {name: string; change: object; to?: string; fail: string; nth: number; line: string}[] = [
    {name: 'combos', change: {combos: [{keys: [0, 1], binding: A}, {keys: [2, 3], binding: B}]}, fail: 'setCombo', nth: 2, line: 'コンボの変更'},
    {name: 'a macro\'s steps', change: {macros: [{name: '署名', steps: [{kind: 'text', text: 'One'}, {kind: 'text', text: 'Two'}, {kind: 'delay', ms: 5}]}]}, fail: 'setMacroStep', nth: 2, line: 'マクロの変更'},
    {name: 'a tap dance\'s taps', change: {tapdances: [{name: 'Q / 2回 Esc', taps: [B, A, A]}]}, to: 'cormoran__runtime_tapdance', fail: 'set', nth: 2, line: 'タップダンスの変更'},
    {name: 'hold-taps', change: {holdTaps: [{name: 'mod_tap', params: {tappingTermMs: 250}}, {name: 'layer_tap', params: {tappingTermMs: 250}}]}, to: 'keeb__hold_tap', fail: 'set', nth: 2, line: '長押しの判定時間の変更'},
    {name: 'the trackball', change: {pointer: [{name: 'central', scaleMultiplier: 3, xInvert: true}]}, fail: 'setXInvert', nth: 1, line: 'トラックボールの設定'},
  ];
  for (const r of rows) {
    const kb = keyboard(), s = await screen(kb), first = await settings(s);
    let n = 0;
    kb.failing(x => x.request === r.fail && (!r.to || x.to === r.to) && ++n === r.nth);
    const said = await s.text('apply_settings', r.change as Record<string, unknown>);
    kb.failing(null);
    assert.equal(said.failed, true, `${r.name}: ${said.text}`);
    assert.match(said.text, /^Failed: 通信がタイムアウトしました — it stopped partway, so some of \w+ may already be changed: get_changes lists what is not saved, and discard_changes takes it all back\. \(the last request to the keyboard: [^)]+\)$/, r.name);
    // Part of it is on the keyboard…
    assert.notDeepEqual(await settings(await screen(kb)), first, `${r.name}: nothing went through, so this row checks nothing`);
    // …and listed, so the user (or the AI) can take it back.
    assert.deepEqual(await changes(s), [r.line], r.name);
    assert.equal((await s.text('discard_changes')).failed, false, r.name);
    assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []}, r.name);
    assert.deepEqual(await settings(await screen(kb)), first, `${r.name}: the keyboard after 破棄`);
  }
});

test('unsaved: a request that arrived with its answer lost leaves the change listed — on the next connection too, a timeout closing this one — and 破棄 takes it back', async () => {
  // Each row: a change of one request, which reaches the keyboard and gets no answer.
  const rows: {name: string; change: object; to?: string; fail: string; line: string}[] = [
    {name: 'the combo time', change: {timing: {comboMs: 60}}, fail: 'setTimeoutMs', line: 'コンボの変更'},
    {name: 'the tap dance time', change: {timing: {tapMs: 250}}, fail: 'setInterval', line: 'タップダンスの変更'},
    {name: 'a combo', change: {combos: [{keys: [0, 1], binding: A}]}, fail: 'setCombo', line: 'コンボの変更'},
    {name: 'a macro\'s steps', change: {macros: [{name: '署名', steps: [{kind: 'text', text: 'Yo'}]}]}, fail: 'setMacroStep', line: 'マクロの変更'},
    {name: 'a tap dance\'s tap', change: {tapdances: [{name: 'Q / 2回 Esc', taps: [B]}]}, to: 'cormoran__runtime_tapdance', fail: 'set', line: 'タップダンスの変更'},
    {name: 'a hold-tap', change: {holdTaps: [{name: 'mod_tap', params: {tappingTermMs: 250}}]}, to: 'keeb__hold_tap', fail: 'set', line: '長押しの判定時間の変更'},
    {name: 'the LED', change: {device: {led: {brightness: 60}}}, to: 'keeb__status_led', fail: 'set', line: 'LEDの変更'},
    {name: 'the trackball', change: {pointer: [{name: 'central', scaleMultiplier: 2}]}, fail: 'setScaleMultiplier', line: 'トラックボールの設定'},
    {name: 'the ball\'s ratio', change: {ballRatio: [{source: 0, value: 150}]}, to: 'paw', fail: 'write y_percent (in memory)', line: '本体の設定の変更'},
    {name: 'the ball straightened', change: {ballStraighten: [{name: 'central', value: 60}]}, to: 'straighten', fail: 'write central (in memory)', line: '本体の設定の変更'},
  ];
  for (const again of [false, true]) for (const r of rows) {
    const name = `${r.name}${again ? ', on the next connection' : ''}`;
    const kb = keyboard(), s = await screen(kb), first = await settings(s);
    let n = 0;
    kb.failing(x => x.request === r.fail && (!r.to || x.to === r.to) && ++n === 1, true);
    const said = await s.text('apply_settings', r.change as Record<string, unknown>);
    kb.failing(null);
    assert.equal(said.failed, true, `${name}: ${said.text}`);
    assert.equal(n, 1, `${name}: the request was not sent, so this row checks nothing`);
    assert.match(said.text, /^Failed: 通信がタイムアウトしました — it stopped partway, so some of \w+ may already be changed: /, name);
    if (again) { await s.disconnect(); await s.connect(); }
    assert.notDeepEqual(await settings(await screen(kb)), first, `${name}: the request did not arrive, so this row checks nothing`);
    assert.deepEqual(await changes(s), [r.line], name);
    assert.equal((await s.text('discard_changes')).failed, false, name);
    assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []}, name);
    assert.deepEqual(await settings(await screen(kb)), first, `${name}: the keyboard after 破棄`);
  }
});

/** The requests a save / 破棄 of everything sends that change the keyboard, in order ("module/request"). */
const WRITES = (kb: ReturnType<typeof keyboard>, from: number) => kb.sent.slice(from).filter(x => !READS.test(x.request)).map(x => `${x.to}/${x.request}`);
const MADE = {macros: [{name: 'new', steps: [{kind: 'delay', ms: 10}]}], tapdances: [{name: 'new-td', taps: [A, B]}]};
/** `act` on a new keyboard with every kind changed, its `nth` writing request arriving with the answer lost. */
const lostAt = async (act: 'save' | 'discard', nth: number) => {
  const kb = keyboard(), s = await screen(kb), first = await settings(s);
  await everything(s); await apply(s, MADE);
  const shown = await settings(s), from = kb.sent.length;
  let n = 0;
  if (nth >= 0) kb.failing(x => !READS.test(x.request) && n++ === nth, true);
  const failed = await (act === 'save' ? s.save() : s.discard()).then(r => (act === 'save' ? r !== null : false), () => true);
  kb.failing(null);
  return {kb, s, first, shown, failed, writes: WRITES(kb, from)};
};

test('unsaved: whichever request of 破棄 loses its answer (the connection closes for it), 破棄 on the next connection finishes', async () => {
  const all = (await lostAt('discard', -1)).writes;
  assert.ok(all.length >= 9, all.join());
  for (const [nth, request] of all.entries()) {
    const {kb, s, first, failed} = await lostAt('discard', nth);
    assert.equal(failed, true, request);
    await s.disconnect(); await s.connect();
    assert.equal(await s.discard(), true, request);
    assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []}, request);
    assert.deepEqual(await settings(await screen(kb)), first, request);
  }
});

test('unsaved: whichever request of the save loses its answer (the connection closes for it), what was tried on the keyboard is saved by the save on the next connection', async () => {
  const all = (await lostAt('save', -1)).writes;
  assert.ok(all.length >= 15, all.join());
  for (const [nth, request] of all.entries()) {
    const {kb, s, first, shown, failed} = await lostAt('save', nth);
    assert.equal(failed, true, request);
    await s.disconnect(); await s.connect();
    assert.equal(await s.save(), null, request);
    assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []}, request);
    await kb.dropTried();
    const now = await settings(await screen(kb));
    // Tried on the keyboard at once: all of it is saved.
    for (const part of ['combos', 'macros', 'tapdances', 'timing', 'holdTaps', 'pointer', 'ballRatio', 'ballStraighten'] as const) assert.deepEqual(now[part], shown[part], `${request}: ${part}`);
    assert.deepEqual(now.device.led, shown.device.led, `${request}: the LED`);
    // Kept on the screen until the save: written up to the request that failed, the rest went with the connection.
    for (const r of ROWS.filter(x => x.kept)) assert.ok([r.read(first), r.read(shown)].some(v => JSON.stringify(v) === JSON.stringify(r.read(now))), `${request}: ${r.name} is ${JSON.stringify(r.read(now))}`);
  }
});

test('unsaved: after the connection dropped with changes tried on the keyboard, they are still listed and 破棄 takes them back', async () => {
  const kb = keyboard(), s = await screen(kb), first = await settings(s);
  await everything(s);
  await s.disconnect();
  await s.connect();
  // The same keyboard, which kept its power: the tried values are still on it. What was only on the screen is gone.
  const listed = await changes(s);
  for (const line of ['コンボの変更', 'マクロの変更', 'タップダンスの変更', '長押しの判定時間の変更', 'LEDの変更', 'トラックボールの設定']) assert.ok(listed.includes(line), `${line} in ${JSON.stringify(listed)}`);
  // (本体の設定の変更: the ball's ratio and straightening, tried in memory.)
  for (const line of KEPT_LINES) assert.equal(listed.includes(line), line === '本体の設定の変更', line);
  assert.equal(await s.discard(), true);
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  assert.deepEqual(await settings(await screen(kb)), first);
});

test('unsaved: after the connection dropped, a macro made on the screen is still listed, and the save keeps it and the trackball tried before', async () => {
  const kb = keyboard(), s = await screen(kb);
  // As コンボ・マクロ's 「＋ マクロを追加」: made on the keyboard, with the way to take it back.
  const macro = s.now.clientOf('macro')!;
  await createMacro(macro, 'made');
  const slot = (await readMacros(macro)).macros.find(m => m.name === 'made')!.slot;
  s.now.runtime.create('macro', slot, () => deleteMacro(macro, 'made'));
  await apply(s, {pointer: [{name: 'central', scaleMultiplier: 2}]});
  await s.disconnect();
  await s.connect();
  assert.deepEqual(await changes(s), ['マクロの変更', 'トラックボールの設定']);
  const sent = kb.sent.length;
  assert.equal(await s.save(), null);
  assert.deepEqual(kb.since(sent, 'save'), ['saveMacros', 'saveAllSettings']);
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  // Saved, not only tried: discarding on the keyboard itself does not take the trackball back.
  await s.keyboardNow('pointer')!.call({discardAllSettings: {}});
  const now = await settings(await screen(kb));
  assert.equal(now.pointer[0].scaleMultiplier, 2);
  assert.ok(now.macros.some((m: any) => m.name === 'made'));
});

test('unsaved: after the connection dropped, 破棄 leaves a macro made before on the keyboard, empty (how to remove it went with the connection); a tap dance made before is gone', async () => {
  // As the firmware: the tap dance module's discard removes what was never saved, the macro module's keeps it with nothing in it.
  // (Removing it by its place or name on the next connection could remove a saved macro of another keyboard.)
  const kb = keyboard(), s = await screen(kb), first = await settings(s);
  await apply(s, MADE);
  await s.disconnect(); await s.connect();
  assert.deepEqual(await changes(s), ['マクロの変更', 'タップダンスの変更']);
  assert.equal(await s.discard(), true);
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  const now = await settings(await screen(kb));
  assert.deepEqual(now.macros, [...first.macros, {name: 'new', steps: []}]);
  assert.deepEqual({...now, macros: first.macros}, first);
});

test('unsaved: after the connection dropped, the trackball is read again (the tried values) and 破棄 still leaves nothing listed', async () => {
  const kb = keyboard(), s = await screen(kb), first = await settings(s);
  await apply(s, {pointer: [{name: 'central', scaleMultiplier: 2}]});
  await s.disconnect();
  await s.connect();
  // The page reads the trackball on the new connection: what it reads is what was tried, not what is saved.
  await s.now.moduleSettings.loadPointer();
  assert.deepEqual(await changes(s), ['トラックボールの設定']);
  assert.equal(await s.discard(), true);
  assert.deepEqual(s.now.unsaved, []);
  assert.deepEqual((await settings(s)).pointer, first.pointer);
  assert.deepEqual((await settings(await screen(kb))).pointer, first.pointer);
});

test('unsaved: the ball\'s ratio moved on the screen is tried at once, and 破棄 puts the saved one back on the keyboard', async () => {
  const kb = keyboard(), s = await screen(kb);
  // As the slider: written in memory, and kept for the save with the way back.
  const slide = async (x: number) => { await kb.paw.write('y_percent', 0, x, false); s.now.runtime.stage('device', 'paw:y_percent:0', 100, x, {store: 'paw', key: 'y_percent', source: 0}); };
  await slide(150); await slide(180);
  assert.equal((await settings(s)).ballRatio[0].value, 180);
  assert.equal(await s.discard(), true);
  assert.equal((await kb.paw.list())[0].value, 100);
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  // The AI's change goes the same way.
  await apply(s, {ballRatio: [{source: 0, value: 150}]});
  assert.equal((await kb.paw.list())[0].value, 150);
  assert.equal((await s.text('discard_changes')).failed, false);
  assert.equal((await kb.paw.list())[0].value, 100);
});

test('unsaved: the ball settings tried before the connection dropped: saved on the next one with the same keyboard, with only what was kept on the screen gone', async () => {
  const kb = keyboard(), s = await screen(kb);
  await apply(s, {ballRatio: [{source: 0, value: 150}], ballStraighten: [{name: 'central', value: 60}], connection: {radio: {txPowerDbm: 0}}});
  await s.disconnect(); await s.connect();
  assert.deepEqual(await changes(s), ['本体の設定の変更']);
  assert.equal(await s.save(), null);
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  await kb.dropTried();
  const now = await settings(await screen(kb));
  assert.deepEqual([now.ballRatio[0].value, now.ballStraighten[0].value, now.connection.radio.txPowerDbm], [150, 60, 8]);
});

test('unsaved: the ball\'s ratio whose try got lost is still the one read and saved — and given the keyboard\'s value again, it is no change', async () => {
  for (const then of ['save', 'back', 'discard'] as const) {
    const kb = keyboard(), s = await screen(kb);
    // The try gets no answer and never arrives; the change was kept for the save before it.
    let n = 0;
    kb.failing(x => x.to === 'paw' && x.request === 'write y_percent (in memory)' && ++n === 1);
    const said = await s.text('apply_settings', {ballRatio: [{source: 0, value: 150}]});
    kb.failing(null);
    assert.equal(said.failed, true, said.text);
    assert.equal(n, 1, 'the try was not sent, so this checks nothing');
    assert.equal((await kb.paw.list())[0].value, 100, 'the try arrived, so this checks nothing');
    assert.deepEqual(await changes(s), ['本体の設定の変更'], then);
    // What is read is what the save writes, not what the keyboard happens to have.
    assert.equal((await settings(s)).ballRatio[0].value, 150, then);
    const from = kb.sent.length;
    if (then === 'save') {
      assert.equal(await s.save(), null);
      await kb.dropTried();
      assert.equal((await settings(await screen(kb))).ballRatio[0].value, 150);
    } else if (then === 'back') {
      // The keyboard's value again: nothing is left to save, and nothing is written.
      await apply(s, {ballRatio: [{source: 0, value: 100}]});
      assert.deepEqual(WRITES(kb, from), []);
      assert.equal((await settings(s)).ballRatio[0].value, 100);
    } else {
      assert.equal((await s.text('discard_changes')).failed, false);
      assert.equal((await settings(s)).ballRatio[0].value, 100);
    }
    assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []}, then);
    assert.equal((await kb.paw.list())[0].value, then === 'save' ? 150 : 100, then);
  }
});

/** The layer names the keyboard itself has now (not what the screen shows), and whether it says it has changes to save. */
const namesOn = async (kb: Keyboard) => ((await kb.session.rpc({keymap: {getKeymap: true}} as never)) as any).keymap.getKeymap.layers.map((l: {name: string}) => l.name) as string[];
const unsavedOn = async (kb: Keyboard) => ((await kb.session.rpc({keymap: {checkUnsavedChanges: true}} as never)) as any).keymap.checkUnsavedChanges as boolean;
const namesSent = (kb: Keyboard, from: number) => kb.core.slice(from).filter(c => c === 'keymap/setLayerProps' || c === 'keymap/discardChanges' || c === 'keymap/saveChanges');
const KEY = {keys: [{layer: 0, position: 3, binding: A}]};

test('unsaved: a renamed layer stays listed when the keymap is read again, 保存 keeps it and 破棄 puts the name back on the keyboard — which itself counts no name as unsaved and discards none it never saved', async () => {
  const kb = keyboard(), first = await namesOn(kb);
  // The sample keyboard does as the firmware.
  await kb.session.rpc({keymap: {setLayerProps: {layerId: 1, name: 'Tried'}}} as never);
  assert.equal(await unsavedOn(kb), false, 'a name is not counted as unsaved');
  await kb.session.rpc({keymap: {discardChanges: true}} as never);
  assert.equal((await namesOn(kb))[1], 'Tried', 'nor discarded');
  kb.session.restart();
  assert.deepEqual(await namesOn(kb), first);

  const s = await screen(kb), lines = ['名前を変更：Mouse Layer → Nav', '名前を変更：Number Layer → Sym2'];
  for (const [what, between] of [
    ['at once', async () => {}],
    ['after the keyboard was locked and unlocked (its keymap read again)', async () => { await s.lock(); await s.unlock(); }],
    ['after connecting again to the keyboard, which kept its power', async () => { await s.disconnect(); await s.connect(); }],
  ] as const) {
    await s.tool('rename_layer', {layer: 1, name: 'Nav'});
    await s.tool('rename_layer', {layer: 2, name: 'Sym'});
    await s.tool('rename_layer', {layer: 2, name: 'Sym2'});
    await between();
    assert.deepEqual((await namesOn(kb)).slice(1, 3), ['Nav', 'Sym2'], what);
    assert.deepEqual(await s.tool('get_changes'), {unsaved: true, keys: [], other: lines}, what);
    const from = kb.core.length;
    assert.equal(await s.discard(), true, what);
    assert.deepEqual(await namesOn(kb), first, what);
    assert.deepEqual((await s.tool('list_layers')).map((l: {name: string}) => l.name), first, what);
    assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []}, what);
    // Put back before the keyboard's own discard.
    assert.deepEqual(namesSent(kb, from), ['keymap/setLayerProps', 'keymap/setLayerProps', 'keymap/discardChanges'], what);
  }

  // 保存 keeps a name given before the keymap was read again: the keyboard alone would not say there is one to save.
  await s.tool('rename_layer', {layer: 1, name: 'Kept'});
  await s.lock(); await s.unlock();
  assert.deepEqual(await changes(s), ['名前を変更：Mouse Layer → Kept']);
  const from = kb.core.length;
  assert.equal(await s.save(), null);
  assert.deepEqual(namesSent(kb, from), ['keymap/saveChanges']);
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  // Saved, it is the layer's name: read again, it is not listed any more.
  await s.lock(); await s.unlock();
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  await kb.dropTried();
  assert.equal((await namesOn(kb))[1], 'Kept', 'the name is kept over a restart');

  // A name saved once is the keyboard's to load again; one changed back by hand leaves nothing to save.
  const t = await screen(kb);
  await t.tool('rename_layer', {layer: 1, name: 'Later'});
  assert.equal(await t.discard(), true);
  assert.equal((await namesOn(kb))[1], 'Kept');
  await t.tool('rename_layer', {layer: 2, name: 'Once'});
  await t.tool('rename_layer', {layer: 2, name: first[2]});
  assert.deepEqual(await t.tool('get_changes'), {unsaved: false, keys: [], other: []});
  // A name that went with a restart is not listed when the keymap is read again, and nothing is put back for it.
  await t.tool('rename_layer', {layer: 2, name: 'Tried'});
  await kb.dropTried();
  await t.disconnect(); await t.connect();
  assert.deepEqual(await t.tool('get_changes'), {unsaved: false, keys: [], other: []});
  await t.tool('set_keys', KEY);
  const at = kb.core.length;
  assert.equal(await t.discard(), true);
  assert.deepEqual(namesSent(kb, at), ['keymap/discardChanges']);
  const saved = [first[0], 'Kept', ...first.slice(2)];
  assert.deepEqual(await namesOn(kb), saved);

  // 破棄 asked for right behind a rename, before the screen drew it: the screen still ends as the keyboard is.
  await t.tool('set_keys', KEY);
  const {edit} = t.now, quick = [edit.renameLayer(edit.layers[2].id, 'Quick'), edit.discard()];
  assert.deepEqual(await Promise.all(quick), [true, true]);
  await t.settle();
  assert.deepEqual(await namesOn(kb), saved);
  assert.deepEqual(t.now.ctx.snapshot!.layers.map(l => l.name), saved);
  assert.deepEqual(t.now.edit.layers.map(l => l.name), saved);

  // 保存 pressed while the keyboard is locked saves nothing of the keymap, and forgets no name that waits.
  await t.tool('set_keys', KEY);
  await t.lock(); await t.unlock();
  await t.tool('rename_layer', {layer: 2, name: 'Wait'});
  await t.lock();
  assert.equal(t.now.edit.unsaved, true, 'the keyboard said it had changes when it was read');
  await t.now.edit.save();
  await t.unlock();
  assert.deepEqual(await changes(t), ['名前を変更：Number Layer → Wait']);
  assert.equal(await t.discard(), true);
  assert.deepEqual(await namesOn(kb), saved);
});

test('unsaved: a name given on one keyboard is not put back on another — nor, once its keymap is read again, on a keyboard that does not say which one it is', async () => {
  const kb = keyboard(), other = keyboard(), s = await screen(kb);
  // The other keyboard's layer 1 has the very name given here, from before (in its memory, never saved).
  await other.session.rpc({keymap: {setLayerProps: {layerId: 1, name: 'Nav'}}} as never);
  await other.session.rpc({keymap: {discardChanges: true}} as never);
  await s.tool('rename_layer', {layer: 1, name: 'Nav'});
  await s.disconnect(); await s.connect(other);
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  await s.tool('set_keys', KEY);
  const from = other.core.length;
  assert.equal(await s.discard(), true);
  assert.deepEqual(namesSent(other, from), ['keymap/discardChanges']);
  assert.equal((await namesOn(other))[1], 'Nav');

  const plain = keyboard(); (plain.session as {serial?: string}).serial = undefined;
  const p = await screen(plain), was = await namesOn(plain);
  assert.equal(p.now.ctx.snapshot!.deviceId, undefined);
  // While its keymap is not read again, 破棄 puts the name back as on any keyboard.
  await p.tool('rename_layer', {layer: 1, name: 'Nav'});
  assert.equal(await p.discard(), true);
  assert.deepEqual(await namesOn(plain), was);
  // Read again, the name is the layer's own: this could be another keyboard of the same kind.
  await p.tool('rename_layer', {layer: 1, name: 'Nav'});
  await p.lock(); await p.unlock();
  assert.deepEqual(await p.tool('get_changes'), {unsaved: false, keys: [], other: []});
  await p.tool('set_keys', KEY);
  const at = plain.core.length;
  assert.equal(await p.discard(), true);
  assert.deepEqual(namesSent(plain, at), ['keymap/discardChanges']);
  assert.equal((await namesOn(plain))[1], 'Nav');
});

test('unsaved: 破棄 gives a layer that is out of the keymap its name back too — one added, named and removed leaves no name to the next layer added; one renamed and removed comes back as it was', async () => {
  const kb = keyboard();
  // As LisM's firmware names its spare layers.
  await kb.session.rpc({keymap: {setLayerProps: {layerId: 5, name: 'Blank Layer'}}} as never);
  await kb.session.rpc({keymap: {saveChanges: true}} as never);
  const s = await screen(kb), first = await namesOn(kb);
  const made = await s.tool('add_layer', {name: 'Extra'});
  assert.deepEqual([made.index, made.id, made.name], [5, 5, 'Extra']);
  await s.tool('remove_layer', {layer: 5});
  // (Nothing of the keymap is listed now; a changed key makes 破棄 reach the keymap.)
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  await s.tool('set_keys', KEY);
  assert.equal(await s.discard(), true);
  assert.equal((await s.tool('add_layer')).name, 'Blank Layer');
  assert.equal(await s.discard(), true);

  for (const [what, between] of [['at once', async () => {}], ['after the keymap was read again', async () => { await s.lock(); await s.unlock(); }]] as const) {
    await s.tool('rename_layer', {layer: 3, name: 'Gone'});
    await s.tool('remove_layer', {layer: 3});
    await between();
    assert.equal((await namesOn(kb)).length, 4, what);
    const from = kb.core.length;
    assert.equal(await s.discard(), true, what);
    assert.deepEqual(namesSent(kb, from), ['keymap/setLayerProps', 'keymap/discardChanges'], what);
    assert.deepEqual(await namesOn(kb), first, what);
    assert.deepEqual((await s.tool('list_layers')).map((l: {name: string}) => l.name), first, what);
    assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []}, what);
  }
});

/** The keyboard's own keymap now (not what the screen shows). */
const keymapOn = async (kb: Keyboard) => ((await kb.session.rpc({keymap: {getKeymap: true}} as never)) as any).keymap.getKeymap.layers as {id: number; name: string; bindings: object[]}[];
/** The keymap's own requests that change the keyboard. */
const KEYMAP_WRITES = /^keymap\/(set|add|remove|restore|move|save|discard)/;
/** Keymap changes of every kind and then 保存 or 破棄, the `nth` writing request of the keymap getting no answer (-1: none). */
const keymapLostAt = async (act: 'save' | 'discard', nth: number, arrived: boolean) => {
  const kb = keyboard(), s = await screen(kb), first = await keymapOn(kb), from = kb.core.length;
  let n = 0;
  if (nth >= 0) kb.failingCore(x => KEYMAP_WRITES.test(x) && n++ === nth, arrived);
  let went = true;
  for (const [name, args] of [
    ['set_keys', {keys: [{layer: 0, position: 3, binding: A}, {layer: 1, position: 4, binding: B}]}],
    ['rename_layer', {layer: 1, name: 'Nav'}], ['rename_layer', {layer: 1, name: 'Nav2'}], ['rename_layer', {layer: 3, name: 'Sym'}],
    ['add_layer', {name: 'Extra'}], ['move_layer', {from: 5, to: 2}], ['remove_layer', {layer: 4}],
  ] as const) if (went) went = !(await s.text(name, args)).failed;
  if (went) await (act === 'save' ? s.save() : s.discard()).catch(() => {});
  kb.failingCore(null);
  return {kb, s, first, lost: n > nth, writes: kb.core.slice(from).filter(x => KEYMAP_WRITES.test(x))};
};

test('unsaved: whichever request of the keymap gets no answer (the connection closes for it), the next connection shows what the keyboard has, 破棄 takes all of it back and 保存 keeps all of it', async () => {
  for (const act of ['discard', 'save'] as const) {
    const all = (await keymapLostAt(act, -1, true)).writes;
    assert.deepEqual(all, ['keymap/setLayerBinding', 'keymap/setLayerBinding', 'keymap/setLayerProps', 'keymap/setLayerProps', 'keymap/setLayerProps', 'keymap/addLayer', 'keymap/setLayerProps',
      'keymap/moveLayer', 'keymap/removeLayer', ...(act === 'save' ? ['keymap/saveChanges'] : ['keymap/setLayerProps', 'keymap/setLayerProps', 'keymap/discardChanges'])]);
    for (const arrived of [true, false]) for (const [nth, request] of all.entries()) {
      const what = `${act}: ${request} (the keymap's request ${nth}) ${arrived ? 'arrived and its answer was lost' : 'did not arrive'}`;
      const {kb, s, first, lost} = await keymapLostAt(act, nth, arrived);
      assert.ok(lost, `${what}: the request was not sent, so this checks nothing`);
      await s.disconnect(); await s.connect();
      const has = await keymapOn(kb);
      assert.deepEqual(s.now.edit.layers, has, what);
      if (act === 'discard') {
        assert.equal(await s.discard(), true, what);
        assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []}, what);
        assert.deepEqual(await keymapOn(kb), first, what);
        assert.deepEqual(s.now.edit.layers, first, `${what}: the screen after 破棄`);
        assert.equal(await unsavedOn(kb), false, what);
      } else {
        assert.equal(await s.save(), null, what);
        assert.equal(s.now.edit.error, '', what);
        assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []}, what);
        assert.deepEqual(await keymapOn(kb), has, `${what}: the save changes nothing on the keyboard`);
        assert.deepEqual(s.now.edit.layers, has, `${what}: the screen after the save`);
        await kb.dropTried();
        assert.deepEqual(await keymapOn(kb), has, `${what}: all of it is kept over a restart`);
      }
    }
  }
});

/** The steps 元に戻す takes back, as a page makes them: what is at layer 0, position 3 and the layers in the keymap tell whether one was carried out. */
const STEPS: {name: string; make: (s: Screen) => Promise<unknown>}[] = [
  {name: 'a layer removed', make: s => s.now.edit.removeLayer(2)},
  {name: 'a layer moved', make: s => s.now.edit.moveLayer(1, 3)},
  {name: 'a key', make: s => s.tool('set_keys', KEY)},
];
const shape = (layers: {id: number; bindings: object[]}[]) => layers.map(l => [l.id, JSON.stringify(l.bindings[3])]);
/** The first request, one in the middle and the last. */
const some = (count: number) => [...new Set([1, Math.ceil(count / 2), count])];

test('unsaved: 元に戻す takes a step back and やり直す makes it again — on the keyboard and on the screen, and what waits for the save follows', async () => {
  for (const step of STEPS) {
    const kb = keyboard(), s = await screen(kb), first = await keymapOn(kb);
    await step.make(s); await s.settle();
    const changed = await keymapOn(kb);
    assert.notDeepEqual(changed, first, step.name);
    for (const [press, has] of [['undo', first], ['redo', changed], ['undo', first], ['redo', changed]] as const) {
      const what = `${step.name}: ${press}`;
      await history[press](); await s.settle();
      assert.deepEqual(await keymapOn(kb), has, what);
      assert.deepEqual(shape(s.now.edit.layers), shape(has), what);
      assert.deepEqual(s.now.ctx.snapshot!.layers.map(l => l.id), has.map(l => l.id), what);
      assert.equal((await s.tool('get_changes')).unsaved, has === changed, what);
    }
    assert.equal(await s.save(), null, step.name);
    await kb.dropTried();
    assert.deepEqual(await keymapOn(kb), changed, `${step.name}: after power-off`);
  }
});

test('unsaved: 元に戻す and やり直す have no step left while the keyboard is locked, or read again after it was unlocked — pressed during that reading they write nothing, and the screen shows what the keyboard has', async () => {
  // (The keyboard takes a write from the moment it is unlocked; reading its keymap again takes seconds over Bluetooth.
  // A step carried out then was written behind that reading: the screen kept the key of before, or a change that was none.)
  for (const step of STEPS) for (const press of ['undo', 'redo'] as const) {
    const ready = async () => {
      const kb = keyboard(), s = await screen(kb);
      await step.make(s); await s.settle();
      if (press === 'redo') { await history.undo(); await s.settle(); }
      await s.lock();
      return {kb, s};
    };
    let count = 0;
    { const {kb, s} = await ready(); kb.each(() => { count++; }); await s.unlock(); kb.each(null); }
    assert.ok(count >= 4, `${count} requests`);
    // (0: while it is still locked.)
    for (const at of [0, ...some(count)]) {
      const {kb, s} = await ready(), what = `${press} of ${step.name} at request ${at} of ${count} of the reading after the unlock`;
      const was = await keymapOn(kb), from = kb.core.length;
      if (!at) await history[press]();
      let n = 0, made: Promise<unknown> | undefined;
      kb.each(() => { if (++n === at) made = history[press](); });
      kb.slow(3);
      await s.unlock();
      kb.each(null); kb.slow(0);
      await made; await s.settle();
      assert.deepEqual(kb.core.slice(from).filter(x => KEYMAP_WRITES.test(x)), [], what);
      assert.deepEqual(await keymapOn(kb), was, what);
      assert.deepEqual(shape(s.now.edit.layers), shape(was), what);
      assert.deepEqual(s.now.ctx.snapshot!.layers.map(l => l.id), was.map(l => l.id), what);
      // What the keyboard holds unsaved from before the lock still waits for the save (a layer removed and taken back
      // is none) — and 保存 keeps what the screen shows.
      assert.equal(await unsavedOn(kb), press === 'undo' || step.name === 'a key', what);
      assert.equal((await s.tool('get_changes')).unsaved, await unsavedOn(kb), what);
      assert.equal(await s.save(), null, what);
      await kb.dropTried();
      assert.deepEqual(await keymapOn(kb), was, `${what}: after power-off`);
    }
  }
});

test('unsaved: 元に戻す pressed while 保存 or 破棄 is under way is carried out before it or not at all — a removed layer that 破棄 put back is not put into the keymap a second time, nothing is left to save, and no step is left', async () => {
  for (const step of STEPS) for (const press of ['save', 'discard'] as const) {
    const ready = async () => {
      const kb = keyboard(), s = await screen(kb), first = await keymapOn(kb);
      await step.make(s); await s.settle();
      return {kb, s, first, changed: await keymapOn(kb)};
    };
    let count = 0;
    { const {kb, s} = await ready(); kb.each(() => { count++; }); await (press === 'save' ? s.save() : s.discard()); kb.each(null); }
    assert.ok(count >= 1, `${press}: ${count} requests`);
    for (const at of some(count)) {
      const {kb, s, first, changed} = await ready(), what = `元に戻す of ${step.name} at request ${at} of ${count} of ${press}`;
      let n = 0, made: Promise<unknown> | undefined;
      kb.each(() => { if (++n === at) made = history.undo(); });
      kb.slow(3);
      const done = await (press === 'save' ? s.save() : s.discard());
      kb.each(null); kb.slow(0);
      await made; await s.settle();
      assert.equal(done, press === 'save' ? null : true, what);
      // 破棄: the saved keymap. 保存: the step taken back before the save (the keymap of the start), or not at all.
      const has = await keymapOn(kb);
      if (press === 'discard') assert.deepEqual(has, first, what);
      else assert.ok([first, changed].some(x => JSON.stringify(x) === JSON.stringify(has)), `${what}: ${JSON.stringify(has.map(l => l.id))}`);
      assert.deepEqual(shape(s.now.edit.layers), shape(has), what);
      assert.deepEqual(s.now.ctx.snapshot!.layers.map(l => l.id), has.map(l => l.id), what);
      assert.deepEqual(await s.tool('get_changes'), NOTHING, what);
      // (A key written and written back is nothing to save, and the keyboard still counts it as written.)
      if (step.name !== 'a key') assert.equal(await unsavedOn(kb), false, what);
      // No step is left: neither 元に戻す nor やり直す sends anything.
      const from = kb.core.length;
      await history.undo(); await history.redo(); await s.settle();
      assert.deepEqual(kb.core.slice(from).filter(x => KEYMAP_WRITES.test(x)), [], what);
      await kb.dropTried();
      assert.deepEqual(await keymapOn(kb), has, `${what}: after power-off`);
    }
  }
});

test('unsaved: 破棄 that failed for another part has taken the keymap back all the same — no step of the keymap is left for 元に戻す', async () => {
  for (const step of STEPS) {
    const kb = keyboard(), s = await screen(kb), first = await keymapOn(kb);
    await step.make(s); await s.settle();
    await apply(s, row('a hold-tap').change);
    kb.failing(x => x.to === 'keeb__hold_tap' && x.request === 'discard');
    assert.equal((await s.text('discard_changes')).failed, true, step.name);
    kb.failing(null);
    await s.settle();
    assert.deepEqual(await keymapOn(kb), first, step.name);
    const from = kb.core.length;
    await history.undo(); await history.redo(); await s.settle();
    assert.deepEqual(kb.core.slice(from).filter(x => KEYMAP_WRITES.test(x)), [], step.name);
    assert.deepEqual(await keymapOn(kb), first, step.name);
    assert.deepEqual(shape(s.now.edit.layers), shape(first), step.name);
  }
});

test('unsaved: a step of 元に戻す or やり直す that is under way when the steps are cleared (保存, 破棄, a lock) is not put back — nothing is left to press', async () => {
  for (const press of ['undo', 'redo'] as const) {
    history.clear();
    const calls: string[] = [];
    let hold: Promise<void> | null = null;
    history.record({undo: async () => { calls.push('undo'); await hold; }, redo: async () => { calls.push('redo'); await hold; }});
    if (press === 'redo') await history.undo();
    let release = () => {};
    hold = new Promise<void>(done => { release = done; });
    const under = history[press]();
    history.clear();
    hold = null; release(); await under;
    assert.deepEqual(calls, press === 'redo' ? ['undo', 'redo'] : ['undo'], press);
    await history.undo(); await history.redo();
    assert.deepEqual(calls, press === 'redo' ? ['undo', 'redo'] : ['undo'], `${press}: no step is left`);
  }
});

test('add_layer says what the layer it got holds: the keyboard puts in its lowest unused layer as it is — one removed before comes back with its keys and its name', async () => {
  const kb = keyboard(), s = await screen(kb), layers = await s.tool('list_layers');
  const had = (await s.tool('get_keymap', {layer: 2})).bindings as {type: string}[], set = had.filter(b => b.type !== 'trans').length;
  assert.ok(set > 0 && set < had.length, `${set} of ${had.length}`);
  const fresh = await s.tool('add_layer');
  assert.deepEqual([fresh.index, fresh.id, fresh.name, fresh.keysSet], [5, 5, '', undefined]);
  assert.ok(!fresh.note.includes('came back'), fresh.note);
  assert.equal(await s.discard(), true);

  await s.tool('remove_layer', {layer: 2});
  const back = await s.tool('add_layer', {name: 'New'});
  assert.deepEqual([back.index, back.id, back.name, back.keysSet], [4, 2, 'New', set]);
  assert.ok(back.note.includes(`came back as it was: ${set} of its keys are not transparent. Read it (get_keymap)`), back.note);
  assert.deepEqual((await s.tool('get_keymap', {layer: 4})).bindings, had);
  assert.deepEqual(await changes(s), ['名前を変更：Number Layer → New', 'レイヤーの順番を変更']);
  assert.equal(await s.discard(), true);
  assert.deepEqual(await s.tool('list_layers'), layers);
  assert.deepEqual((await s.tool('get_keymap', {layer: 2})).bindings, had);
});

test('an argument a tool does not take is refused, not skipped — "discard only the combos" does not discard everything — but a tool that only reads and takes none answers', async () => {
  const s = await screen();
  await s.tool('set_keys', {keys: [{layer: 0, position: 3, binding: {type: 'key', usage: 0x1d}}]});
  await s.tool('apply_settings', {timing: {comboMs: 61}});
  const before = s.now.unsaved.length, from = s.keyboard.sent.length;
  assert.ok(before > 0);
  const r = await s.text('discard_changes', {parts: ['combos']});
  assert.deepEqual(r, {text: 'Not run: discard_changes does not take "parts" (it takes no arguments).', failed: true});
  assert.equal(s.now.unsaved.length, before);
  assert.deepEqual(s.keyboard.since(from, 'discard'), []);
  assert.equal((await s.tool('get_settings', {parts: ['timing']})).timing.comboMs, 61);
  // The same for a name that is close to the real one, and for a part that is not one.
  assert.deepEqual(await s.text('get_settings', {part: 'timing'}), {text: 'Not run: get_settings does not take "part" (it takes: parts).', failed: true});
  const part = await s.text('get_settings', {parts: ['timing', 'pointer']});
  assert.equal(part.failed, true);
  assert.equal(part.text, 'parts: "pointer" is not a part. The parts are combos, macros, tapdances, timing (with holdTaps), modules (pointer, encoders, ballRatio, ballStraighten, sockets), connection, device (power, led, pro).');
  assert.equal((await s.text('get_settings', {parts: 'timing'})).failed, true);
  assert.equal((await s.text('add_layer', {title: 'Nav'})).failed, true);
  assert.deepEqual(await s.text('get_keymap', {layers: [0]}), {text: 'Not run: get_keymap does not take "layers" (it takes: layer).', failed: true});
  // A field a client leaves out as null is not an argument.
  assert.equal((await s.text('get_keymap', {layer: 0, extra: null})).failed, false);
  // A tool that takes none and only reads answers whatever comes with it (a client may send an argument of its own
  // with such a tool, as Cursor's "random_string"): the same answer as without.
  for (const name of ['get_keyboard', 'list_layers', 'get_key_positions', 'list_behaviors', 'get_changes']) {
    const plain = await s.text(name);
    assert.equal(plain.failed, false, name);
    for (const args of [{random_string: 'dummy'}, {layer: 1}, {anything: {at: 'all'}}]) assert.deepEqual(await s.text(name, args), plain, `${name} ${JSON.stringify(args)}`);
  }
  // 破棄 takes none either, but it changes things: only that one name is let through, and nothing beside it.
  assert.deepEqual(await s.text('discard_changes', {random_string: 'dummy', parts: ['combos']}), {text: 'Not run: discard_changes does not take "parts" (it takes no arguments).', failed: true});
  assert.equal((await s.text('discard_changes', {dummy: ''})).failed, true);
  assert.equal(s.now.unsaved.length, before);
  assert.equal((await s.text('discard_changes', {random_string: 'dummy'})).failed, false);
  assert.deepEqual(s.now.unsaved, []);
  assert.equal((await s.text('discard_changes', {})).failed, false);
  // (The name is not an argument of a tool with arguments either.)
  assert.equal((await s.text('get_keymap', {layer: 0, random_string: 'dummy'})).failed, false);
});

// The screen these tests run on (test/screen.ts) is wired by hand as the app is. When the app's wiring changes,
// this says so: change test/screen.ts in step, so the tests keep checking the app and not a copy of how it was.
test('unsaved: the app keeps what waits for the save with the same parts, wired the same way, as the screen of these tests', async () => {
  const {readFileSync} = await import('node:fs');
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8'), here = readFileSync(new URL('./screen.ts', import.meta.url), 'utf8');
  const both = [
    'const live = connected && (status?.state === \'ready\' || status?.state === \'locked\');',
    'useModuleChanges({definition, sockets: mods.sockets, zeroshift: openZeroShift, live, layers: edit.layers, behaviors: edit.behaviors,',
    'keymapUnsaved: edit.unsaved, applyMany: edit.applyMany, saveKeymap: edit.save, onWritten: mods.written, onSaved: mods.refresh});',
    'const runtime = useRuntime(settingsOf, generation, snapshot?.deviceId);',
    'const moduleSettings = useModuleSettings(pointerClient, encoderClient, snapshot?.deviceId);',
    '...heldBy(',
    'applyBy(',
    '{pointer: !!pointerClient, encoder: !!encoderClient});',
    'runtime.reload(); }',
  ];
  for (const line of both) for (const [name, text] of [['src/App.tsx', app], ['test/screen.ts', here]]) assert.ok(text.includes(line), `${name} no longer has: ${line}`);
  // The clients are one per connection (not per reading of the keymap), and the save bar's parts come from lib/unsaved.
  for (const line of [
    'const encoderClient = useMemo(() => (live ? keyboard.current!.settings(\'encoder\') : null), [live]);',
    'const pointerClient = useMemo(() => (live ? keyboard.current!.settings(\'pointer\') : null), [live]);',
    'const screen = {edit, runtime, moduleSettings, moduleChanges};',
    'const discardAll = () => discardEverything(screen,',
    'const otherChanges = otherChangesOf(screen,',
    'await saveAll(screen,',
    'maxLayerName: edit.limits.maxLayerNameBytes',
    // 保存 and 破棄 take their turn with the AI's calls, and go by the screen as it is when the turn comes.
    'try { await inTurn(work, runtime.settled); }',
    'onSave={once(() => pressed.current.save())} onDiscard={once(() => pressed.current.discard())}',
  ]) assert.ok(app.includes(line), `src/App.tsx no longer has: ${line}`);
  for (const line of ['await inTurn(() => saveAll(view.current), view.current.runtime.settled);', 'await inTurn(() => discardAll(view.current), view.current.runtime.settled);']) assert.ok(here.includes(line), `test/screen.ts no longer has: ${line}`);
});
