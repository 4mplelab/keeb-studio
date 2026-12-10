#!/usr/bin/env node
// Socket key defaults for a keyboard definition, from the firmware keymap (.keymap).
// When a module changes, the app writes these back to keys that come into use again
// ("復元は FW のデフォルト"). Layer ids are the compiled layer order (ZMK gives layer i the id i).
//
//   node scripts/socket-defaults.mjs <path/to/board.keymap> <src/keyboards/<id>/keyboard.json>
//
// Handles what socket keys use: &kp (with LS(..) etc.), &msc / &mmv (SCRL_* / MOVE_* with the
// keymap's ZMK_POINTING_DEFAULT_* overrides), &mkp, &trans, &none. Anything else stops the script.
import {readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const codes = require('../keebline/packages/zmk/keycodes.json');
const [keymapPath, definitionPath] = process.argv.slice(2);
if (!keymapPath || !definitionPath) { console.error('usage: socket-defaults.mjs <keymap> <definition.json>'); process.exit(2); }

const source = readFileSync(keymapPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const define = name => Number(source.match(new RegExp(`#define\\s+${name}\\s+(-?\\d+)`))?.[1]);
const scroll = define('ZMK_POINTING_DEFAULT_SCRL_VAL') || 10, move = define('ZMK_POINTING_DEFAULT_MOVE_VAL') || 600;
const y = v => (v & 0xffff) >>> 0, x = v => ((v & 0xffff) << 16) >>> 0;
const pointing = {SCRL_UP: y(scroll), SCRL_DOWN: y(-scroll), SCRL_LEFT: x(-scroll), SCRL_RIGHT: x(scroll),
  MOVE_UP: y(-move), MOVE_DOWN: y(move), MOVE_LEFT: x(-move), MOVE_RIGHT: x(move)};
const mods = {LC: 1, LS: 2, LA: 4, LG: 8, RC: 16, RS: 32, RA: 64, RG: 128};
const mouseButtons = {MB1: 1, MB2: 2, MB3: 4, MB4: 8, MB5: 16, LCLK: 1, RCLK: 2, MCLK: 4};
function keycode(text) {
  const m = text.match(/^([A-Z]{2})\((.*)\)$/);
  if (m && mods[m[1]] !== undefined) return (keycode(m[2]) | mods[m[1]] << 24) >>> 0;
  if (codes[text] === undefined) throw Error(`unknown key code ${text}`);
  return codes[text];
}
function binding(text) {
  const [alias, ...args] = text.slice(1).split(/\s+/);
  if (alias === 'trans' || alias === 'none') return {alias, param1: 0, param2: 0};
  if (alias === 'kp') return {alias, param1: keycode(args.join('')), param2: 0};
  if (alias === 'msc' || alias === 'mmv') { const v = pointing[args[0]]; if (v === undefined) throw Error(`unknown ${text}`); return {alias, param1: v, param2: 0}; }
  if (alias === 'mkp') { const v = mouseButtons[args[0]]; if (v === undefined) throw Error(`unknown ${text}`); return {alias, param1: v, param2: 0}; }
  throw Error(`not supported for a socket key: ${text}`);
}

const keymap = source.slice(source.indexOf('"zmk,keymap"'));
const layers = [...keymap.matchAll(/(?<![-\w])bindings\s*=\s*<([^>]*)>/g)].map(m => m[1].trim().split(/\s+(?=&)/).map(s => s.trim().replace(/\s+/g, ' ')));
const definition = JSON.parse(readFileSync(definitionPath, 'utf8'));
for (const slot of definition.slots) {
  slot.defaults = Object.fromEntries(layers.map((bindings, id) => [id, Object.fromEntries(slot.positions.map(p => {
    if (!bindings[p]) throw Error(`layer ${id} has no key ${p}`);
    return [p, binding(bindings[p])];
  }))]));
}
writeFileSync(definitionPath, JSON.stringify(definition, null, 1) + '\n');
console.log(`${definitionPath}: ${layers.length} layers, socket keys ${definition.slots.map(s => s.positions.join('/')).join(' ')}`);
