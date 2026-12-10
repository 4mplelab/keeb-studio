import type {Key} from '@4mplelab/keebline';
import type {KeyboardDefinition, ModuleType, Slot} from './definitions';
import {t} from './i18n.ts';

export interface SocketState {slot: Slot; type: string | null; savedType: string | null}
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
    for (const [p, role] of Object.entries(slot.uses[type] ?? {})) roles.set(Number(p), `${t(slot.label)}・${t(role)}`);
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
