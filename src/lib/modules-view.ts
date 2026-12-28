import type {Key} from '@4mplelab/keebline';
import type {KeyboardDefinition, ModuleType, Slot} from './definitions';
import {t} from './i18n.ts';

/** `missing`: its half does not answer the central (switched off, or not connected); the types are the last ones read, if any. */
export interface SocketState {slot: Slot; type: string | null; savedType: string | null; missing?: boolean}
export interface Decoration {kind: 'ball' | 'encoder-v' | 'encoder-h'; cx: number; cy: number; w: number; h: number; label: string}

/** Ball sizes are not known to the firmware: each viewer picks one per socket (browser only). */
const ballKey = (device: string, half: string) => `ball-size:${device}:${half}`;
/** The trackball module of a keyboard, if it has one: its sizes and the default. */
export const ballModule = (definition: KeyboardDefinition | undefined) => definition?.modules?.find(m => m.type === 'trackball');
export function ballSize(definition: KeyboardDefinition | undefined, device: string, half: string): number {
  const m = ballModule(definition), sizes = m?.ballSizes ?? [], fallback = m?.defaultBallSize ?? sizes[0] ?? 0;
  try { const v = Number(localStorage.getItem(ballKey(device, half))); return sizes.includes(v) ? v : fallback; } catch { return fallback; }
}
export function setBallSize(device: string, half: string, mm: number) {
  try { localStorage.setItem(ballKey(device, half), String(mm)); } catch { /* per-viewer convenience */ }
}

/**
 * Whether the vertical encoder can be pushed: the board takes either, the one 4mple Lab sells has no push. The firmware
 * does not know, so each viewer says so per socket (browser only); without it, its push key is not shown.
 */
const pushKey = (device: string, half: string) => `encoder-push:${device}:${half}`;
export const hasPushChoice = (type: string | null) => type === 'encoder-v';
export function encoderPush(device: string, half: string): boolean {
  try { return localStorage.getItem(pushKey(device, half)) === '1'; } catch { return false; }
}
export function setEncoderPush(device: string, half: string, on: boolean) {
  try { localStorage.setItem(pushKey(device, half), on ? '1' : '0'); } catch { /* per-viewer convenience */ }
}
/** The socket keys a module uses (position → role), less the push of an encoder that has none. */
export function usesOf(slot: Slot, type: string, device: string): [number, string][] {
  const all = Object.entries(slot.uses[type] ?? {}).map(([p, role]) => [Number(p), role] as [number, string]);
  return hasPushChoice(type) && !encoderPush(device, slot.half) ? all.filter(([, role]) => role !== '押し込み') : all;
}

const modulesOf = (definition: KeyboardDefinition | undefined): ModuleType[] => definition?.modules ?? [];
export const typeOfMode = (definition: KeyboardDefinition | undefined, mode: number | undefined) => modulesOf(definition).find(m => m.zeroshiftMode === mode)?.type ?? null;
export const moduleName = (definition: KeyboardDefinition | undefined, type: string | null) => t(modulesOf(definition).find(m => m.type === type)?.name ?? '不明');


/**
 * What the keymap shows for the sockets: the socket keys are hidden and the fitted module is drawn
 * as a 1U tile in their place (a large ball also covers a neighbouring key). Clicking the tile opens
 * the module's settings. Until the modules are known, the keys are shown as they are.
 */
export function socketView(definition: KeyboardDefinition | undefined, keys: Key[], sockets: SocketState[], device: string) {
  const hidden = new Set<number>(), roles = new Map<number, string>(), tiles: {id: string; position: number; type: string}[] = [], grow = new Set<number>();
  if (!definition) return {hidden, roles, tiles, grow, decorations: [] as Decoration[]};
  for (const {slot, type} of sockets) {
    if (!type) continue;
    for (const [p, role] of usesOf(slot, type, device)) roles.set(p, `${t(slot.label)}・${t(role)}`);
    if (!keys[slot.position]) continue;
    // A key switch module is just a key: its key stays as it is, drawn like the others (no tile).
    for (const p of slot.positions) if (!(type === 'switch' && p === slot.position)) hidden.add(p);
    if (type !== 'none' && type !== 'switch') tiles.push({id: slot.id, position: slot.position, type});
    if (type === 'switch') grow.add(slot.position); // drawn 1U like the other keys (the socket key is smaller)
    if (type === 'trackball') {
      const removes = slot.ballRemoves?.[String(ballSize(definition, device, slot.half))];
      if (removes !== undefined) hidden.add(removes);
    }
  }
  return {hidden, roles, tiles, grow, decorations: [] as Decoration[]};
}
