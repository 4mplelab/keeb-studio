import {useCallback, useMemo, useRef, useState} from 'react';
import type {SettingsClient, SettingsKind} from '@4mplelab/keebline-zmk';
import {discardRequest, saveRequest} from './runtime-behaviors';
import {history} from './history.ts';

export type RuntimeKind = 'combo' | 'macro' | 'tapdance' | 'holdTap' | 'statusLed';

/**
 * What was read from the keyboard, kept for the session so moving between pages does not read it again
 * (each read is a round trip, slow over Bluetooth). A kind's entries are dropped when it changes.
 */

/**
 * The runtime combo / macro / tap dance modules of the connected keyboard, and which of them have
 * changes not saved yet. The save bar saves and discards them together with the keymap.
 */
export function useRuntime(settings: ((kind: SettingsKind) => SettingsClient | null) | null, generation: number) {
  const clients = useMemo(() => ({
    combo: settings?.('combo') ?? null, macro: settings?.('macro') ?? null, tapdance: settings?.('tapdance') ?? null, holdTap: settings?.('holdTap') ?? null, statusLed: settings?.('statusLed') ?? null,
  }), [settings, generation]); // eslint-disable-line react-hooks/exhaustive-deps
  // Unsaved: a kind is unsaved while one of its values differs from what was saved (change()), or after a change
  // whose before is not known (mark(): created entries, restoring a backup). Changing a value back is nothing to save.
  const [forced, setForced] = useState<RuntimeKind[]>([]);
  const values = useRef(new Map<string, {kind: RuntimeKind; saved: string; now: string}>());
  const [, setTick] = useState(0); // re-render after change(): the values live in a ref
  const cache = useRef(new Map<string, Promise<unknown>>());
  const cacheOf = useRef(clients); if (cacheOf.current !== clients) { cacheOf.current = clients; cache.current.clear(); }
  /** `key` starts with the kind it belongs to ("combo:list"). A failed read is not kept. */
  const cached = useCallback(<T,>(key: string, read: () => Promise<T>): Promise<T> => {
    let p = cache.current.get(key) as Promise<T> | undefined;
    if (!p) { p = read(); cache.current.set(key, p); p.catch(() => cache.current.delete(key)); }
    return p;
  }, []);
  const invalidate = useCallback((kind?: RuntimeKind) => {
    for (const key of [...cache.current.keys()]) if (!kind || key.startsWith(`${kind}:`)) cache.current.delete(key);
  }, []);
  const [version, setVersion] = useState(0);
  // A kind edited only on the screen until saved (the LED): what the save bar sends instead of saveRequest.
  const drafts = useRef(new Map<RuntimeKind, Record<string, unknown>>());
  /** Keep (or drop, null) the request that saves a kind's on-screen changes. */
  const setDraft = useCallback((kind: RuntimeKind, request: Record<string, unknown> | null) => {
    if (request) drafts.current.set(kind, request); else drafts.current.delete(kind);
  }, []);
  const draft = useCallback((kind: RuntimeKind) => drafts.current.get(kind) ?? null, []);
  const mark = useCallback((kind: RuntimeKind) => { invalidate(kind); setForced(d => (d.includes(kind) ? d : [...d, kind])); }, [invalidate]);
  /** One value changed (`key` names it within the kind; null = not there). Its first `before` is the saved one. */
  const change = useCallback((kind: RuntimeKind, key: string, before: unknown, after: unknown) => {
    invalidate(kind);
    const id = `${kind}:${key}`, was = values.current.get(id);
    values.current.set(id, {kind, saved: was?.saved ?? stable(before), now: stable(after)});
    setTick(n => n + 1);
  }, [invalidate]);
  // A new array only when the kinds change: pages re-read when it changes (effects depend on it).
  const kinds = (['combo', 'macro', 'tapdance', 'holdTap', 'statusLed'] as const).filter(kind =>
    forced.includes(kind) || [...values.current.values()].some(v => v.kind === kind && v.saved !== v.now)).join();
  const dirty = useMemo(() => (kinds ? kinds.split(',') as RuntimeKind[] : []), [kinds]);
  const clear = () => { setForced([]); values.current.clear(); drafts.current.clear(); setTick(n => n + 1); };
  // Everything touched is saved or discarded (also kinds changed back), so the keyboard matches what was saved.
  const touched = () => [...new Set<RuntimeKind>([...forced, ...[...values.current.values()].map(v => v.kind)])];
  const save = useCallback(async () => {
    for (const kind of touched()) await clients[kind]?.call(drafts.current.get(kind) ?? saveRequest[kind]);
    invalidate(); clear(); history.clear();
  }, [forced, clients]); // eslint-disable-line react-hooks/exhaustive-deps
  const discard = useCallback(async () => {
    for (const kind of touched()) await clients[kind]?.call(discardRequest[kind]);
    invalidate(); clear(); history.clear(); setVersion(v => v + 1);
  }, [forced, clients]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The pages read again (after 元に戻す・やり直す wrote a value back, maybe from another page). */
  const reload = useCallback(() => setVersion(v => v + 1), []);
  return {clients, dirty, mark, change, save, discard, version, cached, invalidate, reload, draft, setDraft};
}

/** JSON with sorted keys, to compare values whatever order their fields were built in. */
function stable(v: unknown): string {
  return JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x)) ?? 'null';
}
export type Runtime = ReturnType<typeof useRuntime>;
