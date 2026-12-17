import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {appEndOf, checkImage, compareHalves, downloadHalf, fetchManifest, imageHalf, isDisconnect, newPort, parseInfo, parseWindowReply, fwSettings, readKeyboard, requestBootloader, windowCommand, type FirmwareManifest} from '../src/lib/lism-fw.ts';

function uf2(start: number, size = 300): Uint8Array {
  const data = new Uint8Array(size).map((_, i) => i & 0xff), n = Math.ceil(size / 256), out = new Uint8Array(n * 512), v = new DataView(out.buffer);
  for (let i = 0; i < n; i++) {
    const o = i * 512, chunk = data.subarray(i * 256, i * 256 + 256);
    [0x0a324655, 0x9e5d5157, 0x2000, start + i * 256, chunk.length, i, n, 0xada52840].forEach((x, k) => v.setUint32(o + k * 4, x, true));
    out.set(chunk, o + 32);
    v.setUint32(o + 508, 0x0ab16f30, true);
  }
  return out;
}

test('the info string of a half', () => {
  assert.deepEqual(parseInfo('side=left;version=v2.1.2;compat=1', 3), {side: 'left', version: 'v2.1.2', compat: 1, source: 3});
  assert.equal(parseInfo('side=top;version=v1;compat=1', 0), null);
  assert.equal(parseInfo('side=left;compat=x', 0), null);
  assert.deepEqual(parseWindowReply('zfu1 info side=left;version=dev;compat=2;nonce=0a1b2c3d'), {side: 'left', version: 'dev', compat: 2, source: 0, nonce: '0a1b2c3d'});
  // The old LisM reply, a reply without a nonce, and other text are not this protocol.
  assert.equal(parseWindowReply('lism side=left;version=dev;compat=2'), null);
  assert.equal(parseWindowReply('zfu1 info side=left;version=dev;compat=2'), null);
  assert.equal(parseWindowReply('zfu1 denied'), null);
  assert.equal(windowCommand('wipe', '0a1b2c3d'), 'zfu1 wipe 0a1b2c3d');
});

test('halves: same, another version, another compatibility number', () => {
  const r = {side: 'right' as const, version: 'v2.2.0', compat: 1, source: 0};
  assert.equal(compareHalves([r]), 'one');
  assert.equal(compareHalves([r, {...r, side: 'left', source: 1}]), 'same');
  assert.equal(compareHalves([r, {...r, side: 'left', version: 'v2.1.0', source: 1}]), 'version');
  assert.equal(compareHalves([r, {...r, side: 'left', version: 'v2.1.0', compat: 2, source: 1}]), 'compat');
});

test('the module\'s settings over keebline: every key in one list, the peripheral ones later through the relay', async () => {
  let listener: ((n: {type: string | null; value: unknown}) => void) | undefined;
  const item = (source: number, key: string, text: string, index = 7) => ({type: 'setting', value: {kind: 0, setting: {customSubsystemIndex: index, key, source, value: {stringValue: text}}}});
  const values: Record<string, [number, string][]> = {
    info: [[0, 'side=right;version=v2.2.0;compat=1'], [1, 'side=left;version=v2.1.0;compat=1']],
    features: [[0, 'zfu1,rip-alt']], product: [[0, 'lism']], bootloader: [[0, 'adafruit-nrf52']], source: [[0, 'gh:4mplelab/zmk-config-LisM']],
  };
  const requests: unknown[] = [];
  const client = {
    kind: 'customSettings' as const,
    subscribe(l: typeof listener) { listener = l; return () => { listener = undefined; }; },
    async call(r: Record<string, unknown>) {
      requests.push(r);
      // No key: every key, the central's at once, the peripheral's later through the relay.
      for (const [key, items] of Object.entries(values)) {
        for (const [source, text] of items) {
          if (source === 0) listener!(item(source, key, text));
          else setTimeout(() => listener?.(item(source, key, text)), 20);
        }
      }
      listener!(item(0, 'info', 'another module', 8));
      return {type: 'status', value: {}};
    },
  };
  const kb = await readKeyboard(fwSettings(client, 7, 60));
  assert.deepEqual(kb.halves.map(h => [h.side, h.version, h.source]), [['right', 'v2.2.0', 0], ['left', 'v2.1.0', 1]]);
  assert.deepEqual([kb.features, kb.product, kb.source], [['zfu1', 'rip-alt'], 'lism', 'gh:4mplelab/zmk-config-LisM']);
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0], {listSettings: {scope: {customSubsystemIndex: 7, source: 0xffffffff}, requireMeta: false, requireDefault: false}});
  assert.equal(listener, undefined);
});

