import {test} from 'node:test';
import assert from 'node:assert/strict';
import {shiftedLabel} from '../src/lib/jis.ts';

const key = (usage: number, mods = 0) => ((mods << 24) | (7 << 16) | usage) >>> 0;

test('Shift + a key is drawn as the symbol it types', () => {
  assert.equal(shiftedLabel(key(0x26, 0x02), false), '(');   // LS(N9), US
  assert.equal(shiftedLabel(key(0x26, 0x20), false), '(');   // RS(N9)
  assert.equal(shiftedLabel(key(0x26, 0x02), true), ')');    // JIS: Shift + 9 is )
  assert.equal(shiftedLabel(key(0x1e, 0x02), true), '!');    // JIS same as US: falls back to US
  assert.equal(shiftedLabel(key(0x33, 0x02), false), ':');   // LS(SEMI)
});

test('no symbol without Shift, with other modifiers too, or for letters', () => {
  assert.equal(shiftedLabel(key(0x26), false), null);
  assert.equal(shiftedLabel(key(0x26, 0x03), false), null);  // Ctrl + Shift
  assert.equal(shiftedLabel(key(0x04, 0x02), false), null);  // Shift + A: drawn as A already
});
