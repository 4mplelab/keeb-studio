import {test} from 'node:test';
import assert from 'node:assert/strict';
import {keyboard, screen} from './screen.ts';
const {createMacro, packText, readMacro, readMacros, writeMacroSteps} = await import('../src/lib/runtime-behaviors.ts');
const {history} = await import('../src/lib/history.ts');

/*
 * Names and text the keyboard cannot read (longer than its messages hold, counted in bytes) are refused before they
 * are sent. The sample keyboard answers them as the firmware does: a settings module with an error, the keymap not at
 * all — so a check that is missing shows here as that error instead of the app's own words.
 */
const KEY = {type: 'key', usage: 4};

test('a layer name the keyboard cannot read is refused before it is sent: by the AI and on the screen', async () => {
  const s = await screen();
  const count = s.now.edit.layers.length;
  // 19 bytes is the most (the keyboard reports 20, which counts the terminator): 6 Japanese characters, or 19 letters.
  const long = await s.text('rename_layer', {layer: 0, name: 'あ'.repeat(7)});
  assert.deepEqual(long, {text: 'A layer name has at most 19 bytes (UTF-8; a Japanese character is 3).', failed: true});
  assert.equal((await s.text('rename_layer', {layer: 0, name: 'x'.repeat(20)})).failed, true);
  // A layer is not added only to be left without its name.
  assert.equal((await s.text('add_layer', {name: 'あ'.repeat(7)})).failed, true);
  assert.equal(s.now.edit.layers.length, count);
  // The longest that fits is taken.
  assert.equal((await s.text('rename_layer', {layer: 0, name: 'あ'.repeat(6)})).failed, false);
  assert.equal((await s.text('rename_layer', {layer: 1, name: 'x'.repeat(19)})).failed, false);
  assert.deepEqual(s.now.edit.layers.slice(0, 2).map(l => l.name), ['あ'.repeat(6), 'x'.repeat(19)]);
  // On the screen (the layer bar; a backup's or a KeyboardHub file's layer names): refused with why.
  assert.equal(await s.now.edit.renameLayer(s.now.edit.layers[0].id, 'あ'.repeat(7)), false);
  await s.settle();
  assert.equal(s.now.edit.error, '名前が長すぎます（英数字で 19 文字、日本語で 6 文字まで）');
  assert.equal(s.now.edit.layers[0].name, 'あ'.repeat(6));
  // And the connection is still there for the next change.
  assert.equal((await s.text('rename_layer', {layer: 0, name: 'Base'})).failed, false);
});

