import {test} from 'node:test';
import assert from 'node:assert/strict';
import protobuf from 'protobufjs/light.js';
import descriptor from '../keebline/packages/zmk/proto/settings.json' with {type: 'json'};
import {settingsClient} from '@4mplelab/keebline-zmk/settings';
import {readActivity} from '../src/lib/device.ts';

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
