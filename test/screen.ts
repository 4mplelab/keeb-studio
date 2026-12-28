import './screen-load.ts';
import {readFileSync} from 'node:fs';
import type {ToolContext} from '../src/lib/ai-tools.ts';
import type {KeyboardDefinition} from '../src/lib/definitions.ts';
import type {CustomItem, CustomStore} from '../src/lib/custom-store.ts';

/*
 * The app's screen without a browser: the same hooks that keep the state (the keymap's editor, what waits for
 * 「キーボードに保存」, the modules) on the sample keyboard, wired as App.tsx wires them, with the AI's tools on top.
 * What a single call cannot show is checked here: what the next call sees, what 保存 writes, what 破棄 leaves.
 */
const {useCallback, useEffect, useMemo, useState, render} = await import('./react.ts');
const {createZmkSource} = await import('@4mplelab/keebline-zmk');
const {mockSession} = await import('../src/lib/mock-session.ts');
const {useEditor} = await import('../src/lib/use-editor.ts');
const {useModules} = await import('../src/lib/use-modules.ts');
const {useModuleChanges} = await import('../src/lib/use-module-changes.ts');
const {useModuleSettings} = await import('../src/lib/use-module-settings.ts');
const {useRuntime} = await import('../src/lib/use-runtime.ts');
const {applyBy, discardAll, heldBy, otherChanges, saveAll} = await import('../src/lib/unsaved.ts');
const {inTurn, runTool} = await import('../src/lib/ai-tools.ts');

const file = (name: string) => JSON.parse(readFileSync(new URL(`../src/keyboards/lism/${name}`, import.meta.url), 'utf8'));
export const definition: KeyboardDefinition = {...file('keyboard.json'), demo: file('demo.json')};

