import {test} from 'node:test';
import assert from 'node:assert/strict';
import protobuf from 'protobufjs/light.js';
import descriptor from '../keebline/packages/zmk/proto/settings.json' with {type: 'json'};
import {settingsClient} from '@4mplelab/keebline-zmk/settings';
import {isOutdated, readActivity, readBuild, versionOf, writeActivity, type BuildInfo} from '../src/lib/device.ts';

const root = protobuf.Root.fromJSON(descriptor);
const N = root.lookupType('zmk.settings.Notification');

test('power settings come from the notification when the reply has no values (settings-rpc 78f86df)', async () => {
  let listener: ((payload: Uint8Array) => void) | null = null;
  const session = {
    find: () => ({index: 1}),
    subscribe: (_id: string, cb: (p: Uint8Array) => void) => { listener = cb; return () => { listener = null; }; },
    custom: async (_id: string, _codec: unknown, request: Record<string, unknown>) => {
      if ('getActivitySettings' in request) return {type: 'getActivitySettings', value: {settings: null}};
      setTimeout(() => {
        listener?.(N.encode(N.fromObject({activitySettings: {settings: {idleMs: 5000, sleepMs: 60000, source: 1}}})).finish()); // the other half: ignored
        listener?.(N.encode(N.fromObject({activitySettings: {settings: {idleMs: 30000, sleepMs: 900000, source: 0}}})).finish());
      }, 5);
      return {type: 'getAllActivitySettings', value: {requestSent: true}};
    },
  };
  const a = await readActivity(settingsClient(session as never, 'activity')!);
  assert.equal(a.idleMs, 30000);
  assert.equal(a.sleepMs, 900000);
});

const release = {tag: 'v2.1.1', published: '2026-12-13T03:16:08Z', url: '', commit: 'b5135e63fb4653a7372bab2559fc3fc891730c68', committed: '2026-12-13T02:58:21Z'};
const build = (zmkConfigVersion: string, buildTimestamp = '2026-12-13T03:05:00Z'): BuildInfo => ({zmkConfigVersion, zmkConfigDirty: false, buildTimestamp, board: 'xiao_ble', zmkVersion: ''});

test('the release build itself is not old, though it was built before the release was published', () => {
  assert.equal(isOutdated(build('v2.1.1'), release), false);
  assert.equal(isOutdated(build('b5135e6'), release), false);
  assert.equal(isOutdated(build('v2.1.0-2-gb5135e6'), release), false);
});

test('a GitHub build has no version: built after the release commit (before it was published) is not old', () => {
  assert.equal(isOutdated(build('', '2026-12-13T03:13:41Z'), release), false);
  assert.equal(isOutdated(build('', '2026-12-12T17:35:00Z'), release), true);
});

test('an older release, or a build before it, is old; one built after it is not', () => {
  assert.equal(isOutdated(build('v2.1.0', '2026-12-12T17:30:00Z'), release), true);
  assert.equal(isOutdated(build('v2.1.0-1-g1234567', '2026-12-12T18:00:00Z'), release), true);
  assert.equal(isOutdated(build('v2.1.1-1-g1234567', '2026-12-13T05:00:00Z'), release), false);
});

test('the build is read once per client', async () => {
  let calls = 0;
  const c = {call: async () => { calls++; return {type: 'deviceInfo', value: {build: build('v2.1.1')}}; }} as never;
  const [a, b] = await Promise.all([readBuild(c), readBuild(c)]);
  assert.equal(calls, 1);
  assert.equal(a.zmkConfigVersion, b.zmkConfigVersion);
});

test('the version shown: the firmware version, else the newest release when built after its commit', () => {
  assert.deepEqual(versionOf(build('v2.1.0-dirty'), release), {text: 'v2.1.0-dirty', guessed: false});
  assert.deepEqual(versionOf(build('', '2026-12-13T03:13:41Z'), release), {text: 'v2.1.1', guessed: true});
  assert.equal(versionOf(build('', '2026-12-12T17:35:00Z'), release), null);
  assert.equal(versionOf(build(''), null), null);
});

test('versions like v2.1.2 are compared by number; -dev comes before its release', () => {
  const early = '2026-12-12T00:00:00Z'; // before the v2.1.1 commit: the numbers decide, not the time
  assert.equal(isOutdated(build('v2.1.2-dev', early), release), false);
  assert.equal(isOutdated(build('v2.1.2-dev'), {...release, tag: 'v2.1.2'}), true);
  assert.equal(isOutdated(build('v2.1.0', '2026-12-14T00:00:00Z'), release), true);
  assert.equal(isOutdated(build('v2.2.0-dev', early), release), false);
  assert.equal(isOutdated(build('v2.1.1-3-gabcdef0', early), release), false);
});

