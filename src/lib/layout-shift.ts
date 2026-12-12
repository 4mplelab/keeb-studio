import type {SettingsClient, ZmkBehavior} from '@4mplelab/keebline-zmk';
import {t} from './i18n.ts';

/*
 * US -> JIS conversion and Ctrl/Cmd swap for each connection (4mplelab/zmk-feature-endpoint-layout-shift, over
 * kot149/zmk-layout-shift). The firmware keeps a mask per connection (bit i = maps[i]); the keyboard applies it
 * when it switches connection. A toggle key or 「いまの状態」 changes it only until the next switch.
 */
export const JIS_MAP = 'layout_shift_map_us_to_jis';
export const SWAP_MAP = 'layout_shift_map_swap_ctrl_cmd';

export interface LayoutShiftEndpoint {index: number; isUsb: boolean; bleProfileIndex: number; mask: number}
export interface LayoutShiftState {maps: string[]; endpoints: LayoutShiftEndpoint[]; active: number; current: number}

export const bitOf = (s: LayoutShiftState, map: string) => { const i = s.maps.indexOf(map); return i < 0 ? 0 : 1 << i; };
export const has = (s: LayoutShiftState, mask: number, map: string) => { const b = bitOf(s, map); return !!b && !!(mask & b); };
export const withMap = (s: LayoutShiftState, mask: number, map: string, on: boolean) => { const b = bitOf(s, map); return on ? mask | b : mask & ~b; };
/** The saved mask of the connection in use. */
export const savedNow = (s: LayoutShiftState) => s.endpoints.find(e => e.index === s.active)?.mask ?? 0;

const take = (v: any): LayoutShiftState => ({maps: v?.maps ?? [], active: v?.activeEndpointIndex ?? 0, current: v?.currentMask ?? 0,
  endpoints: (v?.endpoints ?? []).map((e: any) => ({index: e.index ?? 0, isUsb: !!e.isUsb, bleProfileIndex: e.bleProfileIndex ?? 0, mask: e.mask ?? 0}))});
export const readLayoutShift = (c: SettingsClient) => c.call({getState: {}}).then(r => take(r.value));
export const setEndpointLayoutShift = (c: SettingsClient, endpointIndex: number, mask: number) => c.call({setEndpoint: {endpointIndex, mask}}).then(r => take(r.value));
/** Until the next connection switch (not saved). */
export const setCurrentLayoutShift = (c: SettingsClient, mask: number) => c.call({setCurrent: {mask}}).then(r => take(r.value));

/** The GUI key's name on the host (os-detection numbers: 2 Windows, 3 macOS, 4 Linux, 5 iOS, 6 Android). */
export function guiName(detected: number | undefined): string | null {
  return detected === 3 || detected === 5 ? 'Cmd' : detected === 2 ? 'Win' : detected === 4 ? 'Super' : detected === 6 ? 'Meta' : null;
}
/** 「Ctrl と Win を入れ替え」: the keys named as on that host (Mac: Cmd first). */
export function swapLabel(detected: number | undefined): string {
  const gui = guiName(detected);
  if (!gui) return t('Ctrl の入れ替え');
  return gui === 'Cmd' ? t('Cmd と Ctrl を入れ替え') : t`Ctrl と ${gui} を入れ替え`;
}
/** What each key types when the swap is on: [the key in the keymap, what it types]. */
export function swapPairs(detected: number | undefined): [string, string][] {
  const gui = guiName(detected) ?? 'Cmd';
  return [['Ctrl', gui], [gui, 'Ctrl']];
}

/*
 * The firmware's layout shift behaviors (display names of zmk-feature-endpoint-layout-shift's dtsi). They are the
 * 「配列・OS」 role; zmk-layout-shift's own &kpls / &mtls / &tog_ls are not offered (&kp already converts).
 */
export const LAYOUT_KEYS = [
  {name: 'US/JIS', group: 'layout', easy: 'US と JIS を切り替える', key: 'US/JIS'},
  {name: 'JIS', group: 'layout', easy: 'JIS にする', key: 'JIS'},
  {name: 'US', group: 'layout', easy: 'US にする', key: 'US'},
  {name: 'Swap', group: 'swap', easy: '入れ替えを切り替える', key: 'Ctrl 入替'},
  {name: 'Swap On', group: 'swap', easy: '入れ替える', key: 'Ctrl 入替 オン'},
  {name: 'Swap Off', group: 'swap', easy: '戻す', key: 'Ctrl 入替 オフ'},
] as const;
const lower = (s: string) => s.toLowerCase();
export const layoutKeyOf = (b: ZmkBehavior | undefined) => b ? LAYOUT_KEYS.find(k => lower(k.name) === lower(b.name)) : undefined;
/** zmk-layout-shift's own behaviors, left out of そのほかの動作. */
export const isLayoutShiftInternal = (b: ZmkBehavior) => /^(key press|mod-tap) with layout shift$|^toggle layout shift( on| off)?$/i.test(b.name);

/** Sent on window when this app changed the layout shift (the 接続 page): the header reads it again at once. */
export const LAYOUT_SHIFT_CHANGED = 'keeb:layout-shift-changed';
export const layoutShiftChanged = () => dispatchEvent(new Event(LAYOUT_SHIFT_CHANGED));
