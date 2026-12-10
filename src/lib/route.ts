import {definitions, type KeyboardDefinition} from './definitions';

/*
 * URLs: <base>/<keyboard>/<page>, and <base>/<keyboard>/demo/<page> for the demo keyboard.
 * <keyboard> is the definition's `path` (its id when not set); a keyboard without a definition uses "keyboard".
 * The start screen is <base>/. Hosting must serve index.html for every path (Cloudflare Pages does
 * when there is no 404.html; see docs/customize.md for others).
 */
export const PAGES = ['keymap', 'combo', 'timing', 'module', 'trackpad', 'connection', 'device', 'led', 'appearance', 'backup'] as const;
export type Page = typeof PAGES[number];
export interface Route {keyboard: string | null; demo: boolean; page: Page}

const base = import.meta.env.BASE_URL.replace(/\/$/, '');
export const keyboardPath = (d: KeyboardDefinition | undefined) => d?.path ?? d?.id ?? 'keyboard';
export const definitionAt = (path: string | null) => definitions.find(d => keyboardPath(d) === path);

export function readRoute(): Route {
  const parts = location.pathname.slice(base.length).split('/').filter(Boolean);
  const keyboard = parts[0] ?? null, demo = parts[1] === 'demo';
  const page = parts[demo ? 2 : 1] as Page;
  return {keyboard, demo, page: PAGES.includes(page) ? page : 'keymap'};
}

export function routeUrl(r: Route | null) {
  return r?.keyboard ? `${base}/${r.keyboard}${r.demo ? '/demo' : ''}/${r.page}` : `${base}/`;
}

/** Changes the address bar; `replace` when it is the same place said differently (no new history entry). */
export function go(r: Route | null, replace = false) {
  const url = routeUrl(r) + location.search;
  if (location.pathname + location.search === url) return;
  if (replace) history.replaceState(null, '', url); else history.pushState(null, '', url);
}