/** `keep`: the request asks the keyboard to keep the value over power-off (persist; the trackball's, unless in memory). */
type Sent = {to: string; request: string; keep: boolean};
/** A keyboard: its keymap and settings stay while it has power, whoever is connected. */
export function keyboard() {
  const session = mockSession(definition, false), sent: Sent[] = [], core: string[] = [];
  let lock: ((unlocked: boolean) => void) | null = null, fail: ((s: Sent) => boolean) | null = null, arrives = false;
  // (KS_SLOW: every test with answers that take that many ms — `npm run test:slow`. The sample keyboard answers at
  // once, a real one over Bluetooth in seconds: what only works with an answer at once shows then.)
  let failCore: ((request: string) => boolean) | null = null, coreArrives = false, closed = false, slow = Number(process.env.KS_SLOW) || 0;
  let each: (() => void) | null = null;
  const custom = session.custom.bind(session), rpc = session.rpc.bind(session);
  // The sockets' modules as the firmware has them (zmk-feature-zeroshift: a save leaves what runs as it is, until that
  // half restarts): with `startOnRestart`, each half's answers tell what ran at its last restart. The sample keyboard
  // alone starts a saved module at once.
  const ZEROSHIFT = 'zeroshift__v1', bytesOf = {encode: (b: number[]) => Uint8Array.from(b), decode: (b: Uint8Array) => new Uint8Array(b)};
  const savedIn = async (side: number) => { const b = await custom(ZEROSHIFT, bytesOf as never, [1, side] as never) as unknown as Uint8Array; return [...b.slice(4, 4 + (b.length - 4) / 2)]; };
  let running: number[][] | null = null;
  // The half that is off: the central waits for it and answers with ETIMEDOUT in its place (relay.c).
  let away: 'left' | 'right' | null = null;
  // The macros made since the last save, by name: the module's own discard leaves them in place, empty — a power cut
  // removes them (dropTried).
  const MACROS = 'cormoran__runtime_macro', madeMacros = new Set<string>();
  // One request at a time, in the order sent, as the connection itself does (keebline's callRpc; the firmware answers
  // in order): one made while another is under way reaches the keyboard after it.
  let line: Promise<unknown> = Promise.resolve();
  const inLine = <T,>(work: () => Promise<T>): Promise<T> => { const answer = line.then(work, work); line = answer.catch(() => {}); return answer; };
  // Every request to a settings module is noted (to say what was sent, and when), and one can be made to fail.
  session.custom = (async (id: string, codec: unknown, request: Record<string, unknown> | number[]) => {
    // (The sockets' module takes bytes: its first says what is asked.)
    const name = Array.isArray(request) ? ['describe', 'read', 'write'][request[0]] ?? String(request[0]) : Object.keys(request)[0] ?? '';
    const body = Array.isArray(request) ? null : Object.values(request)[0] as {persist?: boolean; writeMode?: number} | null;
    const s = {to: id, request: name, keep: body?.persist === true || (id === 'cormoran_rip' && name.startsWith('set') && body?.writeMode !== 1)};
    if (closed) throw Error('接続が切れました');
    sent.push(s);
    const answered = inLine(async () => {
      if (closed) throw Error('接続が切れました');
      if (slow) await new Promise(done => setTimeout(done, slow));
      const failed = !!fail?.(s);
      if (failed && !arrives) throw Error('通信がタイムアウトしました');
      if (id === ZEROSHIFT && away && Array.isArray(request) && request[0] !== 0 && request[1] === (away === 'right' ? 1 : 0)) { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, -116, true); return b; }
      const answer = await custom(id, codec as never, request as never) as {type?: string};
      if (id === ZEROSHIFT && running && Array.isArray(request) && request[0] !== 0) { const b = answer as unknown as Uint8Array; b.set(running[request[1] ?? 0], 4 + (b.length - 4) / 2); }
      if (id === MACROS && answer?.type !== 'error') {
        const r = body as {name?: string; oldName?: string; newName?: string};
        if (name === 'createMacro') madeMacros.add(r.name!);
        if (name === 'renameMacro' && madeMacros.delete(r.oldName!)) madeMacros.add(r.newName!);
        if (name === 'saveMacros') madeMacros.clear();
      }
      if (failed) throw Error('通信がタイムアウトしました');
      return answer;
    });
    // (Told once the request is in the line: what `each` sends comes after it.)
    each?.();
    return answered;
  }) as never;
  // The keymap's own requests, by name ("keymap/saveChanges").
  session.rpc = (async (r: Record<string, Record<string, unknown>>) => {
    const part = Object.keys(r)[0] ?? '', name = `${part}/${Object.keys(r[part] ?? {})[0] ?? ''}`;
    if (closed) throw Error('接続が切れました');
    core.push(name);
    const answered = inLine(async () => {
      if (closed) throw Error('接続が切れました');
      if (slow) await new Promise(done => setTimeout(done, slow));
      if (failCore?.(name)) {
        // No answer: the app gives up after a while and closes the connection — nothing more goes through on it.
        closed = true;
        if (coreArrives) await rpc(r as never);
        throw Error('通信がタイムアウトしました');
      }
      return rpc(r as never);
    });
    each?.();
    return answered;
  }) as never;
  session.onLock = ((f: (unlocked: boolean) => void) => { lock = f; return () => { lock = null; }; }) as never;
  // The firmware's custom settings (lib/custom-store), each write noted like the requests above. A value written in
  // memory is tried, and kept over power-off only once it is written to stay.
  const stores: (() => void)[] = [];
  const items = (to: string, list: CustomItem[]): CustomStore => {
    const kept = new Map(list.map(i => [`${i.key}:${i.source}`, i.value]));
    stores.push(() => { for (const i of list) i.value = kept.get(`${i.key}:${i.source}`)!; });
    return {
      list: async () => list.map(i => ({...i})),
      async write(key, source, value, persist = true) {
        const s = {to, request: `write ${key}${persist ? '' : ' (in memory)'}`, keep: persist};
        sent.push(s);
        const failed = !!fail?.(s);
        if (failed && !arrives) throw Error('通信がタイムアウトしました');
        const i = list.find(x => x.key === key && x.source === source);
        if (i) { i.value = value; if (persist) kept.set(`${key}:${source}`, value); }
        if (failed) throw Error('通信がタイムアウトしました');
      },
    };
  };
  return {
    session, sent, core,
    /**
     * Every module drops what was only tried on it (past `sent` and `failing`): what is left is what the keyboard
     * keeps over power-off. The keymap restarts: its own discard would keep a layer name that was tried and never
     * saved. And the macros made since the last save go: the module's discard would keep them, empty.
     */
    async dropTried() {
      session.restart();
      const drops: [string, Record<string, unknown>][] = [['cormoran__runtime_combo', {discard: {}}], [MACROS, {discardMacros: {}}], ['cormoran__runtime_tapdance', {discard: {}}],
        ['keeb__hold_tap', {discard: {}}], ['keeb__status_led', {discard: {}}], ['cormoran_rip', {discardAllSettings: {}}]];
      for (const [id, request] of drops) await custom(id, null as never, request as never);
      for (const name of madeMacros) await custom(MACROS, null as never, {deleteMacro: {name}} as never);
      madeMacros.clear();
      for (const drop of stores) drop();
    },
    /** Requests sent since `from` (sent.length before) whose name starts with one of `kinds` ("set", "write"…). */
    since: (from: number, ...kinds: string[]) => sent.slice(from).filter(s => kinds.some(k => s.request.startsWith(k))).map(s => s.request),
    /** The request `when` picks gets no answer: it never arrives — or, with `arrived`, it does and only its answer is lost. */
    failing: (when: ((s: Sent) => boolean) | null, arrived = false) => { fail = when; arrives = arrived; },
    /** The same for a request of the keymap itself ("keymap/saveChanges"), which closes the connection as the app does: until the next one, nothing is answered. */
    failingCore: (when: ((request: string) => boolean) | null, arrived = false) => { failCore = when; coreArrives = arrived; },
    /** Each request (a settings module's, or the keymap's own) is answered `ms` later: over Bluetooth, reading a keymap takes seconds. */
    slow: (ms: number) => { slow = ms; },
    /** `f` is told of every request as it is sent (a settings module's, or the keymap's own): to do something at that very moment. */
    each: (f: (() => void) | null) => { each = f; },
    /** A new connection is opened. */
    opened: () => { closed = false; },
    /** The connection was closed for a request with no answer. */
    closed: () => closed,
    lock: () => lock?.(false), unlock: () => lock?.(true),
    /** From here on a module saved starts when its half restarts (`restartHalf`), as on a real keyboard. */
    async startOnRestart() { running = [await savedIn(0), await savedIn(1)]; },
    /** That half is switched off (null: on again). */
    away: (half: 'left' | 'right' | null) => { away = half; },
    async restartHalf(half: 'left' | 'right') { const side = half === 'right' ? 1 : 0; if (running) running[side] = await savedIn(side); },
    radio: items('radio', [{key: 'tx_power_dbm', source: 0, value: 8}, {key: 'name', source: 0, value: ''}]),
    pro: items('pro', [{key: 'hall_delay_ms', source: 0, value: 1000}, {key: 'hall_fade_ms', source: 0, value: 500}]),
    straighten: items('straighten', [{key: 'central', source: 0, value: 0}, {key: 'periph', source: 0, value: 0}]),
    paw: items('paw', [{key: 'y_percent', source: 0, value: 100}, {key: 'y_percent', source: 1, value: 100}]),
  };
}
export type Keyboard = ReturnType<typeof keyboard>;