test('power settings are read from the keyboard once per connection; a write keeps what it wrote', async () => {
  let reads = 0;
  const session = {find: () => ({index: 1}), subscribe: () => () => {}, custom: async (_id: string, _codec: unknown, request: Record<string, unknown>) => {
    if ('getActivitySettings' in request) { reads++; return {type: 'getActivitySettings', value: {settings: {idleMs: 30000, sleepMs: 900000}}}; }
    return {type: 'setActivitySettings', value: {success: true}};
  }};
  const c = settingsClient(session as never, 'activity')!;
  const [a, b] = await Promise.all([readActivity(c), readActivity(c)]);
  assert.deepEqual(a, b);
  await readActivity(c);
  await writeActivity(c, {idleMs: 60000, sleepMs: 0});
  assert.deepEqual(await readActivity(c), {idleMs: 60000, sleepMs: 0});
  assert.equal(reads, 1);
});

test('power settings wait for the other half\'s answer before the next request is sent', async () => {
  let listener: ((payload: Uint8Array) => void) | null = null;
  const notify = (source: number) => listener?.(N.encode(N.fromObject({activitySettings: {settings: {idleMs: 30000, sleepMs: 900000, source}}})).finish());
  const session = {find: () => ({index: 1}), subscribe: (_id: string, cb: (p: Uint8Array) => void) => { listener = cb; return () => { listener = null; }; },
    custom: async (_id: string, _codec: unknown, request: Record<string, unknown>) => {
      if ('getActivitySettings' in request) return {type: 'getActivitySettings', value: {settings: null}};
      setTimeout(() => notify(0), 5); setTimeout(() => notify(1), 60);
      return {type: 'getAllActivitySettings', value: {requestSent: true}};
    }};
  const began = Date.now();
  const a = await readActivity(settingsClient(session as never, 'activity')!);
  // Only the two times: the answer also says which half it is from, and the same times would then not compare equal.
  assert.deepEqual({...a}, {idleMs: 30000, sleepMs: 900000});
  // Not at this half's answer (5 ms): at the other half's (60 ms).
  assert.ok(Date.now() - began >= 55, `${Date.now() - began} ms`);
});

test('power settings: this half\'s answer just before the time limit is the answer, not an error', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  let listener: ((payload: Uint8Array) => void) | null = null;
  const session = {find: () => ({index: 1}), subscribe: (_id: string, cb: (p: Uint8Array) => void) => { listener = cb; return () => { listener = null; }; },
    custom: async (_id: string, _codec: unknown, request: Record<string, unknown>) => ('getActivitySettings' in request ? {type: 'getActivitySettings', value: {settings: null}} : {type: 'getAllActivitySettings', value: {requestSent: true}})};
  const reading = readActivity(settingsClient(session as never, 'activity')!);
  // Until the first reply has come and the notification is listened for.
  for (let i = 0; i < 5 && !listener; i++) await new Promise(r => setImmediate(r));
  assert.ok(listener);
  t.mock.timers.tick(9000);
  listener!(N.encode(N.fromObject({activitySettings: {settings: {idleMs: 30000, sleepMs: 900000, source: 0}}})).finish());
  // The limit (10 s) comes before the wait for the other half ends (1.5 s after this half's answer).
  t.mock.timers.tick(1000);
  assert.equal((await reading).idleMs, 30000);
});

test('power settings that could not be read are asked for again the next time', async () => {
  let reads = 0;
  const session = {find: () => ({index: 1}), subscribe: () => () => {}, custom: async (_id: string, _codec: unknown, request: Record<string, unknown>) => {
    if (!('getActivitySettings' in request)) throw Error('unexpected');
    if (++reads === 1) throw Error('no answer');
    return {type: 'getActivitySettings', value: {settings: {idleMs: 30000, sleepMs: 900000}}};
  }};
  const c = settingsClient(session as never, 'activity')!;
  await assert.rejects(readActivity(c), /no answer/);
  assert.deepEqual(await readActivity(c), {idleMs: 30000, sleepMs: 900000});
  assert.equal(reads, 2);
});
