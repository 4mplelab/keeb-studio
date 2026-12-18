import {useCallback, useMemo, useRef, useState} from 'react';
import type {SettingsClient, SettingsKind} from '@4mplelab/keebline-zmk';
import {discardRequest, saveRequest} from './runtime-behaviors';
import {history} from './history.ts';

export type RuntimeKind = 'combo' | 'macro' | 'tapdance' | 'holdTap' | 'statusLed' | StagedKind;
/**
 * Settings whose modules save every write at once (接続: per-connection layer / OS / layout, USB or BLE first;
 * 本体: power saving, LisM Pro's own settings): the app keeps the change and writes it only on 「キーボードに保存」, like everything else.
 */
export type StagedKind = 'connection' | 'power' | 'device';
const STAGED: RuntimeKind[] = ['connection', 'power', 'device'];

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
  // re-render after change(): the values live in a ref. `edits` counts the changes, for screens that show the keyboard's
  // current values (the keymap drawing's combos), which change on every edit, not only when a kind becomes unsaved.
  const [edits, setTick] = useState(0);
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
  // Staged writes (StagedKind): key → the value to show and the write that saves it.
  const staged = useRef(new Map<string, {kind: RuntimeKind; value: unknown; write: () => Promise<unknown>}>());
  /**
   * Keep a change until 「キーボードに保存」 (a StagedKind; or a deletion the module can only do at once, like a
   * macro's): `before` is the value on the keyboard, `after` the
   * one to show and write. Changing it back drops the write.
   */
  const stage = useCallback((kind: RuntimeKind, key: string, before: unknown, after: unknown, write: () => Promise<unknown>) => {
    const id = `${kind}:${key}`, was = values.current.get(id);
    values.current.set(id, {kind, saved: was?.saved ?? stable(before), now: stable(after)});
    if (values.current.get(id)!.saved === stable(after)) staged.current.delete(id); else staged.current.set(id, {kind, value: after, write});
    setTick(n => n + 1);
  }, []);
  /** Drop a staged change (the keyboard was changed another way, e.g. unpairing resets the profile). */
  const unstage = useCallback((kind: RuntimeKind, key: string) => {
    values.current.delete(`${kind}:${key}`); staged.current.delete(`${kind}:${key}`); setTick(n => n + 1);
  }, []);
  /** The staged (unsaved) value of `key`, to show over what was read from the keyboard; undefined when none. */
  const pending = useCallback((kind: RuntimeKind, key: string) => staged.current.get(`${kind}:${key}`)?.value, []);
  // Macros / tap dances made since the last save ("macro:3" → how to remove it from the keyboard): 破棄 removes them
  // (the macro module's discard keeps made ones, empty). One deleted before saving is deleted at once (dropped()).
  const created = useRef(new Map<string, () => Promise<unknown>>());
  /** A macro (slot) or tap dance (index) was made on the keyboard; `remove` deletes it there. */
  const create = useCallback((kind: RuntimeKind, id: number, remove: () => Promise<unknown>) => {
    invalidate(kind); created.current.set(`${kind}:${id}`, remove); setTick(n => n + 1);
  }, [invalidate]);
  /** Made since the last save: deleting it needs no 「キーボードに保存」. */
  const isNew = useCallback((kind: RuntimeKind, id: number) => created.current.has(`${kind}:${id}`), []);
  /** A new one was deleted from the keyboard: it and its changes ("macro:3:steps") are nothing to save any more. */
  const dropped = useCallback((kind: RuntimeKind, id: number) => {
    created.current.delete(`${kind}:${id}`);
    for (const key of [...values.current.keys()]) if (key.startsWith(`${kind}:${id}:`)) values.current.delete(key);
    invalidate(kind); setTick(n => n + 1);
  }, [invalidate]);
  const kinds = (['combo', 'macro', 'tapdance', 'holdTap', 'statusLed', 'connection', 'power', 'device'] as const).filter(kind =>
    forced.includes(kind) || [...created.current.keys()].some(e => e.startsWith(`${kind}:`))
    || [...values.current.values()].some(v => v.kind === kind && v.saved !== v.now)).join();
  const dirty = useMemo(() => (kinds ? kinds.split(',') as RuntimeKind[] : []), [kinds]);
  const clear = () => { setForced([]); values.current.clear(); created.current.clear(); drafts.current.clear(); staged.current.clear(); setTick(n => n + 1); };
  // Everything touched is saved or discarded (also kinds changed back), so the keyboard matches what was saved.
  const touched = () => [...new Set<RuntimeKind>([...forced, ...[...values.current.values()].map(v => v.kind), ...[...created.current.keys()].map(e => e.split(':')[0] as RuntimeKind)])];
  const save = useCallback(async () => {
    for (const kind of touched()) {
      if (STAGED.includes(kind)) continue;
      await clients[kind as keyof typeof clients]?.call(drafts.current.get(kind) ?? saveRequest[kind as keyof typeof saveRequest]);
    }
    // In the order they were made (a connection's OS before the layer that follows it).
    for (const [id, x] of [...staged.current]) { await x.write(); staged.current.delete(id); }
    invalidate(); clear(); history.clear(); setVersion(v => v + 1);
  }, [forced, clients]); // eslint-disable-line react-hooks/exhaustive-deps
  const discard = useCallback(async () => {
    for (const remove of created.current.values()) await remove();
    // Staged kinds sent nothing to the keyboard: dropping them is enough.
    for (const kind of touched()) if (!STAGED.includes(kind)) await clients[kind as keyof typeof clients]?.call(discardRequest[kind as keyof typeof discardRequest]);
    invalidate(); clear(); history.clear(); setVersion(v => v + 1);
  }, [forced, clients]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The pages read again (after 元に戻す・やり直す wrote a value back, maybe from another page). */
  const reload = useCallback(() => setVersion(v => v + 1), []);
  return {clients, dirty, edits, mark, create, isNew, dropped, change, save, discard, version, cached, invalidate, reload, draft, setDraft, stage, unstage, pending};
}

/** JSON with sorted keys, to compare values whatever order their fields were built in. */
function stable(v: unknown): string {
  return JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x)) ?? 'null';
}
export type Runtime = ReturnType<typeof useRuntime>;
