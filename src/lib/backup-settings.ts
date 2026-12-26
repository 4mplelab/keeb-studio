import type {SettingsClient} from '@4mplelab/keebline-zmk';
import {nameProfile, readActivity, readPriority, readProfiles, writeActivity, writePriority, type Activity} from './device.ts';
import {layoutShiftChanged, readLayoutShift, setEndpointLayoutShift} from './layout-shift.ts';
import {readLed, setLed, type LedConfig} from './status-led.ts';
import {readHoldTaps, setHoldTap, type HoldTapParams} from './runtime-behaviors.ts';
import {SOURCE_THIS, type CustomItem, type CustomStore, type Tried} from './custom-store.ts';
import type {Runtime} from './use-runtime.ts';

/*
 * The backup's settings other than the keymap and the runtime behaviors: hold-taps (判定時間), the connections
 * (接続), power saving and the LED (本体・LED). The connections are kept by USB / BLE profile number, not by the
 * firmware's endpoint index, and US/JIS by map name, so they fit another keyboard's firmware.
 */
export interface ConnectionBackup {
  /** Per connection: the layer turned on (an order number; -1 leave as is, -2 the OS's) and the layout shift maps on. */
  endpoints: {usb: boolean; profile: number; layer?: number; maps?: string[]}[];
  osLayers?: {os: number; value: number}[];
  /** A BLE profile's OS set by hand (0: detect). */
  overrides?: {profile: number; os: number}[];
  /** Names of the registered profiles (only written to profiles registered on the keyboard restored to). */
  names?: {profile: number; name: string}[];
  /** USB or BLE first (0 / 1). */
  priority?: number;
  /** zmk-feature-ble-radio: the transmit power (both halves alike) and the Bluetooth name. */
  radio?: {txPowerDbm?: number; name?: string};
}
/** `pro`: LisM Pro's own settings (zmk-config-LisMPro's custom settings), each half's, without the battery's learnt full voltage. */
export interface DeviceBackup {power?: Activity; led?: LedConfig; pro?: CustomItem[]}
export type HoldTapBackup = {name: string; params: HoldTapParams}[];

export interface SettingsSources {
  holdTap?: SettingsClient | null; statusLed?: SettingsClient | null; ble?: SettingsClient | null; defaultLayer?: SettingsClient | null;
  osDetection?: SettingsClient | null; layoutShift?: SettingsClient | null; activity?: SettingsClient | null;
  /** zmk-feature-ble-radio and LisM Pro's settings, when the firmware has them. */
  radio?: CustomStore | null; pro?: CustomStore | null;
  /** The trackball sensor's settings (the PAW3222 driver's custom setting). */
  paw?: CustomStore | null;
  /** How much each trackball's near-vertical movements are straightened (zmk-input-processor-straighten), by processor name. */
  straighten?: CustomStore | null;
  /**
   * What the app keeps until 「キーボードに保存」 (Runtime.pending, by the pages' kinds and keys). The pages show it
   * over the keyboard's value, and so does everything read here: a value read and sent back changes nothing, and a
   * part sent in part keeps the rest as the screen has it.
   */
  pending?: Runtime['pending'];
  /** The LED page's values not sent to the keyboard yet (Runtime.draft). */
  draft?: Runtime['draft'];
}
/** The LED as its page shows it: the values changed there and not sent yet, else the keyboard's. */
const ledDraft = (s: SettingsSources) => (s.draft?.('statusLed') as {set?: {config?: LedConfig}} | null)?.set?.config;
/** Keeps a change until 「キーボードに保存」 (Runtime.stage), with the same keys the 接続 / 本体 pages use. */
export type Stage = (kind: 'connection' | 'power' | 'device', key: string, before: unknown, after: unknown, write: (() => Promise<unknown>) | Tried) => void;
export interface SettingsApply {
  stage?: Stage;
  /** A kind changed with persist: false (saved by the save bar). */
  mark: (kind: 'holdTap' | 'statusLed') => void;
  /** The request the save bar sends for a kind edited only on the screen (the LED). */
  setDraft?: (kind: 'statusLed', request: Record<string, unknown>) => void;
}

/** The same settings, whatever the order of their names (only the names `a` has). */
export const sameValues = (a: object, b: object) => Object.entries(a).every(([k, v]) => JSON.stringify(v) === JSON.stringify((b as Record<string, unknown>)[k]));

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function readHoldTapBackup(c: SettingsClient): Promise<HoldTapBackup> {
  return (await readHoldTaps(c)).list.map(h => ({name: h.name, params: h.current}));
}
export async function restoreHoldTaps(b: HoldTapBackup, c: SettingsClient, a: SettingsApply) {
  const have = new Map((await readHoldTaps(c)).list.map(h => [h.name, h.current] as const));
  // Only what differs: a setting sent back as it is changes nothing (and is not counted as a change to save).
  // (Marked before the write, as in lib/backup: one that fails later leaves the ones before it listed.)
  for (const h of b) { const cur = have.get(h.name); if (cur && !sameValues(cur, h.params)) { a.mark('holdTap'); await setHoldTap(c, h.name, h.params); } }
}