test('a layer\'s name cannot be taken away — the keyboard answers an empty one as done and keeps its own: not sent by the AI, the screen, a restore or 元に戻す', async () => {
  const kb = keyboard(), s = await screen(kb), id = s.now.edit.layers[1].id, was = s.now.edit.layers[1].name;
  const onKeyboard = async () => ((await kb.session.rpc({keymap: {getKeymap: true}} as never)) as any).keymap.getKeymap.layers as {id: number; name: string}[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  // The sample keyboard does as the firmware.
  assert.deepEqual(await kb.session.rpc({keymap: {setLayerProps: {layerId: id, name: ''}}} as never), {keymap: {setLayerProps: 0}});
  assert.equal((await onKeyboard())[1].name, was);
  const from = kb.core.length, sentNames = () => kb.core.slice(from).filter(c => c === 'keymap/setLayerProps').length;
  for (const name of ['', '   ']) assert.deepEqual(await s.text('rename_layer', {layer: 1, name}), {text: 'name: a layer\'s name cannot be empty — the keyboard does not take one away. Give the name it should have.', failed: true});
  assert.equal(await s.now.edit.renameLayer(id, ''), false);
  await s.settle();
  assert.equal(s.now.edit.error, 'レイヤーの名前は空にできません（キーボードが、空の名前を受け取りません）');
  assert.equal(s.now.edit.layers[1].name, was);
  assert.equal(sentNames(), 0);
  assert.deepEqual(await s.tool('get_changes'), {unsaved: false, keys: [], other: []});
  // A layer made with only spaces for a name has the keyboard's own.
  const made = await s.tool('add_layer', {name: '  '});
  assert.equal(sentNames(), 0);
  // 元に戻す of a name given to a layer that had none: said, and the name stays (on the screen as on the keyboard).
  assert.equal(s.now.edit.layers.at(-1)!.name, '');
  assert.equal((await s.text('rename_layer', {layer: made.index, name: 'New'})).failed, false);
  await history.undo(); await s.settle();
  assert.equal(s.now.edit.error, 'レイヤーの名前は空にできません（キーボードが、空の名前を受け取りません）');
  assert.equal(s.now.edit.layers.at(-1)!.name, 'New');
  assert.equal((await onKeyboard()).at(-1)!.name, 'New');
  assert.equal(sentNames(), 1);
});

test('a tap dance name of 24 bytes is refused (the keyboard reports 24 as its limit and reads 23); 23 are taken', async () => {
  const s = await screen();
  const long = await s.text('apply_settings', {tapdances: [{name: 'あ'.repeat(8), taps: [KEY]}]});
  assert.deepEqual(long, {text: `Nothing was changed: tap dance "${'あ'.repeat(8)}": a name of 1 to 23 bytes (UTF-8; a Japanese character is 3).`, failed: true});
  const fits = await s.text('apply_settings', {tapdances: [{name: 'x'.repeat(23), taps: [KEY]}]});
  assert.equal(fits.failed, false, fits.text);
  const names = (await s.tool('get_settings', {parts: ['combos', 'macros', 'tapdances']})).tapdances.map((d: {name: string}) => d.name);
  assert.ok(names.includes('x'.repeat(23)) && !names.includes('あ'.repeat(8)), names.join());
});

test('a macro runs up to 64 actions, a character of a text step being one: one more is refused, and nothing of the macro is written', async () => {
  const s = await screen();
  const read = async () => (await s.tool('get_settings', {parts: ['combos', 'macros', 'tapdances']})).macros;
  const before = (await read()).length, from = s.keyboard.sent.length;
  const tap = {kind: 'tap', binding: {...KEY, usagePage: 'keyboard'}}, wait = {kind: 'delay', ms: 1}, text = (n: number) => ({kind: 'text', text: 'x'.repeat(n)});
  const refused = (n: number) => ({text: `Nothing was changed: macro "sig": a macro runs up to 64 actions — a step is one, a text step one for each character — and this one has ${n}: shorten it, or split it into two macros (a key runs one macro).`, failed: true});
  // 65 characters; 64 characters and a key; 65 steps (waits: 64 keys would be too many bytes before that).
  assert.deepEqual(await s.text('apply_settings', {macros: [{name: 'sig', steps: [text(65)]}]}), refused(65));
  assert.deepEqual(await s.text('apply_settings', {macros: [{name: 'sig', steps: [text(64), tap]}]}), refused(65));
  assert.deepEqual(await s.text('apply_settings', {macros: [{name: 'sig', steps: Array.from({length: 65}, () => wait)}]}), refused(65));
  assert.deepEqual(s.keyboard.since(from, 'create', 'set'), []);
  // 64 are taken: as one text, as a text and a key, as 64 steps.
  for (const steps of [[text(64)], [text(63), tap], Array.from({length: 64}, () => wait)]) {
    const fits = await s.text('apply_settings', {macros: [{name: 'sig', steps}]});
    assert.equal(fits.failed, false, fits.text);
    assert.deepEqual((await read()).find((m: {name: string}) => m.name === 'sig').steps, steps);
  }
  assert.equal((await read()).length, before + 1);
});

test('the keyboard checks a macro after every request: its steps are written with none of the old ones in the way, and one more action is what it calls a full pool', async () => {
  const s = await screen(), c = s.now.clientOf('macro')!;
  const text = (n: number, of: string) => ({kind: 'text' as const, keys: packText(of.repeat(n)).keys});
  await createMacro(c, 'long');
  const slot = (await readMacros(c)).macros.find(m => m.name === 'long')!.slot;
  // Two texts changing places: with the old second one still there, the first write alone would make 88 actions.
  await writeMacroSteps(c, slot, [text(20, 'a'), text(44, 'b')]);
  await writeMacroSteps(c, slot, [text(44, 'c'), text(20, 'd')]);
  assert.deepEqual((await readMacro(c, slot)).steps, [text(44, 'c'), text(20, 'd')]);
  // What the module answers to one action more (why the app counts first: this sends one looking at the other macros).
  await assert.rejects(c.call({setMacroStepCount: {slot, stepCount: 3, persist: false}}), /Macro pool full: delete or shrink another macro/);
  assert.deepEqual((await readMacro(c, slot)).steps, [text(44, 'c'), text(20, 'd')]);
});

test('a combo name and a Bluetooth profile name are counted in bytes too', async () => {
  const s = await screen();
  const combos = (await s.tool('get_settings', {parts: ['combos', 'macros', 'tapdances']})).combos;
  // 21 Japanese characters are 63 bytes; 22 are 66.
  const long = await s.text('apply_settings', {combos: [{...combos[0], name: 'あ'.repeat(22)}]});
  assert.equal(long.failed, true);
  assert.match(long.text, /^Nothing was changed: combos\[0\]\.name: up to 32 characters \(and 63 bytes/);
  const fits = await s.text('apply_settings', {combos: [{...combos[0], name: 'あ'.repeat(21)}]});
  assert.equal(fits.failed, false, fits.text);
  assert.equal((await s.tool('get_settings', {parts: ['combos', 'macros', 'tapdances']})).combos[0].name, 'あ'.repeat(21));
  // A profile's name: 31 bytes (10 Japanese characters and one letter), written when the user saves.
  assert.equal((await s.text('apply_settings', {connection: {names: [{profile: 0, name: 'あ'.repeat(10) + 'xx'}]}})).failed, true);
  const named = await s.text('apply_settings', {connection: {names: [{profile: 0, name: 'あ'.repeat(10) + 'x'}]}});
  assert.equal(named.failed, false, named.text);
  assert.equal(await s.save(), null);
  assert.equal((await s.tool('get_settings', {parts: ['connection']})).connection.names[0].name, 'あ'.repeat(10) + 'x');
  assert.deepEqual(s.now.unsaved, []);
});
