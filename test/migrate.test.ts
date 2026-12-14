import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Backup, Sources} from '../src/lib/backup.ts';
import {preview} from '../src/lib/backup.ts';
import {migrate} from '../src/lib/migrate.ts';

const kp = 1, msc = 2, none = 3, bat = 4;
const behaviors = [{id: kp, name: 'Key Press', alias: 'kp', metadata: []}, {id: msc, name: 'Mouse Scroll', alias: 'msc', metadata: []},
  {id: none, name: 'None', alias: 'none', metadata: []}, {id: bat, name: 'Battery Type', alias: 'bat_type', metadata: []}];
const B = (behaviorId: number, param1 = 0) => ({behaviorId, param1, param2: 0});
// LisM Pro now: Q, scroll down (Pro's default), battery key, and a touch key only Pro has.
const pro = (): Sources => ({deviceName: 'LisM Pro', definitionId: 'lism-pro', behaviors, combo: null, macro: null, tapdance: null, pointer: null, encoder: null, sensors: [],
  layers: [{id: 0, name: 'Default Layer', bindings: [B(kp, 0x70014), B(msc, 65336), B(bat, 0), B(kp, 0x7001e)]}]});
const P = (behavior: string, param1 = 0) => ({behavior, param1, param2: 0});
// A LisM file: the first key changed to A, the rest as LisM ships them (scroll up, &none).
const file: Backup = {format: '4mple-keeb-studio-backup', version: 1, createdAt: '', keyboard: {id: 'lism', deviceName: 'LisM'},
  keymap: {layers: [{name: 'Default Layer', bindings: [P('kp', 0x70004), P('msc', 200), P('none')]}]}, appearance: {look: {theme: 'dark'}, colors: {case: '#000'}}};
const defaults = [[P('kp', 0x70014), P('msc', 200), P('none')]];

test('moving only the changed keys keeps LisM Pro\'s own defaults', () => {
  const s = pro(), {backup, kept} = migrate(file, s, {keep: true, defaults});
  assert.deepEqual(backup.keymap!.layers[0].bindings, [P('kp', 0x70004), P('msc', 65336), P('bat_type', 0)]);
  assert.equal(kept, 2);
  assert.match(preview(backup, s).lines[0], /1 か所/);
});

test('a keyboard colour is kept only when LisM Pro has it', () => {
  const s = pro(), f = structuredClone(file);
  f.appearance = {look: {theme: 'dark'}, colors: {case: '#2B2B2B', caps: '#9A0000'}};
  const {backup} = migrate(f, s, {keep: true, defaults, palette: {case: ['#2b2b2b', '#F4F4F2'], caps: ['#3A3A3A']}});
  assert.deepEqual(backup.appearance, {look: {theme: 'dark'}, colors: {case: '#2B2B2B'}});
});

test('moving everything makes the keys the same as LisM', () => {
  const s = pro(), {backup, kept} = migrate(file, s, {keep: false, defaults});
  assert.deepEqual(backup.keymap!.layers[0].bindings, file.keymap!.layers[0].bindings);
  assert.equal(kept, 0);
  assert.match(preview(backup, s).lines[0], /3 か所/);
});

test('a socket key at &none counts as unchanged', () => {
  const s = pro(), f = structuredClone(file);
  f.keymap!.layers[0].bindings[1] = P('none');
  const {backup} = migrate(f, s, {keep: true, defaults, socket: (_l, p) => (p === 1 ? [P('none')] : [])});
  assert.deepEqual(backup.keymap!.layers[0].bindings[1], P('msc', 65336));
});
