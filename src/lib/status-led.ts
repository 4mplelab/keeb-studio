import type {SettingsClient} from '@4mplelab/keebline-zmk';

/**
 * The status LED (4mplelab/zmk-vfx-status-led, subsystem keeb__status_led). Colors are 0xRRGGBB numbers,
 * levels percent. Every request answers with the whole state.
 */
export interface LedConfig {
  brightness: number; showMs: number;
  batteryHigh: number; batteryLow: number; batteryCritical: number;
  batteryColorHigh: number; batteryColorMedium: number; batteryColorLow: number; batteryColorCritical: number;
  connColorConnected: number; connColorAdvertising: number; connColorDisconnected: number; connColorUsb: number; connShowUsb: boolean;
  chargeMode: 0 | 1 | 2; chargeColor: number; chargeHigh: number; chargeLow: number; chargeCritical: number;
  chargeColorHigh: number; chargeColorMedium: number; chargeColorLow: number; chargeColorCritical: number;
  layerMode: 0 | 1 | 2 | 3; layerShowMs: number; layerColors: number[]; layerPeripheral: boolean;
  connShowMs: number; criticalMs: number; criticalBlinks: number; criticalRepeatMin: number;
  capsColor: number; studioColor: number; chargeFullColor: number; steadyBrightness: number; connProfileBlinks: boolean;
}
export interface LedInfo {pwm: boolean; chargeInput: boolean; charging: boolean; layerCount: number; split: boolean; caps: boolean; chargeFull: boolean}
export interface LedState {current: LedConfig; defaults: LedConfig; info: LedInfo; unsaved: boolean}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
// Only Get and Reset carry the defaults (the rest leave them out, to keep the BLE answers small).
const state = (v: Record<string, any>): LedState => ({current: v.current, defaults: v.defaults ?? null, info: v.info, unsaved: !!v.hasUnsavedChanges});
/** A new state, keeping the defaults (and info) of the one before when it has none. */
export const mergeLed = (before: LedState | null, s: LedState): LedState => ({...s, defaults: s.defaults ?? before?.defaults ?? s.current, info: s.info ?? before?.info});
export const readLed = async (c: SettingsClient) => state((await c.call({get: {}})).value);
/** Shown at once, kept with the save bar (persist: false). */
export const setLed = async (c: SettingsClient, config: LedConfig) => state((await c.call({set: {config, persist: false}})).value);
/** Shown once on the LED (both halves), to try the colors. */
export type LedPreview = 'battery' | 'connection' | 'charging' | 'critical';
const PREVIEW = {battery: 0, connection: 1, charging: 2, critical: 3} as const;
export const previewLed = async (c: SettingsClient, what: LedPreview) => state((await c.call({preview: {target: PREVIEW[what]}})).value);
export const resetLed = async (c: SettingsClient) => state((await c.call({reset: {persist: false}})).value);

export const toCss = (rgb: number) => `#${(rgb & 0xffffff).toString(16).padStart(6, '0')}`;
export const fromCss = (css: string) => parseInt(css.replace('#', ''), 16) & 0xffffff;

/** The 8 colors an on/off LED can show (red, green, blue each on or off); 0 is off. */
export const BASIC_COLORS = [0xff0000, 0x00ff00, 0x0000ff, 0xffff00, 0x00ffff, 0xff00ff, 0xffffff, 0] as const;

/** How an on/off LED shows a color: each channel on when it is not 0. */
export const onOff = (rgb: number) => ((rgb & 0xff0000) ? 0xff0000 : 0) | ((rgb & 0xff00) ? 0xff00 : 0) | ((rgb & 0xff) ? 0xff : 0);