test('the bootloader request: 1 reboots, 2 erases the settings first, in memory only', async () => {
  const sent: unknown[] = [];
  const client = {kind: 'customSettings' as const, subscribe: () => () => {}, async call(r: Record<string, unknown>) { sent.push(r); return {type: 'status', value: {}}; }};
  await requestBootloader(fwSettings(client, 7), 1, false);
  await requestBootloader(fwSettings(client, 7), 0, true);
  assert.deepEqual(sent, [
    {writeSetting: {setting: {customSubsystemIndex: 7, key: 'bootloader_request', source: 1}, value: {int32Value: 1}, mode: 0}},
    {writeSetting: {setting: {customSubsystemIndex: 7, key: 'bootloader_request', source: 0}, value: {int32Value: 2}, mode: 0}},
  ]);
});

test('the connected half may drop the connection before answering its own bootloader request', async () => {
  const failing = (error: Error) => fwSettings({kind: 'customSettings' as const, subscribe: () => () => {}, async call() { throw error; }}, 7);
  const abort = Object.assign(new Error('signal is aborted without reason'), {name: 'AbortError'});
  await requestBootloader(failing(abort), 0, false);
  // The other half (through the relay) is still connected: there, a lost connection is an error.
  await assert.rejects(requestBootloader(failing(abort), 1, false), /aborted/);
  // A refusal (e.g. locked) is an error for the connected half too.
  await assert.rejects(requestBootloader(failing(Error('Unlock required')), 0, false), /Unlock required/);
});

test('a half of the newest firmware is checked before it is used', async () => {
  const right = uf2(0x26000), wrong = uf2(0x28000);
  const file = (side: 'left' | 'right', bytes: Uint8Array) => ({artifact: `lism-pro-${side}`, kind: 'keyboard' as const, side, role: null, path: `v9/${side}.uf2`, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), start: '0x26000'});
  const manifest: FirmwareManifest = {product: 'lism-pro', tag: 'v9', published: '', files: [file('right', right), {...file('left', wrong)}]};
  const served: Record<string, Uint8Array> = {'https://x.example/fw/v9/right.uf2': right, 'https://x.example/fw/v9/left.uf2': wrong};
  const fetchBefore = globalThis.fetch;
  globalThis.fetch = (async (url: string) => (served[url] ? new Response(served[url] as BodyInit) : new Response('', {status: 404}))) as typeof fetch;
  try {
    const got = await downloadHalf('https://x.example/fw', manifest, 'right', 'central');
    assert.equal(got.image.start, 0x26000);
    assert.equal(got.name, 'right.uf2');
    await assert.rejects(downloadHalf('https://x.example/fw/', manifest, 'left', 'peripheral'), /開始アドレス/);
    served['https://x.example/fw/v9/right.uf2'] = uf2(0x26000, 301);
    await assert.rejects(downloadHalf('https://x.example/fw', manifest, 'right', 'central'), /壊れて/);
    await assert.rejects(downloadHalf('https://x.example/fw', {...manifest, files: []}, 'right', 'peripheral'), /右手/);
  } finally { globalThis.fetch = fetchBefore; }
});

test('each half gets the build for its part; a left half talking to the computer needs its own build', async () => {
  const bytes = uf2(0x26000);
  const sha = createHash('sha256').update(bytes).digest('hex');
  const f = (side: 'left' | 'right', role: 'central' | 'peripheral') => ({artifact: `${side}-${role}`, kind: 'keyboard' as const, side, role, path: `v9/${side}-${role}.uf2`, size: bytes.length, sha256: sha, start: '0x26000'});
  const manifest: FirmwareManifest = {product: 'lism-pro', tag: 'v9', published: '', files: [f('right', 'central'), f('right', 'peripheral'), f('left', 'peripheral')]};
  const fetchBefore = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => { asked.push(url); return new Response(bytes as BodyInit); }) as typeof fetch;
  try {
    await downloadHalf('https://x.example/fw', manifest, 'right', 'peripheral');
    assert.equal(asked.pop(), 'https://x.example/fw/v9/right-peripheral.uf2');
    await assert.rejects(downloadHalf('https://x.example/fw', manifest, 'left', 'central'), /左手をパソコンとつなぐ/);
  } finally { globalThis.fetch = fetchBefore; }
});

