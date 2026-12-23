/*
 * The few React hooks the app's state hooks use (lib/use-*.ts), so the tests run them as the page does, without a
 * browser: what a hook keeps stays between renders, a change is taken in by a later render (changes made together in
 * one), and effects run after the render. test/screen.ts loads this in place of 'react'.
 */
type Slot = {value?: unknown; deps?: unknown[]; set?: unknown; effect?: () => void | (() => void); cleanup?: void | (() => void)};
type Root = {slots: Slot[]; at: number; queued: boolean; draw: () => void};
let root: Root | null = null;

const same = (a: unknown[] | undefined, b: unknown[] | undefined) => !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
const slot = (): [Slot, boolean, Root] => {
  if (!root) throw Error('a hook was called outside a render');
  const r = root, made = r.at >= r.slots.length;
  if (made) r.slots.push({});
  return [r.slots[r.at++], made, r];
};

export function useState<T>(first: T | (() => T)): [T, (next: T | ((was: T) => T)) => void] {
  const [s, made, r] = slot();
  if (made) {
    s.value = typeof first === 'function' ? (first as () => T)() : first;
    s.set = (next: T | ((was: T) => T)) => {
      const v = typeof next === 'function' ? (next as (was: T) => T)(s.value as T) : next;
      if (Object.is(v, s.value)) return;
      s.value = v;
      if (!r.queued) { r.queued = true; setTimeout(r.draw, 0); }
    };
  }
  return [s.value as T, s.set as (next: T | ((was: T) => T)) => void];
}
export function useRef<T>(first: T): {current: T} {
  const [s, made] = slot();
  if (made) s.value = {current: first};
  return s.value as {current: T};
}
export function useMemo<T>(make: () => T, deps: unknown[]): T {
  const [s] = slot();
  if (!same(s.deps, deps)) { s.value = make(); s.deps = deps; }
  return s.value as T;
}
export const useCallback = <T,>(f: T, deps: unknown[]): T => useMemo(() => f, deps);
export function useEffect(run: () => void | (() => void), deps?: unknown[]) {
  const [s] = slot();
  s.effect = deps && same(s.deps, deps) ? undefined : run;
  s.deps = deps;
}
export const useSyncExternalStore = <T,>(_subscribe: unknown, get: () => T): T => get();

/** Renders `screen` now and after every change; `current` is what the last render returned. */
export function render<T>(screen: () => T) {
  const out = {current: undefined as T};
  const r: Root = {slots: [], at: 0, queued: false, draw: () => {
    r.queued = false; r.at = 0;
    const before = root; root = r;
    try { out.current = screen(); } finally { root = before; }
    // Effects after the render, in order; one that changes a state asks for the next render.
    for (const s of r.slots) if (s.effect) { const run = s.effect; s.effect = undefined; s.cleanup?.(); s.cleanup = run(); }
  }};
  r.draw();
  return {
    get current() { return out.current; },
    /** Waits until every change so far is on the screen. */
    async settle() { do await new Promise(done => setTimeout(done, 0)); while (r.queued); },
  };
}