export async function readConnection(s: SettingsSources): Promise<ConnectionBackup | undefined> {
  const list: ConnectionBackup['endpoints'] = [];
  const at = (usb: boolean, profile: number) => {
    let e = list.find(x => x.usb === usb && (usb || x.profile === profile));
    if (!e) { e = {usb, profile: usb ? 0 : profile}; list.push(e); }
    return e;
  };
  const out: ConnectionBackup = {endpoints: list};
  // As the 接続 page shows each value: the one kept for 「キーボードに保存」, else the keyboard's.
  const shown = <T,>(key: string, read: T) => (s.pending?.('connection', key) as T | undefined) ?? read;
  if (s.defaultLayer) {
    const v = (await s.defaultLayer.call({getState: {}})).value;
    for (const e of v.endpoints ?? []) at(!!e.isUsb, e.bleProfileIndex ?? 0).layer = shown(`layer:${e.index}`, e.value);
    out.osLayers = (v.osLayers ?? []).map((o: any) => ({os: o.os, value: shown(`oslayer:${o.os}`, o.value)}));
  }
  if (s.layoutShift) {
    const v = await readLayoutShift(s.layoutShift);
    for (const e of v.endpoints) { const mask = shown(`shift:${e.index}`, e.mask); at(e.isUsb, e.bleProfileIndex).maps = v.maps.filter((_, i) => mask & (1 << i)); }
  }
  if (s.osDetection) out.overrides = ((await s.osDetection.call({getState: {}})).value.bleProfiles ?? []).map((o: any) => ({profile: o.index, os: shown(`os:${o.index}`, o.override ?? 0)}));
  if (s.ble) {
    out.names = (await readProfiles(s.ble)).profiles.filter(p => !p.open).map(p => ({profile: p.index, name: shown(`name:${p.index}`, p.name)})).filter(p => p.name);
    out.priority = shown('priority', await readPriority(s.ble).catch(() => undefined));
  }
  if (s.radio) {
    const items = await s.radio.list().catch(() => [] as CustomItem[]);
    const v = (key: string) => s.pending?.('device', `radio:${key}`) ?? items.find(i => i.key === key && i.source === SOURCE_THIS)?.value;
    const tx = v('tx_power_dbm'), name = v('name');
    if (tx !== undefined || name !== undefined) out.radio = {txPowerDbm: typeof tx === 'number' ? tx : undefined, name: typeof name === 'string' ? name : undefined};
  }
  return s.defaultLayer || s.layoutShift || s.osDetection || s.ble || out.radio ? out : undefined;
}

/**
 * Stages every connection setting of the file (written on 「キーボードに保存」): `stage` keeps a value that differs
 * from the keyboard's and drops the one kept before when the file has the keyboard's again. `order` turns a layer
 * order number of the file into this keyboard's (after the layers were added / moved).
 */
export async function restoreConnection(b: ConnectionBackup, s: SettingsSources, stage: Stage, order: (n: number) => number) {
  // The radio, with the same keys as 接続 → 電波 (the power goes to every half, as there).
  if (b.radio && s.radio) {
    const store = s.radio, items = await store.list().catch(() => [] as CustomItem[]);
    const now = (key: string) => items.find(i => i.key === key && i.source === SOURCE_THIS)?.value;
    const tx = b.radio.txPowerDbm, name = b.radio.name, sources = [...new Set(items.filter(i => i.key === 'tx_power_dbm').map(i => i.source))];
    if (tx !== undefined && now('tx_power_dbm') !== undefined)
      stage('device', 'radio:tx_power_dbm', now('tx_power_dbm'), tx, async () => { for (const src of sources) await store.write('tx_power_dbm', src, tx); });
    if (name !== undefined && now('name') !== undefined)
      stage('device', 'radio:name', now('name'), name, () => store.write('name', SOURCE_THIS, name));
  }
  const find = (usb: boolean, profile: number) => b.endpoints.find(x => x.usb === usb && (usb || x.profile === profile));
  const layerOf = (n: number) => (n >= 0 ? order(n) : n);
  if (s.defaultLayer) {
    const c = s.defaultLayer, v = (await c.call({getState: {}})).value;
    for (const e of v.endpoints ?? []) {
      const f = find(!!e.isUsb, e.bleProfileIndex ?? 0);
      if (f?.layer === undefined) continue;
      const value = layerOf(f.layer);
      stage('connection', `layer:${e.index}`, e.value, value, () => c.call({setEndpointLayer: {endpointIndex: e.index, value}}));
    }
    for (const o of b.osLayers ?? []) {
      const cur = (v.osLayers ?? []).find((x: any) => x.os === o.os);
      if (!cur) continue;
      const value = layerOf(o.value);
      stage('connection', `oslayer:${o.os}`, cur.value, value, () => c.call({setOsLayer: {os: o.os, value}}));
    }
  }
  if (s.layoutShift) {
    const c = s.layoutShift, v = await readLayoutShift(c);
    for (const e of v.endpoints) {
      const f = find(e.isUsb, e.bleProfileIndex);
      if (!f?.maps) continue;
      const mask = f.maps.reduce((m, name) => (v.maps.includes(name) ? m | (1 << v.maps.indexOf(name)) : m), 0);
      stage('connection', `shift:${e.index}`, e.mask, mask, () => setEndpointLayoutShift(c, e.index, mask).then(layoutShiftChanged));
    }
  }
  if (s.osDetection && b.overrides) {
    const c = s.osDetection, now = ((await c.call({getState: {}})).value.bleProfiles ?? []) as {index: number; override?: number}[];
    for (const o of b.overrides) {
      const cur = now.find(x => x.index === o.profile);
      if (cur) stage('connection', `os:${o.profile}`, cur.override ?? 0, o.os, () => c.call({setBleOverride: {profileIndex: o.profile, os: o.os}}));
    }
  }
  if (s.ble) {
    const c = s.ble, {profiles} = await readProfiles(c);
    for (const n of b.names ?? []) {
      const cur = profiles.find(x => x.index === n.profile);
      if (cur && !cur.open) stage('connection', `name:${n.profile}`, cur.name, n.name, () => nameProfile(c, n.profile, n.name));
    }
    if (b.priority !== undefined) {
      const before = await readPriority(c).catch(() => undefined), value = b.priority;
      if (before !== undefined) stage('connection', 'priority', before, value, () => writePriority(c, value));
    }
  }
}

