import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {SettingsClient, SettingsKind} from '@4mplelab/keebline-zmk';
import {discardRequest, saveRequest} from './runtime-behaviors.ts';
import {history} from './history.ts';
import {t} from './i18n.ts';
import type {CustomStore, CustomValue, StoreName, Tried} from './custom-store.ts';

export type RuntimeKind = 'combo' | 'macro' | 'tapdance' | 'holdTap' | 'statusLed' | StagedKind;
/**
 * Settings whose modules save every write at once (接続: per-connection layer / OS / layout, USB or BLE first;
 * 本体: power saving, LisM Pro's own settings): the app keeps the change and writes it only on 「キーボードに保存」, like everything else.
 */
export type StagedKind = 'connection' | 'power' | 'device';
const STAGED: RuntimeKind[] = ['connection', 'power', 'device'];
/** Kinds whose changes stay on the screen until the save: the staged ones, and the LED (its draft). */
const HELD: RuntimeKind[] = [...STAGED, 'statusLed'];

/**
 * What was read from the keyboard, kept for the session so moving between pages does not read it again
 * (each read is a round trip, slow over Bluetooth). A kind's entries are dropped when it changes.
 */

/**
 * The runtime combo / macro / tap dance modules of the connected keyboard, and which of them have
 * changes not saved yet. The save bar saves and discards them together with the keymap.
 */
