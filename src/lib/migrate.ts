import type {ZmkBehavior} from '@4mplelab/keebline-zmk';
import type {Backup, Portable, Sources} from './backup.ts';

/*
 * Moving a backup of one keyboard to another (LisM → LisM Pro: keyboard.json `migrateFrom`). Key numbers are
 * the same on both; keys only the new one has (Pro's touch keys) are not in the file and stay.
 */

/** A key of the old keyboard's default keymap (its demo.json), by layer index and key number. */
export type Defaults = Portable[][];

const same = (a: Portable, b: Portable) => a.behavior === b.behavior && a.param1 >>> 0 === b.param1 >>> 0 && a.param2 >>> 0 === b.param2 >>> 0 && a.macro === undefined;

/**
 * `keep`: keys still as the old keyboard shipped them get the new keyboard's current key instead (本人:
 * selectable, 2026-12-14), so its own defaults (scroll direction, battery keys, Studio unlock) stay.
 * The old keyboard's socket keys also count as unchanged when &none or the module's default (`socket`).
 * A keyboard colour (外見) is kept only when this keyboard's list has it (`palette`: its #hex values).
 */
export function migrate(b: Backup, s: Sources, o: {keep: boolean; defaults: Defaults; socket?: (layer: number, position: number) => Portable[]; palette?: {case?: string[]; caps?: string[]}}): {backup: Backup; kept: number} {
  const backup: Backup = {...b, appearance: fitColors(b.appearance, o.palette)};
  if (!b.keymap || !o.keep) return {backup, kept: 0};
  const current = portable(s.behaviors);
  let kept = 0;
  backup.keymap = {layers: b.keymap.layers.map((l, li) => ({...l, bindings: l.bindings.map((x, p) => {
    const now = s.layers[li]?.bindings[p];
    if (!now) return x;
    const d = o.defaults[li]?.[p], socket = o.socket?.(li, p) ?? [];
    if (!(d && same(x, d)) && !socket.some(y => same(x, y))) return x;
    const y = current(now);
    if (!same(x, y)) kept++;
    return y;
  })}))};
  return {backup, kept};
}

const portable = (behaviors: ZmkBehavior[]) => (x: {behaviorId: number; param1: number; param2: number}): Portable => {
  const b = behaviors.find(b => b.id === x.behaviorId);
  return {behavior: b ? b.alias || b.name : '', param1: x.param1 >>> 0, param2: x.param2 >>> 0};
};

const fitColors = (appearance: unknown, palette?: {case?: string[]; caps?: string[]}) => {
  const a = appearance as {colors?: {case?: string; caps?: string}} | undefined;
  if (!a?.colors) return appearance;
  const has = (list: string[] | undefined, c: string | undefined) => !!c && !!list?.some(x => x.toLowerCase() === c.toLowerCase());
  const colors = {
    ...(has(palette?.case, a.colors.case) ? {case: a.colors.case} : {}),
    ...(has(palette?.caps, a.colors.caps) ? {caps: a.colors.caps} : {}),
  };
  return {...a, colors: Object.keys(colors).length ? colors : undefined};
};
