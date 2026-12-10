import en from '../i18n/en.json' with {type: 'json'};

/*
 * Japanese is the source language: the Japanese text itself is the key, and src/i18n/en.json gives the
 * English. Text with values uses a tagged template — t`レイヤー ${n}` looks up "レイヤー {0}".
 * The language is chosen once at start; switching reloads the page so every label follows.
 */
export type Lang = 'ja' | 'en';
const KEY = 'lang';

function initial(): Lang {
  try {
    const v = globalThis.localStorage?.getItem(KEY);
    if (v === 'ja' || v === 'en') return v;
    return globalThis.navigator?.language?.startsWith('ja') === false ? 'en' : 'ja';
  } catch { return 'ja'; }
}
export const lang: Lang = initial();
const dict: Record<string, string> = lang === 'en' ? en as Record<string, string> : {};

export function setLang(next: Lang) {
  try { localStorage.setItem(KEY, next); } catch { /* per-viewer convenience */ }
  location.reload();
}

const fill = (s: string, args: unknown[]) => s.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)] ?? ''));

export function t(text: string, ...args: unknown[]): string;
export function t(parts: TemplateStringsArray, ...args: unknown[]): string;
export function t(text: string | TemplateStringsArray, ...args: unknown[]): string {
  const key = typeof text === 'string' ? text : text.reduce((s, part, i) => s + (i ? `{${i - 1}}` : '') + part, '');
  return fill(dict[key] ?? key, args);
}
