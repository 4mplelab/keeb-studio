import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {angleWith, bowOf, roundsOf, straightened, strokesOf, tune, turned, wrongWay, type Move} from '../src/lib/ball-tune.ts';

// Rolled on a LisM with the 19 mm ball (Hood v2) before anything was set: up/down, then sideways.
const {v, h} = JSON.parse(readFileSync(new URL('./fixtures/ball-19mm-hood-v2.json', import.meta.url), 'utf8')) as {v: Move[]; h: Move[]};

test('ball tune: a real ball that leans 3° and bows gets +3° and 中, which nearly halves the bow', () => {
  const r = tune(v, h)!;
  assert.deepEqual([r.turn, r.strength], [3, 60]);
  assert.ok(r.before > 7 && r.before < 9, `${r.before}`);
  assert.ok(r.after < 5, `${r.after}`);
});

test('ball tune: turned by hand first, the turn found makes up for it, either way', () => {
  for (const by of [-20, -10, 5, 15]) assert.ok(Math.abs(tune(turned(v, by), turned(h, by))!.turn - (3 - by)) <= 1, `${by}`);
});

test('ball tune: measured again with what it found set, there is nothing more to turn', () => {
  assert.ok(Math.abs(tune(turned(v, 3), turned(h, 3))!.turn) <= 1);
});

test('ball tune: with one axis mirrored, the angle that levels the ball as the firmware turns it (turn, then mirror)', () => {
  const mirror = (d: Move[]): Move[] => d.map(([t, x, y]) => [t, -x, y]);
  const now = 0, r = tune(mirror(turned(v, now)), mirror(turned(h, now)))!, next = angleWith(now, r.turn, true);
  assert.equal(next, 3);
  assert.ok(Math.abs(tune(mirror(turned(v, next)), mirror(turned(h, next)))!.turn) <= 1);
  assert.equal(angleWith(179, 3, false), -178);
  assert.equal(angleWith(-179, 3, true), 178);
});

test('ball tune: straight strokes need neither; without the straightening in the firmware, only the turn', () => {
  const roll = (x: number, y: number): Move[] => Array.from({length: 320}, (_, i) => { const s = Math.floor(i / 20) % 2 ? -1 : 1; return [i * 8, x * s, y * s]; });
  const r = tune(roll(0, 20), roll(20, 0))!;
  assert.deepEqual([r.turn, r.strength], [0, 0]);
  assert.equal(tune(v, h, false)!.strength, 0);
});

test('ball tune: too little, or the wrong way, is not gone by', () => {
  assert.equal(tune([], []), null);
  assert.equal(tune(v.slice(0, 40), h), null);
  assert.equal(tune(v, v), null);
  assert.equal(wrongWay(h), true);
  assert.equal(wrongWay(v), false);
  assert.ok(strokesOf(v, 'v').length >= 16);
});

test('ball tune: the straightening leaves sideways and y alone, and is off at 0', () => {
  assert.deepEqual(straightened(v, 0), v.map(([t, x, y]) => [t, x, y]));
  assert.deepEqual(straightened(v, 80).map(m => m[2]), v.map(m => m[2]));
  assert.ok(Math.abs(bowOf(straightened(h, 80), 'h') - bowOf(h, 'h')) < 1);
});

test('ball tune: there and back counts once, and the count never goes down while rolling', () => {
  // 18 strokes up/down and 20 sideways: the last one was not turned back from.
  for (const [d, axis, rounds] of [[v, 'v', 8], [h, 'h', 9]] as const) {
    let last = 0;
    for (let i = 5; i <= d.length; i++) { const n = roundsOf(d.slice(0, i), axis); assert.ok(n === last || n === last + 1, `${axis} ${i}: ${last} -> ${n}`); last = n; }
    assert.equal(last, rounds);
  }
});