/** Opens the app on `first` and waits until its keymap is read. */
export async function screen(first: Keyboard = keyboard()) {
  let kb = first, connections = 0;
  const source = createZmkSource({open: async () => { kb.opened(); connections++; return kb.session; }, input: false});
  /** A store as the app gets it: over this screen's connection now, and of no use once that is gone. */
  const over = (store: CustomStore): CustomStore => {
    const at = kb, mine = connections, here = () => { if (at.closed() || mine !== connections) throw Error('接続が切れました'); };
    return {list: async () => { here(); return store.list(); }, write: async (...x) => { here(); await store.write(...x); }};
  };
  const view = render(() => {
    // --- as App.tsx ---
    const [snapshot, setSnapshot] = useState<ToolContext['snapshot']>(null);
    const [status, setStatus] = useState<{state: string} | null>(null);
    const [generation, setGeneration] = useState(0);
    const [notes, setNotes] = useState(0);
    useEffect(() => source.subscribe((event: {type: string; state?: string; snapshot?: ToolContext['snapshot']; partial?: boolean}) => {
      if (event.type === 'snapshot') { setSnapshot(event.snapshot!); if (!event.partial) setGeneration(g => g + 1); }
      if (event.type === 'status') { setStatus(event as {state: string}); if (event.state === 'disconnected') setSnapshot(null); }
    }), []);
    const connected = !!snapshot && !snapshot.demo;
    const openEditor = useMemo(() => (connected && status?.state === 'ready' ? () => source.editor() : null), [connected, status?.state]);
    const edit = useEditor(openEditor, generation, snapshot, setSnapshot as never, async () => { await source.reload(); });
    const openZeroShift = useMemo(() => (connected && status?.state === 'ready' ? () => source.zeroshift() : null), [connected, status?.state]);
    const mods = useModules(openZeroShift, generation, definition);
    const live = connected && (status?.state === 'ready' || status?.state === 'locked');
    const moduleChanges = useModuleChanges({definition, sockets: mods.sockets, zeroshift: openZeroShift, live, layers: edit.layers, behaviors: edit.behaviors,
      keymapUnsaved: edit.unsaved, applyMany: edit.applyMany, saveKeymap: edit.save, onWritten: mods.written, onSaved: mods.refresh});
    const encoderClient = useMemo(() => (live ? source.settings('encoder') : null), [live]);
    const settingsOf = useMemo(() => {
      if (!live) return null;
      const made = new Map<string, ReturnType<typeof source.settings> | null>();
      return (kind: Parameters<typeof source.settings>[0]) => {
        if (!made.has(kind)) { try { made.set(kind, source.settings(kind)); } catch { return null; } }
        return made.get(kind) ?? null;
      };
    }, [live]);
    const runtime = useRuntime(settingsOf, generation, snapshot?.deviceId);
    const clientOf = useCallback((kind: Parameters<typeof source.settings>[0]) => settingsOf?.(kind) ?? null, [settingsOf]);
    const pointerClient = useMemo(() => (live ? source.settings('pointer') : null), [live]);
    const moduleSettings = useModuleSettings(pointerClient, encoderClient, snapshot?.deviceId);
    const paw = useMemo(() => (live ? over(kb.paw) : null), [live]), straighten = useMemo(() => (live ? over(kb.straighten) : null), [live]);
    runtime.stores.current = {paw, straighten};
    const state = {edit, runtime, moduleSettings, moduleChanges};
    const sources = live && status?.state === 'ready' && edit.ready ? {deviceName: snapshot!.deviceName, definitionId: definition.id, layers: edit.layers, behaviors: edit.behaviors,
      combo: runtime.clients.combo, macro: runtime.clients.macro, tapdance: runtime.clients.tapdance, pointer: pointerClient, encoder: encoderClient,
      sensors: [...new Set(definition.slots.flatMap(x => (x.sensor === undefined ? [] : [x.sensor])))],
      holdTap: runtime.clients.holdTap, statusLed: runtime.clients.statusLed, ble: clientOf('ble'), defaultLayer: clientOf('defaultLayer'), osDetection: clientOf('osDetection'),
      layoutShift: clientOf('layoutShift'), activity: clientOf('activity'), radio: kb.radio, pro: kb.pro, paw, straighten, ...heldBy(state, mods.sockets)} : null;
    const apply = applyBy(state, {pointer: !!pointerClient, encoder: !!encoderClient});
    const other = otherChanges(state);
    const ctx: ToolContext = {snapshot, state: (connected ? status?.state ?? null : null) as ToolContext['state'], transport: 'ble', model: definition.name, sources: sources as ToolContext['sources'], layout: 'us', demo: false,
      edit: sources ? {apply, removeLayer: edit.removeLayer, discard: () => discardAll(state), unsaved: () => ({keys: edit.changes, other, fromKeyboard: edit.fromKeyboard}), notify: () => { setNotes(n => n + 1); runtime.reload(); },
        maxLayerName: edit.limits.maxLayerNameBytes, moduleTypes: definition.modules?.map(m => m.type)} : null};
    // --- as App.tsx, to here ---
    return {ctx, ...state, mods, clientOf, pointerClient, encoderClient, notes, status, generation, unsaved: [...edit.changes.map(() => 'key'), ...other]};
  });
  const ready = async () => { for (let i = 0; i < 8000 && !view.current.ctx.edit; i++) await new Promise(done => setTimeout(done, 5)); await view.settle(); if (!view.current.ctx.edit) throw Error('the screen did not get ready'); };
  await source.connect('mock'); await ready();
  const text = async (name: string, args: Record<string, unknown> = {}) => {
    // A call comes over the network, after the screen has drawn what the one before changed.
    await view.settle();
    const r = await runTool(name, args, () => view.current.ctx);
    await view.settle();
    return {text: r.content[0].text, failed: !!r.isError};
  };
  return {
    get now() { return view.current; },
    settle: () => view.settle(),
    /** A tool's answer as text; `tool` reads it as JSON and fails the test when the tool refused. */
    text,
    async tool<T = any>(name: string, args: Record<string, unknown> = {}): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
      const r = await text(name, args);
      if (r.failed) throw Error(`${name}: ${r.text}`);
      try { return JSON.parse(r.text); } catch { return r.text as T; }
    },
    /** 「キーボードに保存」 and 破棄, as the save bar runs them: in turn with the AI's calls, by the screen as it is when the turn comes. */
    async save() { await view.settle(); const failed = await inTurn(() => saveAll(view.current), view.current.runtime.settled); await view.settle(); return failed; },
    async discard() { await view.settle(); const keys = await inTurn(() => discardAll(view.current), view.current.runtime.settled); await view.settle(); return keys; },
    /** A client of its own, to see what the keyboard itself has (not what the screen keeps). */
    keyboardNow: (kind: Parameters<typeof source.settings>[0]) => source.settings(kind),
    async disconnect() { await source.disconnect(); await view.settle(); },
    /** Connects again: to the same keyboard (it kept its power), or to `other`. */
    async connect(other?: Keyboard) { if (other) kb = other; await source.connect('mock'); await ready(); },
    async lock() { kb.lock(); await view.settle(); },
    async unlock() { kb.unlock(); await ready(); await new Promise(done => setTimeout(done, 50)); await view.settle(); },
    get keyboard() { return kb; },
  };
}
export type Screen = Awaited<ReturnType<typeof screen>>;
