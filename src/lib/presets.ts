import type {Backup} from './backup';

/** Presets: named backups kept in this browser, per keyboard model (バックアップ page; switched from the keymap too). */
export interface Preset {name: string; at: string; backup: Backup}

const presetKey = (device: string) => `presets:${device}`;
export const readPresets = (device: string): Preset[] => { try { return JSON.parse(localStorage.getItem(presetKey(device)) ?? '[]'); } catch { return []; } };
export const writePresets = (device: string, list: Preset[]) => { try { localStorage.setItem(presetKey(device), JSON.stringify(list)); return true; } catch { return false; } };