test('a firmware image is refused for the other half, or when it runs into the settings storage', () => {
  const info = (side: string) => new TextEncoder().encode(`\u0000xx side=${side};version=v9;compat=1\u0000`);
  const image = (bytes: Uint8Array, size = 1024) => { const data = new Uint8Array(size).fill(0xff); data.set(bytes, 100); return {start: 0x27000, data}; };
  assert.deepEqual(imageHalf(image(info('left'))), {side: 'left', version: 'v9'});
  assert.equal(imageHalf(image(new Uint8Array(4))), null);
  checkImage(image(info('left')), 'left', 0xe4000);
  assert.throws(() => checkImage(image(info('right')), 'left'), /右手用です。左手には書けません/);
  // A firmware without the info text (no USB update in it) cannot be checked, and is let through.
  checkImage(image(new Uint8Array(4)), 'right');
  assert.throws(() => checkImage({start: 0xe3000, data: new Uint8Array(0x1001)}, 'left', 0xe4000), /大きすぎます/);
  checkImage({start: 0xe3000, data: new Uint8Array(0x1000)}, 'left', 0xe4000);
  assert.equal(appEndOf({firmware: {appEnd: '0xe4000'}}), 0xe4000);
  assert.equal(appEndOf({firmware: {}}), undefined);
  assert.equal(appEndOf({firmware: {appEnd: 'x'}}), undefined);
});

test('a file of the list is taken only from the list\'s own site', async () => {
  const bytes = uf2(0x26000);
  const f = {artifact: 'r', kind: 'keyboard' as const, side: 'right' as const, role: null, path: 'https://other.example/r.uf2', size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), start: '0x26000'};
  const fetchBefore = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => { asked.push(url); return new Response(bytes as BodyInit); }) as typeof fetch;
  try {
    await assert.rejects(downloadHalf('https://x.example/fw', {product: 'p', tag: 'v9', published: '', files: [f]}, 'right', 'central'), /別のサイト/);
    assert.deepEqual(asked, []);
    // An absolute URL on the same site is fine.
    await downloadHalf('https://x.example/fw', {product: 'p', tag: 'v9', published: '', files: [{...f, path: 'https://x.example/other/r.uf2'}]}, 'right', 'central');
    assert.deepEqual(asked, ['https://x.example/other/r.uf2']);
  } finally { globalThis.fetch = fetchBefore; }
});

test('only a lost connection counts as the half having rebooted', () => {
  assert.equal(isDisconnect(Object.assign(Error('signal is aborted without reason'), {name: 'AbortError'})), true);
  assert.equal(isDisconnect(Object.assign(Error('The device has been lost.'), {name: 'NetworkError'})), true);
  assert.equal(isDisconnect(Error('connection closed by the keyboard')), false);
  assert.equal(isDisconnect(undefined), false);
});

test('the bootloader is the one port that appeared after the request', async () => {
  const port = (vid: number) => ({getInfo: () => ({usbVendorId: vid, usbProductId: 0x45})}) as unknown as SerialPort;
  const old = port(0x2886), fresh = port(0x2886), other = port(0x2886), keyboard = port(0x1d50);
  const nav = globalThis as unknown as {navigator?: unknown};
  const navBefore = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let ports: SerialPort[] = [];
  Object.defineProperty(globalThis, 'navigator', {value: {serial: {getPorts: async () => ports}}, configurable: true});
  try {
    const filters = [{usbVendorId: 0x2886}];
    // Another board already in its bootloader before the request is never taken.
    ports = [old, keyboard];
    assert.equal(await newPort(filters, 0, [old, keyboard]), null);
    ports = [old, keyboard, fresh];
    assert.equal(await newPort(filters, 0, [old, keyboard]), fresh);
    // Two new ones: unclear which, so the person picks.
    ports = [old, fresh, other];
    assert.equal(await newPort(filters, 0, [old]), null);
  } finally {
    if (navBefore) Object.defineProperty(globalThis, 'navigator', navBefore); else delete nav.navigator;
  }
});

test('an unreachable site is said by name, not as "Failed to fetch"', async () => {
  const fetchBefore = globalThis.fetch;
  globalThis.fetch = (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch;
  try {
    await assert.rejects(fetchManifest('https://x.example/fw'), /x\.example につながらない/);
  } finally { globalThis.fetch = fetchBefore; }
});
