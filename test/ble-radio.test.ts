import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nameBytes, parseLinks, strength} from '../src/lib/ble-radio.ts';
import {customStore, memoryStore, valueIn} from '../src/lib/custom-store.ts';
import {fwSettings} from '../src/lib/lism-fw.ts';

test('links: kind, signed rssi and tx, profile; 127 is unread', () => {
  // version 1, two links: a host on profile 2 at -61 dBm (tx +8), the other half unread (tx -4)
  const b = Uint8Array.of(1, 2, 0, 256 - 61, 8, 2, 1, 127, 256 - 4, 255);
  assert.deepEqual(parseLinks(b), [{kind: 'host', rssi: -61, tx: 8, profile: 2}, {kind: 'half', rssi: undefined, tx: -4}]);
  assert.deepEqual(parseLinks(Uint8Array.of(2, 0)), []); // another version
  assert.deepEqual(parseLinks(Uint8Array.of(1, 3, 0, 200, 8, 0)), [{kind: 'host', rssi: -56, tx: 8, profile: 0}]); // cut short
});

test('strength: bars from dBm', () => {
  assert.equal(strength(-50), 4);
  assert.equal(strength(-67), 3);
  assert.equal(strength(-80), 1);
  assert.equal(strength(-95), 0);
  assert.equal(strength(undefined), 0);
});

test('name: counted in UTF-8 bytes, as the firmware limits it', () => {
  assert.equal(nameBytes('LisM Pro'), 8);
  assert.equal(nameBytes('じゅんの'), 12);
});

test('custom settings: a list collects both halves from the notifications', async () => {
  let listener: ((n: {type: string; value: unknown}) => void) | undefined;
  const sent: unknown[] = [];
  const client = {
    kind: 'customSettings',
    subscribe: (l: typeof listener) => { listener = l; return () => { listener = undefined; }; },
    call: async (r: unknown) => {
      sent.push(r);
      const item = (key: string, source: number, value: Record<string, unknown>) => listener?.({type: 'setting', value: {kind: 0, setting: {customSubsystemIndex: 4, key, source, value}}});
      if ((r as {listSettings?: unknown}).listSettings) {
        item('tx_power_dbm', 0, {valueType: 'int32Value', int32Value: 4, boolValue: false});
        item('name', 0, {valueType: 'stringValue', stringValue: 'mine', int32Value: 0});
        setTimeout(() => item('tx_power_dbm', 1, {valueType: 'int32Value', int32Value: 8}), 5); // through the relay
        listener?.({type: 'setting', value: {kind: 0, setting: {customSubsystemIndex: 9, key: 'other', source: 0, value: {valueType: 'boolValue', boolValue: true}}}});
      }
      return {type: 'status', value: {}};
    },
  };
  const store = customStore(client as never, 4, 20);
  const items = await store.list();
  assert.equal(valueIn(items, 'tx_power_dbm'), 4);
  assert.equal(valueIn(items, 'tx_power_dbm', 1), 8);
  assert.equal(valueIn(items, 'name'), 'mine');
  assert.equal(valueIn(items, 'other'), undefined); // another namespace
  await store.write('touch_wake', 1, true);
  await store.write('full_request', 0, 1, false);
  assert.deepEqual(sent.slice(-2), [
    {writeSetting: {setting: {customSubsystemIndex: 4, key: 'touch_wake', source: 1}, value: {boolValue: true}, mode: 1}},
    {writeSetting: {setting: {customSubsystemIndex: 4, key: 'full_request', source: 0}, value: {int32Value: 1}, mode: 0}},
  ]);
});

test('custom settings: lists asked for at the same time are all read, though the firmware remembers one request', async () => {
  // As schedule_list_settings does: a new request replaces the one still waiting to be answered.
  const listeners = new Set<(n: {type: string; value: unknown}) => void>();
  let waiting: ReturnType<typeof setTimeout> | undefined, fail = false;
  const client = {
    kind: 'customSettings',
    subscribe: (l: (n: {type: string; value: unknown}) => void) => { listeners.add(l); return () => listeners.delete(l); },
    call: async (r: {listSettings: {scope: {customSubsystemIndex: number}}}) => {
      if (fail) { fail = false; throw Error('refused'); }
      const index = r.listSettings.scope.customSubsystemIndex;
      clearTimeout(waiting);
      waiting = setTimeout(() => { for (const l of [...listeners]) l({type: 'setting', value: {kind: 0, setting: {customSubsystemIndex: index, key: `key${index}`, source: 0, value: {valueType: 'int32Value', int32Value: index, stringValue: `v${index}`}}}}); }, 10);
      return {type: 'status', value: {}};
    },
  };
  const paw = customStore(client as never, 4, 30), straighten = customStore(client as never, 5, 30), fw = fwSettings(client as never, 6, 30);
  const [a, b, c] = await Promise.all([paw.list(), straighten.list(), fw.list()]);
  assert.equal(valueIn(a, 'key4'), 4);
  assert.equal(valueIn(b, 'key5'), 5);
  assert.deepEqual(c, [{key: 'key6', source: 0, text: 'v6'}]);
  // One that fails does not stop the next.
  fail = true;
  const [x, y] = await Promise.allSettled([paw.list(), straighten.list()]);
  assert.equal(x.status, 'rejected');
  assert.equal(y.status === 'fulfilled' && valueIn(y.value, 'key5'), 5);
});

test('demo store: remembers writes, and a request can change other values', async () => {
  const store = memoryStore([{key: 'battery_type', source: 0, value: 1}, {key: 'nimh_full_mv', source: 0, value: 0}],
    (key, source, value, v) => { if (key === 'full_request') { v.set('nimh_full_mv', source, value === 1 ? 1320 : 0); return 0; } });
  await store.write('full_request', 0, 1);
  const items = await store.list();
  assert.equal(valueIn(items, 'nimh_full_mv'), 1320);
  assert.equal(valueIn(items, 'full_request'), 0);
});
