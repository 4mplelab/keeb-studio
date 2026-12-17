import {test} from 'node:test';
import assert from 'node:assert/strict';
import {crc16, hciPacket, initPacket, serialDfu, uf2ToImage, type DfuLine} from '../src/lib/web-firmware-updater/serial-dfu.ts';

function uf2(start: number, data: Uint8Array, family = 0xada52840): Uint8Array {
  const n = Math.ceil(data.length / 256), out = new Uint8Array(n * 512), v = new DataView(out.buffer);
  for (let i = 0; i < n; i++) {
    const o = i * 512, chunk = data.subarray(i * 256, i * 256 + 256);
    [0x0a324655, 0x9e5d5157, 0x2000, start + i * 256, chunk.length, i, n, family].forEach((x, k) => v.setUint32(o + k * 4, x, true));
    out.set(chunk, o + 32);
    v.setUint32(o + 508, 0x0ab16f30, true);
  }
  return out;
}

/** The bootloader's side: unframes each packet, checks its CRC and answers with an ack header. */
function fakeBootloader({dropAck = new Set<number>(), expected = 1} = {}) {
  const packets: Uint8Array[] = [];
  let queue: Uint8Array[] = [], written = 0, want = expected;
  const line: DfuLine = {
    async write(bytes) {
      assert.equal(bytes[0], 0xc0);
      assert.equal(bytes.at(-1), 0xc0);
      const raw: number[] = [];
      for (let i = 1; i < bytes.length - 1; i++) {
        if (bytes[i] === 0xdb) raw.push(bytes[++i] === 0xdc ? 0xc0 : 0xdb);
        else raw.push(bytes[i]);
      }
      const body = Uint8Array.from(raw), len = (body[1] >> 4) | (body[2] << 4);
      assert.equal((body[0] + body[1] + body[2] + body[3]) & 0xff, 0, 'header checksum');
      assert.equal(body[1] & 0x0f, 14, 'HCI packet type');
      assert.equal(body.length, 4 + len + 2);
      assert.equal(crc16(body.subarray(0, 4 + len)), body[4 + len] | (body[5 + len] << 8), 'packet CRC');
      const seq = body[0] & 7;
      // As the bootloader does: only the expected sequence number is taken; every packet is acked with
      // the number expected next.
      if (seq === want) { packets.push(body.subarray(4, 4 + len)); want = (want + 1) % 8; }
      if (dropAck.has(++written)) return; // this ack is lost on the way
      queue.push(Uint8Array.from([0xc0, want << 3, 0, 0, 0, 0xc0]));
    },
    async read() {
      if (!queue.length) return null;
      const out = Uint8Array.from(queue.flatMap(x => [...x]));
      queue = [];
      return out;
    },
  };
  return {line, packets};
}

test('CRC16 is CRC-16/CCITT-FALSE (Nordic crc16.py)', () => {
  assert.equal(crc16(new TextEncoder().encode('123456789')), 0x29b1);
});

test('a UF2 becomes one contiguous image; gaps stay erased', () => {
  const data = new Uint8Array(600).map((_, i) => i & 0xff);
  const file = uf2(0x26000, data);
  const image = uf2ToImage(file);
  assert.equal(image.start, 0x26000);
  assert.deepEqual(image.data, data);
  // Drop the middle block: the hole is 0xFF.
  const holed = new Uint8Array([...file.subarray(0, 512), ...file.subarray(1024)]);
  const h = uf2ToImage(holed);
  assert.equal(h.data[300], 0xff);
  assert.equal(h.data[599], data[599]);
  assert.throws(() => uf2ToImage(uf2(0x26000, data, 0xe48bff56)), /nRF52840/);
  assert.throws(() => uf2ToImage(file.subarray(1)), /UF2/);
});

test('the init packet asks for the SoftDevice the image is built for', () => {
  const data = Uint8Array.from([1, 2, 3, 4]);
  const p = new DataView(initPacket({start: 0x26000, data}).buffer);
  assert.equal(p.getUint16(0, true), 0x0052);
  assert.equal(p.getUint16(8, true), 1);
  assert.equal(p.getUint16(10, true), 0x00b6);
  assert.equal(p.getUint16(12, true), crc16(data));
  assert.equal(new DataView(initPacket({start: 0x27000, data}).buffer).getUint16(10, true), 0x0123);
  assert.throws(() => initPacket({start: 0x28000, data}), /SoftDevice/);
});

test('SLIP escapes 0xC0 and 0xDB inside a packet', () => {
  const p = hciPacket(1, Uint8Array.from([0xc0, 0xdb, 0x01]));
  const inner = p.subarray(1, -1);
  assert.ok(!inner.includes(0xc0));
  assert.ok(p.join(',').includes('219,220,219,221'));
});

test('the whole application goes as start, init, data, stop with acks', async () => {
  const data = new Uint8Array(512 * 3 + 100).map((_, i) => (i * 7) & 0xff);
  data[5] = 0xc0; data[6] = 0xdb;
  const {line, packets} = fakeBootloader();
  const progress: string[] = [];
  await serialDfu(line, {start: 0x26000, data}, p => progress.push(p.phase), async () => {});
  const kind = (p: Uint8Array) => new DataView(p.buffer, p.byteOffset).getUint32(0, true);
  assert.deepEqual(packets.map(kind), [3, 1, 4, 4, 4, 4, 5]);
  const start = new DataView(packets[0].buffer, packets[0].byteOffset);
  assert.deepEqual([start.getUint32(4, true), start.getUint32(8, true), start.getUint32(12, true), start.getUint32(16, true)], [4, 0, 0, data.length]);
  assert.deepEqual(packets[1].subarray(4, -2), initPacket({start: 0x26000, data}));
  assert.deepEqual(new Uint8Array(packets.slice(2, 6).flatMap(p => [...p.subarray(4)])), data);
  assert.equal(progress[0], 'erase');
  assert.equal(progress.at(-1), 'done');
});

test('no answer from the bootloader stops the write', async () => {
  const line: DfuLine = {async write() {}, async read(ms) { await new Promise(r => setTimeout(r, Math.min(ms, 5))); return null; }};
  const t = Date.now;
  let now = 0;
  Date.now = () => (now += 600);
  try { await assert.rejects(serialDfu(line, {start: 0x26000, data: new Uint8Array(10)}, undefined, async () => {}), /応答/); }
  finally { Date.now = t; }
});

test('a lost ack sends the packet again, and the bootloader keeps it once', async () => {
  const data = new Uint8Array(2048).map((_, i) => i & 0xff);
  const {line, packets} = fakeBootloader({dropAck: new Set([4])}); // the 2nd data packet's ack
  const warn = console.warn; console.warn = () => {};
  const t = Date.now; let now = 0; Date.now = () => (now += 300);
  try { await serialDfu(line, {start: 0x26000, data}, undefined, async () => {}); }
  finally { console.warn = warn; Date.now = t; }
  assert.deepEqual(packets.map(p => p[0]), [3, 1, 4, 4, 4, 4, 5]);
  assert.deepEqual(new Uint8Array(packets.slice(2, 6).flatMap(p => [...p.subarray(4)])), data);
});

test('a half left in its bootloader by a broken write is written again from its own number', async () => {
  const data = new Uint8Array(1024).map((_, i) => i & 0xff);
  const {line, packets} = fakeBootloader({expected: 5});
  const warn = console.warn; console.warn = () => {};
  try { await serialDfu(line, {start: 0x26000, data}, undefined, async () => {}); }
  finally { console.warn = warn; }
  assert.deepEqual(packets.map(p => p[0]), [3, 1, 4, 4, 5]);
});
