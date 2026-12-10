import type {Key} from '@4mplelab/keebline';
import {t} from './i18n.ts';

/** 左手・上から 2 段目・左から 2 番目 — from the key's place in the layout. */
export function keyPlace(keys: Key[], position: number) {
  const key = keys[position];
  if (!key) return {half: '', row: 0, col: 0};
  const cx = (k: Key) => k.x + k.width / 2, cy = (k: Key) => k.y + k.height / 2;
  const xs = keys.map(cx), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  const left = cx(key) < mid;
  const rows = [...new Set(keys.map(k => Math.round(cy(k) / 50)))].sort((a, b) => a - b);
  const row = rows.indexOf(Math.round(cy(key) / 50)) + 1;
  const same = keys.filter(k => Math.round(cy(k) / 50) === Math.round(cy(key) / 50) && (cx(k) < mid) === left).sort((a, b) => cx(a) - cx(b));
  return {half: left ? t('左手') : t('右手'), row, col: same.indexOf(key) + 1};
}

/** The next key to edit: right along the row, then the next row (key order). */
export const nextPosition = (keys: Key[], position: number, hidden?: Set<number>) => {
  for (let p = position + 1; p < keys.length; p++) if (!hidden?.has(p)) return p;
  return position;
};