export function useRuntime(settings: ((kind: SettingsKind) => SettingsClient | null) | null, generation: number, deviceId?: string) {
  // The requests of these clients under way (a page's, the AI's: sent, not answered yet). A page sends its request
  // first and notes the change when the answer comes: 保存 and 破棄 wait for that (settled()).
  const open = useRef(0), quiet = useRef<(() => void)[]>([]);
  const clients = useMemo(() => {
    const counted = (kind: SettingsKind): SettingsClient | null => {
      const c = settings?.(kind) ?? null;
      return c && {...c, call: request => { open.current++; return c.call(request).finally(() => { if (!--open.current) for (const done of quiet.current.splice(0)) done(); }); }};
    };
    return {combo: counted('combo'), macro: counted('macro'), tapdance: counted('tapdance'), holdTap: counted('holdTap'), statusLed: counted('statusLed')};
  }, [settings, generation]); // eslint-disable-line react-hooks/exhaustive-deps
  /**
   * Done once no request of these clients is under way and what follows the answers is done too (the next request of
   * the same change, or its note): a timer comes after all of that. Resolves to whether there was something to wait for.
   */
  const settled = useCallback(async () => {
    for (let waited = false; ;) {
      if (open.current) { waited = true; await new Promise<void>(done => quiet.current.push(done)); }
      await new Promise(done => setTimeout(done, 0));
      if (!open.current) return waited;
    }
  }, []);
  // Unsaved: a kind is unsaved while one of its values differs from what was saved (change()), or after a change
  // whose before is not known (mark(): created entries, restoring a backup). Changing a value back is nothing to save.
  // (`forcedNow`: the same list for what runs between two renders.)
  const [forced, setForced] = useState<RuntimeKind[]>([]);
  const forcedNow = useRef<RuntimeKind[]>([]);
  const force = (kinds: RuntimeKind[]) => { forcedNow.current = kinds; setForced(kinds); };
  // 保存 and 破棄 count everything as saved (or taken back) when they end. What a page notes while one runs is noted
  // after it (`later`): noted at once it went with the rest — its change on the keyboard and listed nowhere, or, for
  // one kept here, dropped without a word. `written`: what the run wrote of the changes kept here, by their keys.
  const later = useRef<(() => void)[] | null>(null), written = useRef(new Map<string, unknown>());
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
    if (later.current) { later.current.push(() => setDraft(kind, request)); return; }
    if (request) drafts.current.set(kind, request); else drafts.current.delete(kind);
  }, []);
  const draft = useCallback((kind: RuntimeKind) => drafts.current.get(kind) ?? null, []);
  const mark = useCallback((kind: RuntimeKind) => {
    if (later.current) { later.current.push(() => mark(kind)); return; }
    invalidate(kind); if (!forcedNow.current.includes(kind)) force([...forcedNow.current, kind]);
  }, [invalidate]); // eslint-disable-line react-hooks/exhaustive-deps
  /** One value changed (`key` names it within the kind; null = not there). Its first `before` is the saved one. */
  const change = useCallback((kind: RuntimeKind, key: string, before: unknown, after: unknown) => {
    // (While 保存 or 破棄 runs: a change tried on the keyboard got there before the run's request for its kind, or
    // after it — it stays listed either way, whatever it is changed to next.)
    if (later.current) { later.current.push(() => { change(kind, key, before, after); if (!HELD.includes(kind)) mark(kind); }); return; }
    invalidate(kind);
    const id = `${kind}:${key}`, was = values.current.get(id);
    values.current.set(id, {kind, saved: was?.saved ?? stable(before), now: stable(after)});
    setTick(n => n + 1);
  }, [invalidate]); // eslint-disable-line react-hooks/exhaustive-deps
  // A new array only when the kinds change: pages re-read when it changes (effects depend on it).
  // Staged writes (StagedKind): key → the value to show and the write that saves it.
  const staged = useRef(new Map<string, {kind: RuntimeKind; value: unknown; write: (() => Promise<unknown>) | Tried}>());
  /** The stores of the values tried on the keyboard, of the connection now (App sets them). */
  const stores = useRef<Partial<Record<StoreName, CustomStore | null>>>({});
  const writeTried = async (x: Tried, value: unknown, persist: boolean) => {
    const store = stores.current[x.store];
    if (!store) throw new Error(t('キーボードにつながっていません'));
    await store.write(x.key, x.source, value as CustomValue, persist);
  };
  /**
   * Keep a change until 「キーボードに保存」 (a StagedKind; or a deletion the module can only do at once, like a
   * macro's): `before` is the value on the keyboard, `after` the
   * one to show and write. Changing it back drops the write.
   * `write`: how to save it — or, for a value that is also tried on the keyboard at once (in memory), which one it is:
   * 破棄 puts the saved one back, and both still work on the next connection to the same keyboard.
   */
  const stage = useCallback((kind: RuntimeKind, key: string, before: unknown, after: unknown, write: (() => Promise<unknown>) | Tried) => {
    // (While a save runs: the keyboard may have got another value of it meanwhile — the one the save wrote.)
    if (later.current) { later.current.push(() => { const id = `${kind}:${key}`; stage(kind, key, written.current.has(id) ? written.current.get(id) : before, after, write); }); return; }
    const id = `${kind}:${key}`, was = values.current.get(id);
    values.current.set(id, {kind, saved: was?.saved ?? stable(before), now: stable(after)});
    if (values.current.get(id)!.saved === stable(after)) staged.current.delete(id); else staged.current.set(id, {kind, value: after, write});
    setTick(n => n + 1);
  }, []);
  /** Drop a staged change (the keyboard was changed another way, e.g. unpairing resets the profile). */
  const unstage = useCallback((kind: RuntimeKind, key: string) => {
    if (later.current) { later.current.push(() => unstage(kind, key)); return; }
    values.current.delete(`${kind}:${key}`); staged.current.delete(`${kind}:${key}`); setTick(n => n + 1);
  }, []);
  /** The staged (unsaved) value of `key`, to show over what was read from the keyboard; undefined when none. */
  const pending = useCallback((kind: RuntimeKind, key: string) => staged.current.get(`${kind}:${key}`)?.value, []);
  // Macros / tap dances made since the last save ("macro:3" → how to remove it from the keyboard): 破棄 removes them
  // (the macro module's discard keeps made ones, empty). One deleted before saving is deleted at once (dropped()).
  const created = useRef(new Map<string, () => Promise<unknown>>());
  /** A macro (slot) or tap dance (index) was made on the keyboard; `remove` deletes it there. */
  const create = useCallback((kind: RuntimeKind, id: number, remove: () => Promise<unknown>) => {
    if (later.current) { later.current.push(() => create(kind, id, remove)); return; }
    invalidate(kind); created.current.set(`${kind}:${id}`, remove); setTick(n => n + 1);
  }, [invalidate]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Made since the last save: deleting it needs no 「キーボードに保存」. */
  const isNew = useCallback((kind: RuntimeKind, id: number) => created.current.has(`${kind}:${id}`), []);
  /** A new one was deleted from the keyboard: it and its changes ("macro:3:steps") are nothing to save any more. */
  const dropped = useCallback((kind: RuntimeKind, id: number) => {
    if (later.current) { later.current.push(() => dropped(kind, id)); return; }
    created.current.delete(`${kind}:${id}`);
    for (const key of [...values.current.keys()]) if (key.startsWith(`${kind}:${id}:`)) values.current.delete(key);
    invalidate(kind); setTick(n => n + 1);
  }, [invalidate]); // eslint-disable-line react-hooks/exhaustive-deps
  const kinds = (['combo', 'macro', 'tapdance', 'holdTap', 'statusLed', 'connection', 'power', 'device'] as const).filter(kind =>
    forced.includes(kind) || [...created.current.keys()].some(e => e.startsWith(`${kind}:`))
    || [...values.current.values()].some(v => v.kind === kind && v.saved !== v.now)).join();
  const dirty = useMemo(() => (kinds ? kinds.split(',') as RuntimeKind[] : []), [kinds]);
  const clear = () => { force([]); values.current.clear(); created.current.clear(); drafts.current.clear(); staged.current.clear(); setTick(n => n + 1); };
  // Another connection (or none): what was only kept here goes with the one before — its writes go to that connection
  // (they would fail, or write its values to this keyboard), and so do the ways to remove what was made. What was
  // tried on the keyboard stays listed: a keyboard that kept its power still has it, for 保存 or 破棄 to deal with.
  // (Reading the keymap again, after unlocking or 破棄, is the same connection and keeps everything.)
  // Another keyboard has nothing of it: `deviceId` (the keyboard's serial) tells — one that gives none cannot be
  // told from the one before, and keeps the list.
  const triedOn = useRef<string | undefined>(undefined);
  useEffect(() => {
    const made = [...created.current.keys()].map(e => e.split(':')[0] as RuntimeKind);
    // (A value tried in memory whose key is known stays too. It is written by the save, not only kept where it is, so
    // only a keyboard known to be the same one gets it.)
    const same = !settings || (!!deviceId && deviceId === triedOn.current);
    for (const [id, x] of [...staged.current]) if (!same || typeof x.write === 'function') { staged.current.delete(id); values.current.delete(id); }
    created.current.clear(); drafts.current.clear();
    const other = !!settings && deviceId !== triedOn.current;
    if (settings) triedOn.current = deviceId;
    if (other) { force([]); values.current.clear(); } else if (made.length) force([...new Set([...forcedNow.current, ...made])]);
    setTick(n => n + 1);
  }, [settings]); // eslint-disable-line react-hooks/exhaustive-deps
  // Everything touched is saved or discarded (also kinds changed back), so the keyboard matches what was saved.
  const touched = () => [...new Set<RuntimeKind>([...forcedNow.current, ...[...values.current.values()].map(v => v.kind), ...[...created.current.keys()].map(e => e.split(':')[0] as RuntimeKind)])];
  /**
   * A save or 破棄: it starts once the changes under way are on the keyboard and noted, and what is noted while it
   * runs is noted after it. (When a request fails partway, what is done is done: the list is drawn again with what is left.)
   */
  const run = async (work: () => Promise<void>) => {
    await settled();
    const noted: (() => void)[] = [];
    later.current = noted; written.current = new Map();
    let done = false;
    try { await work(); done = true; } finally {
      later.current = null;
      if (done) { invalidate(); clear(); }
      for (const note of noted) note();
      setTick(n => n + 1);
    }
    history.clear(); setVersion(v => v + 1);
  };
  const save = useCallback(() => run(async () => {
    for (const kind of touched()) {
      if (STAGED.includes(kind)) continue;
      await clients[kind as keyof typeof clients]?.call(drafts.current.get(kind) ?? saveRequest[kind as keyof typeof saveRequest]);
    }
    // In the order they were made (a connection's OS before the layer that follows it). One that is written is what
    // the keyboard has from then on: if a later one fails, it is not listed any more, nor compared with the old value.
    for (const [id, x] of [...staged.current]) { await (typeof x.write === 'function' ? x.write() : writeTried(x.write, x.value, true)); staged.current.delete(id); written.current.set(id, x.value); const v = values.current.get(id); if (v) v.saved = v.now; }
  }), [clients]); // eslint-disable-line react-hooks/exhaustive-deps
  const discard = useCallback(() => run(async () => {
    // One by one: if a later request fails, 破棄 pressed again does not remove these a second time.
    for (const [id, remove] of [...created.current]) { await remove(); created.current.delete(id); }
    // Staged kinds sent nothing to the keyboard: dropping them is enough — but one that was also tried there is put back.
    for (const kind of touched()) if (!STAGED.includes(kind)) await clients[kind as keyof typeof clients]?.call(discardRequest[kind as keyof typeof discardRequest]);
    for (const [id, x] of [...staged.current]) {
      const v = values.current.get(id)!;
      if (typeof x.write !== 'function') await writeTried(x.write, JSON.parse(v.saved), false);
      staged.current.delete(id); v.now = v.saved;
    }
  }), [clients]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The pages read again (after 元に戻す・やり直す wrote a value back, maybe from another page). */
  const reload = useCallback(() => setVersion(v => v + 1), []);
  return {clients, dirty, edits, mark, create, isNew, dropped, change, save, discard, settled, version, cached, invalidate, reload, draft, setDraft, stage, unstage, pending, stores};
}

/** JSON with sorted keys, to compare values whatever order their fields were built in. */
function stable(v: unknown): string {
  return JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x)) ?? 'null';
}
export type Runtime = ReturnType<typeof useRuntime>;
