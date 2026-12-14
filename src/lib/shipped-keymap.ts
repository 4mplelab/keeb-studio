import type {KeyboardDefinition} from './definitions';
import {keycodes} from './keycodes';

/* The keymap a keyboard ships with (demo.json, written as in its ZMK keymap) as the numbers ZMK stores. */

// Constants of dt-bindings/zmk (bt.h, outputs.h, pointing.h, vfx_status_led.h).
const CONSTANTS: Record<string, number> = {
  BT_CLR: 0, BT_NXT: 1, BT_PRV: 2, BT_SEL: 3, BT_CLR_ALL: 4, BT_DISC: 5, BT_CLR_CMD: 0, BT_NXT_CMD: 1, BT_PRV_CMD: 2, BT_CLR_ALL_CMD: 4, OUT_TOG: 0, OUT_USB: 1, OUT_BLE: 2, SLED_BATTERY: 0, SLED_CONNECTION: 1, SLED_BOTH: 2,
  MB1: 1, LCLK: 1, MB2: 2, RCLK: 2, MB3: 4, MCLK: 4, MB4: 8, MB5: 16,
};
const WRAP: Record<string, number> = {LC: 0, LS: 1, LA: 2, LG: 3, RC: 4, RS: 5, RA: 6, RG: 7};
const axis = (x: number, y: number) => (((x & 0xffff) << 16) | (y & 0xffff)) >>> 0;

/** A keymap parameter ("LS(N9)", "BT_SEL", "SCRL_UP", "3") as the number ZMK stores. */
export function param(text: string, scroll: number): number {
  if (/^-?\d+$/.test(text)) return Number(text) >>> 0;
  const wrap = /^(\w\w)\((.*)\)$/.exec(text);
  if (wrap && wrap[1] in WRAP) return (param(wrap[2], scroll) | (1 << (WRAP[wrap[1]] + 24))) >>> 0;
  if (text in CONSTANTS) return CONSTANTS[text];
  const dir = /^(SCRL|MOVE)_(UP|DOWN|LEFT|RIGHT)$/.exec(text);
  if (dir) {
    const v = dir[1] === 'SCRL' ? scroll : 600, up = dir[1] === 'SCRL' ? v : -v; // scroll up is +Y, moving up is -Y
    return dir[2] === 'UP' ? axis(0, up) : dir[2] === 'DOWN' ? axis(0, -up) : axis(dir[2] === 'LEFT' ? -v : v, 0);
  }
  return keycodes.find(k => k.names.includes(text))?.value ?? 0;
}

/** The keymap the keyboard ships with (demo.json), by behavior alias: what a moved backup is compared with (migrate.ts). */
export function shippedKeymap(definition: KeyboardDefinition): {behavior: string; param1: number; param2: number}[][] {
  const constants = Object.fromEntries(Object.values(definition.behaviors ?? {}).flatMap(c => c.values.flatMap(v => (v.constant ? [[v.constant, v.value]] : []))));
  const scroll = definition.demo?.scroll ?? 10, value = (x: string) => (x in constants ? constants[x] : param(x, scroll));
  return (definition.demo?.layers ?? []).map(l => l.bindings.map(text => {
    const [head, ...rest] = text.replace(/^&/, '').split(' ');
    return {behavior: head, param1: rest[0] ? value(rest[0]) : 0, param2: rest[1] ? value(rest[1]) : 0};
  }));
}
