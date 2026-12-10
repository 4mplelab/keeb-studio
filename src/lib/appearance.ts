import {useCallback, useEffect, useState} from 'react';
import {t} from './i18n.ts';
import type {Os} from './os.ts';

/** 外見: how this browser shows the app and the keyboard (nothing is written to the keyboard). */
/**
 * os 'auto': the OS of the connection the keyboard is on (detected by the keyboard), else this computer's.
 * motion 'os': less motion when the OS asks for it (Mac: 視差効果を減らす); 'reduce' / 'full' decide here instead.
 */
export interface Appearance {theme: 'light' | 'dark' | 'os'; layout: 'us' | 'jis'; size: KeyboardSize; os: Os | 'auto'; motion: Motion; hold: HoldColor}
/** The colour of the hold label on keys (the layer of &lt, the modifier of &mt). */
export type HoldColor = 'blue' | 'red' | 'green' | 'orange';
export const holdColors: [HoldColor, string][] = [['blue', t('青')], ['red', t('赤')], ['green', t('緑')], ['orange', t('オレンジ')]];
/** Sets --hold-text (read by the key drawing and the keymap legend) and redraws the keyboards. */
export function applyHold(hold: HoldColor) {
  document.documentElement.style.setProperty('--hold-text', `var(--hold-${holdColors.some(([c]) => c === hold) ? hold : 'blue'})`);
  window.dispatchEvent(new Event('theme-change'));
}
export type Motion = 'os' | 'reduce' | 'full';
export type KeyboardSize = 's' | 'm' | 'l';

/**
 * How large the keyboard drawing may grow (keymap, combos, macros, the colour sample): the widest it gets,
 * and the tallest as a share of the window. Read by the drawing through CSS variables set on the page.
 */
// pinned: the tallest on the editing pages on wide screens (EDIT_KEYBOARD_AREA), leaving room for the editor below.
const sizes: Record<KeyboardSize, {width: string; height: string; pinned: string}> = {
  // 中 (the default) is near the former 大; 大 goes further. 2026-12-08.
  s: {width: '860px', height: 'min(40vh, 360px)', pinned: 'min(32vh, 360px)'},
  m: {width: '1120px', height: 'min(54vh, 500px)', pinned: 'min(42vh, 500px)'},
  l: {width: '1440px', height: 'min(68vh, 660px)', pinned: 'min(54vh, 660px)'},
};
export function applySize(size: KeyboardSize) {
  const v = sizes[size] ?? sizes.m, root = document.documentElement.style;
  root.setProperty('--keyboard-width', v.width);
  root.setProperty('--keyboard-height', v.height);
  root.setProperty('--keyboard-height-pinned', v.pinned);
}
export interface KeyboardColors {case?: string; caps?: string}

const KEY = 'appearance', colorsKey = (device: string) => `colors:${device}`;
const read = <T,>(key: string, fallback: T): T => { try { const v = localStorage.getItem(key); return v ? {...fallback, ...JSON.parse(v)} : fallback; } catch { return fallback; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* per-viewer convenience only */ } };

/** Default palettes when the keyboard definition has none (screen design). */
export const defaultColors = {
  case: [[t('ホワイト'), '#F4F4F2'], [t('ブラック'), '#2B2B2B'], [t('グレー'), '#9CA3AE'], [t('ミント'), '#CFE8DC'], [t('クリア'), '#E8EEF2']] as [string, string][],
  caps: [[t('ホワイト'), '#FFFFFF'], [t('ブラック'), '#3A3A3A'], [t('グレー'), '#C9CCD1'], [t('レッド'), '#9A0000'], [t('ベージュ'), '#E9E1D2']] as [string, string][],
};

export function applyTheme(theme: Appearance['theme']) {
  if (theme === 'os') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme;
  window.dispatchEvent(new Event('theme-change'));
}

/** The motion setting on <html data-motion> (tokens.css reads it); 'os' leaves it to prefers-reduced-motion. */
export function applyMotion(motion: Motion) {
  if (motion === 'os') delete document.documentElement.dataset.motion; else document.documentElement.dataset.motion = motion;
}
/** Whether to keep still now: the setting here, else the OS's. */
export function lessMotion(): boolean {
  const m = document.documentElement.dataset.motion;
  return m === 'reduce' || (m !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export function useAppearance(device: string) {
  const [look, setLook] = useState<Appearance>(() => read(KEY, {theme: 'os', layout: 'us', size: 'm', os: 'auto', motion: 'os', hold: 'blue'} as Appearance));
  const [colors, setColors] = useState<KeyboardColors>({});
  useEffect(() => applyTheme(look.theme), [look.theme]);
  useEffect(() => applySize(look.size), [look.size]);
  useEffect(() => applyMotion(look.motion), [look.motion]);
  useEffect(() => applyHold(look.hold), [look.hold]);
  useEffect(() => setColors(device ? read(colorsKey(device), {}) : {}), [device]);
  const update = useCallback((next: Partial<Appearance>) => setLook(l => { const v = {...l, ...next}; write(KEY, v); return v; }), []);
  const paint = useCallback((next: KeyboardColors) => setColors(c => { const v = {...c, ...next}; if (device) write(colorsKey(device), v); return v; }), [device]);
  return {look, update, colors, paint};
}

/** Black or white text on a colour, whichever reads better. */
export function textOn(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#222222' : '#FAFAFA';
}