/** The idle / sleep times as 本体 shows them: the ones kept for 「キーボードに保存」, else the keyboard's (throws when it has none). */
export async function shownPower(s: SettingsSources): Promise<Activity> {
  const a = (s.pending?.('power', 'activity') as Activity | undefined) ?? await readActivity(s.activity!);
  return {idleMs: a.idleMs, sleepMs: a.sleepMs};
}
export async function readDevice(s: SettingsSources): Promise<DeviceBackup | undefined> {
  const out: DeviceBackup = {};
  // As 本体 and LED show them: what is kept for 「キーボードに保存」 and the LED values not sent yet, else the keyboard's.
  if (s.activity) out.power = await shownPower(s).catch(() => undefined);
  if (s.statusLed) out.led = ledDraft(s) ?? (await readLed(s.statusLed)).current;
  if (s.pro) {
    // Not the full voltage the battery taught (it belongs to those cells) nor the one-shot request.
    const skip = (key: string) => key === 'full_request' || key.endsWith('_full_mv');
    const items = (await s.pro.list().catch(() => [] as CustomItem[])).filter(i => !skip(i.key))
      .map(i => ({...i, value: (s.pending?.('device', `pro:${i.key}:${i.source}`) as CustomItem['value'] | undefined) ?? i.value}));
    if (items.length) out.pro = items;
  }
  return out.power || out.led || out.pro ? out : undefined;
}
export async function restoreDevice(b: DeviceBackup, s: SettingsSources, a: SettingsApply) {
  // LisM Pro's settings, with the same keys as 本体 (only those this firmware has, on the halves it has).
  if (b.pro && s.pro && a.stage) {
    const store = s.pro, now = await store.list().catch(() => [] as CustomItem[]);
    for (const x of b.pro) {
      const cur = now.find(i => i.key === x.key && i.source === x.source);
      if (cur) a.stage('device', `pro:${x.key}:${x.source}`, cur.value, x.value, () => store.write(x.key, x.source, x.value));
    }
  }
  if (b.power && s.activity && a.stage) {
    // The same times are no change (readActivity gives only the two times, as here).
    const c = s.activity, before = await readActivity(c), next = {idleMs: b.power.idleMs, sleepMs: b.power.sleepMs};
    a.stage('power', 'activity', before, next, () => writeActivity(c, next));
  }
  if (b.led && s.statusLed) {
    // Values this firmware does not have are left out; ones the file does not have stay as the LED page shows them.
    const now = ledDraft(s) ?? (await readLed(s.statusLed)).current;
    const config = {...now, ...Object.fromEntries(Object.entries(b.led).filter(([k]) => k in now))} as LedConfig;
    // One colour for each layer place of this keyboard: the places a file does not have keep theirs (the firmware would
    // turn them off), and colours past the last place are left out (more than its message holds cannot be read).
    if (Array.isArray(b.led.layerColors)) config.layerColors = now.layerColors.map((c, i) => b.led!.layerColors[i] ?? c);
    // The same values are not written (and not counted as a change to save).
    if (!sameValues(config, now)) {
      a.mark('statusLed');
      await setLed(s.statusLed, config);
      a.setDraft?.('statusLed', {set: {config, persist: true}});
    }
  }
}
