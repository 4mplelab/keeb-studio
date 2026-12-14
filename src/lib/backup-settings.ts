import type {SettingsClient} from '@4mplelab/keebline-zmk';
import {nameProfile, readActivity, readPriority, readProfiles, writeActivity, writePriority, type Activity} from './device.ts';
import {layoutShiftChanged, readLayoutShift, setEndpointLayoutShift} from './layout-shift.ts';
import {readLed, setLed, type LedConfig} from './status-led.ts';
import {readHoldTaps, setHoldTap, type HoldTapParams} from './runtime-behaviors.ts';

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
}
export interface DeviceBackup {power?: Activity; led?: LedConfig}
export type HoldTapBackup = {name: string; params: HoldTapParams}[];

export interface SettingsSources {
  holdTap?: SettingsClient | null; statusLed?: SettingsClient | null; ble?: SettingsClient | null; defaultLayer?: SettingsClient | null;
  osDetection?: SettingsClient | null; layoutShift?: SettingsClient | null; activity?: SettingsClient | null;
}
/** Keeps a change until 「キーボードに保存」 (Runtime.stage), with the same keys the 接続 / 本体 pages use. */
export type Stage = (kind: 'connection' | 'power', key: string, before: unknown, after: unknown, write: () => Promise<unknown>) => void;
export interface SettingsApply {
  stage?: Stage;
  /** A kind changed with persist: false (saved by the save bar). */
  mark: (kind: 'holdTap' | 'statusLed') => void;
  /** The request the save bar sends for a kind edited only on the screen (the LED). */
  setDraft?: (kind: 'statusLed', request: Record<string, unknown>) => void;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function readHoldTapBackup(c: SettingsClient): Promise<HoldTapBackup> {
  return (await readHoldTaps(c)).list.map(h => ({name: h.name, params: h.current}));
}
export async function restoreHoldTaps(b: HoldTapBackup, c: SettingsClient, a: SettingsApply) {
  const have = new Set((await readHoldTaps(c)).list.map(h => h.name));
  let changed = false;
  for (const h of b) if (have.has(h.name)) { await setHoldTap(c, h.name, h.params); changed = true; }
  if (changed) a.mark('holdTap');
}

export async function readConnection(s: SettingsSources): Promise<ConnectionBackup | undefined> {
  const list: ConnectionBackup['endpoints'] = [];
  const at = (usb: boolean, profile: number) => {
    let e = list.find(x => x.usb === usb && (usb || x.profile === profile));
    if (!e) { e = {usb, profile: usb ? 0 : profile}; list.push(e); }
    return e;
  };
  const out: ConnectionBackup = {endpoints: list};
  if (s.defaultLayer) {
    const v = (await s.defaultLayer.call({getState: {}})).value;
    for (const e of v.endpoints ?? []) at(!!e.isUsb, e.bleProfileIndex ?? 0).layer = e.value;
    out.osLayers = (v.osLayers ?? []).map((o: any) => ({os: o.os, value: o.value}));
  }
  if (s.layoutShift) {
    const v = await readLayoutShift(s.layoutShift);
    for (const e of v.endpoints) at(e.isUsb, e.bleProfileIndex).maps = v.maps.filter((_, i) => e.mask & (1 << i));
  }
  if (s.osDetection) out.overrides = ((await s.osDetection.call({getState: {}})).value.bleProfiles ?? []).map((o: any) => ({profile: o.index, os: o.override ?? 0}));
  if (s.ble) {
    out.names = (await readProfiles(s.ble)).profiles.filter(p => !p.open && p.name).map(p => ({profile: p.index, name: p.name}));
    out.priority = await readPriority(s.ble).catch(() => undefined);
  }
  return s.defaultLayer || s.layoutShift || s.osDetection || s.ble ? out : undefined;
}

/**
 * Stages every connection setting that differs (written on 「キーボードに保存」). `order` turns a layer order number
 * of the file into this keyboard's (after the layers were added / moved).
 */
export async function restoreConnection(b: ConnectionBackup, s: SettingsSources, stage: Stage, order: (n: number) => number) {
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

export async function readDevice(s: SettingsSources): Promise<DeviceBackup | undefined> {
  const out: DeviceBackup = {};
  if (s.activity) out.power = await readActivity(s.activity).catch(() => undefined);
  if (s.statusLed) out.led = (await readLed(s.statusLed)).current;
  return out.power || out.led ? out : undefined;
}
export async function restoreDevice(b: DeviceBackup, s: SettingsSources, a: SettingsApply) {
  if (b.power && s.activity && a.stage) {
    const c = s.activity, before = await readActivity(c), next = {idleMs: b.power.idleMs, sleepMs: b.power.sleepMs};
    a.stage('power', 'activity', before, next, () => writeActivity(c, next));
  }
  if (b.led && s.statusLed) {
    // Values this firmware does not have are left out; ones the file does not have keep this keyboard's.
    const now = (await readLed(s.statusLed)).current;
    const config = {...now, ...Object.fromEntries(Object.entries(b.led).filter(([k]) => k in now))} as LedConfig;
    await setLed(s.statusLed, config);
    a.setDraft?.('statusLed', {set: {config, persist: true}});
    a.mark('statusLed');
  }
}
