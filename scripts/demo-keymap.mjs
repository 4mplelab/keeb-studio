#!/usr/bin/env node
// The demo keyboard's keymap (src/keyboards/<id>/demo.json) from the keyboard's ZMK keymap file, so the demo
// starts with what the real keyboard ships with.
//
//   node scripts/demo-keymap.mjs <path/to/keyboard.keymap> > src/keyboards/<id>/demo.json
//
// Bindings stay as written in the keymap ("&kp Q", "&mt LALT S"); the demo reads them (src/lib/mock-session.ts).
// Reserved layers (status = "reserved") are counted for how many layers can be added, but not listed.
import {readFileSync} from 'node:fs';

const [file] = process.argv.slice(2);
if (!file) { console.error('usage: node scripts/demo-keymap.mjs <keymap file>'); process.exit(1); }
const source = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

// #define NAME value (numbers only), used for layer names in bindings and scroll speed.
const defines = Object.fromEntries([...source.matchAll(/^#define\s+(\w+)\s+(-?\d+)\s*$/gm)].map(m => [m[1], m[2]]));

/** The body of the node opened at `from` (after its "{"), up to the matching "}". */
function body(text, from) {
  let depth = 1, i = from;
  for (; i < text.length && depth; i++) { if (text[i] === '{') depth++; else if (text[i] === '}') depth--; }
  return text.slice(from, i - 1);
}
const keymapAt = source.search(/compatible\s*=\s*"zmk,keymap"/);
if (keymapAt < 0) { console.error('no zmk,keymap node'); process.exit(1); }
const open = source.lastIndexOf('{', keymapAt);
const keymap = body(source, open + 1);

const layers = [];
let reserved = 0;
for (const m of keymap.matchAll(/(\w+)\s*\{/g)) {
  const inner = body(keymap, m.index + m[0].length);
  const bindings = /bindings\s*=\s*<([\s\S]*?)>\s*;/.exec(inner.replace(/sensor-bindings\s*=\s*<[\s\S]*?>\s*;/g, ''));
  if (!bindings) continue;
  if (/status\s*=\s*"reserved"/.test(inner)) { reserved++; continue; }
  const name = /display-name\s*=\s*"([^"]*)"/.exec(inner)?.[1] ?? m[1];
  const list = bindings[1].split('&').map(x => x.trim().replace(/\s+/g, ' ')).filter(Boolean)
    .map(x => `&${x.split(' ').map(t => defines[t] ?? t).join(' ')}`);
  layers.push({name, bindings: list});
}
const sizes = new Set(layers.map(l => l.bindings.length));
if (sizes.size !== 1) console.error(`warning: layers have different lengths: ${[...sizes].join(', ')}`);
process.stdout.write(JSON.stringify({source: file.split('/').slice(-3).join('/'), maxLayers: layers.length + reserved, scroll: Number(defines.ZMK_POINTING_DEFAULT_SCRL_VAL ?? 10), layers}, null, 1) + '\n');
