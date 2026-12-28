import {Fragment, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {Snapshot, SourceEvent} from '@4mplelab/keebline';
import {createKeyboard, support, type Diagnostic, type Transport} from './lib/keyboard';
import {definitions, matchDefinition, type KeyboardDefinition} from './lib/definitions';
import {app} from './lib/app-config';
import {importDrawerConfig} from '@4mplelab/keebline-zmk/drawer-config';
import {useEditor} from './lib/use-editor';
import {useModules} from './lib/use-modules';
import {socketView, moduleName, ballSize, ballModule, setBallSize, encoderPush, setEncoderPush} from './lib/modules-view';
import {EDIT_KEYBOARD_AREA, KeymapView, KIND_COLOR, KIND_MARK, OUTSIDE_COLOR, PAGE_TITLE_ROW} from './components/KeymapView';
import {TrackpadPanel, type TrackpadChanges, type TrackpadHandle} from './components/TrackpadPanel';
import {FloatingPanel} from './components/FloatingPanel';
import {useAsk} from './components/Dialog';
import {KeyEditor} from './components/KeyEditor';
import {setScrollStep} from './components/ParamEditor';
import {SaveBar} from './components/SaveBar';
import {LayerBar} from './components/LayerBar';
import {ModulePage} from './components/ModulePage';
import {HelpButton, openHelp} from './components/HelpPage';
import {helpTopic} from './help/pages';
import {SiteFooter} from './components/SiteFooter';
import {Header, UnlockMap, type Notice} from './components/Header';
import {Info} from './components/ui/info';
import {Loading, Waiting} from './components/ui/loading';
import {ModulePanel} from './components/ModulePanel';
import {ComboPage} from './components/ComboPage';
import {TimingPage} from './components/TimingPage';
import {LedPage} from './components/LedPage';
import {ConnectionPage, DevicePage} from './components/SettingsPages';
import {FirmwareUpdate, type UpdatePlan} from './components/FirmwareUpdate';
import {demoSelfUpdate, demoOldFw} from './lib/demo-fw';
import {customStore, memoryStore, subsystemIndex, type CustomStore} from './lib/custom-store';
import {BLE_RADIO, demoLinks, readLinks} from './lib/ble-radio';
import {FULL_FORGET, FULL_NOW, LISM_PRO, demoPro, fullKey} from './lib/lism-pro';
import type {Radio} from './components/RadioCard';
import {appEndOf, fwSelfCall, fwSettings, fwUpdateIndex, localDate, readKeyboard, requestBootloader, SELF_FEATURE, SOURCE_LOCAL, type KeyboardFw} from './lib/lism-fw';
import {readVersionsOverUsb} from './lib/fw-verify';
import {AppearancePage} from './components/AppearancePage';
import {BackupPage} from './components/BackupPage';
import {PresetMenu} from './components/PresetMenu';
import {KeyboardPicture} from './components/KeyboardPicture';
import {ExternalIcon} from './components/ExternalIcon';
import {legendName, legendOf, useAppearance, type Appearance} from './lib/appearance';
import {isOutdated, latestRelease, readBuild, watchBattery} from './lib/device';
import {useRuntime} from './lib/use-runtime';
import {definitionAt, go, keyboardPath, readRoute, type Page} from './lib/route';
import {readCombos, readComboSettings, readMacros, readTapDances, runtimeEntryKind, type Combo} from './lib/runtime-behaviors';
import {topIcon} from './components/ModuleIcon';
import {unlockKeys, unlockReach, type UnlockExtras} from './lib/unlock';
import {inNotation} from './lib/notation-view';
import {customKeyLabel, easyLabel, friendlyLabel, roleOfBehavior, setCustomBehaviors, zmkCode, type Notation} from './lib/roles';
import {keyLabel} from './lib/key-categories';
import {jisLabel} from './lib/jis';
import {keyPlace, nextPosition} from './lib/key-place';
import {usageFromChar, usageFromCode} from './lib/pc-keys';
import type {ZmkBinding} from '@4mplelab/keebline-zmk';
import {lang, setLang, t} from './lib/i18n';
import {detectOs, fromDetected, redoKeys, setCurrentOs, undoKeys, type Os} from './lib/os';
import {Tip} from './components/ui/tooltip';
import {HeaderTools} from './components/HeaderTools';
import {LayoutShiftStatus, layoutMismatchText} from './components/LayoutShiftStatus';
import {useHostLayout} from './lib/host-layout';
import {JIS_MAP, has as hasMap, type LayoutShiftState} from './lib/layout-shift';
import {history} from './lib/history';
import {useModuleSettings} from './lib/use-module-settings';
import {useModuleChanges} from './lib/use-module-changes';
import {noAiContext, setAiContext, startAiLink} from './lib/ai-link';
import {inTurn} from './lib/ai-tools';
import {applyBy, discardAll as discardEverything, heldBy, otherChanges as otherChangesOf, saveAll} from './lib/unsaved';

type Status = Extract<SourceEvent, {type: 'status'}>;
type Entry = KeyboardDefinition;

const stored = <T extends string>(key: string, fallback: T, allowed: T[]): T => {
  try { const v = localStorage.getItem(key) as T | null; return v && allowed.includes(v) ? v : fallback; } catch { return fallback; }
};
const store = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* per-viewer convenience only */ } };

export function App() {
  const [entry, setEntry] = useState<Entry | undefined>();
  const entryRef = useRef<Entry | undefined>(undefined); entryRef.current = entry;
  const rejected = useRef(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [generation, setGeneration] = useState(0);
  const [loadingRest, setLoadingRest] = useState(false);
  /** The keymap is being read now (told by the connection's diagnostics: also again after unlocking). */
  const [reading, setReading] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [layer, setLayer] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [moduleOpen, setModuleOpen] = useState<string | null>(null);
  const [notation, setNotation] = useState<Notation>(() => stored('notation', 'easy', ['easy', 'zmk']));
  const [dock, setDock] = useState<'bottom' | 'float' | 'dialog'>(() => stored('panel', 'bottom', ['bottom', 'float', 'dialog']));
  const wide = useMedia();
  // Tall enough that the editor under the keyboard has room of its own (else the whole page scrolls).
  const tall = useMedia('(min-height: 940px)');
  /** The panel floats beside the key only on wide screens (its choice is hidden on narrower ones). */
  // Narrow screens: below the keyboard or a (full-screen) dialog; the floating window needs room.
  const panelDock = wide ? dock : dock === 'dialog' ? 'dialog' : 'bottom';
  const [advance, setAdvance] = useState(() => stored('advance', 'off', ['on', 'off']) === 'on');
  const [page, setPageState] = useState<Page>(() => readRoute().page);
  /** Each page has its own URL (/lism/keymap…), so links and the back button work. */
  const routeKeyboard = useRef<string | null>(null);
  const pageNow = useRef(page); pageNow.current = page;
  /** Asked before leaving a page (モジュール: its picked modules); false keeps the page. Set further down. */
  const leaveGuard = useRef<((next: Page) => Promise<boolean>) | null>(null);
  const setPage = useCallback(async (p: Page) => {
    if (p !== pageNow.current && leaveGuard.current && !(await leaveGuard.current(p))) return;
    setPageState(p); if (routeKeyboard.current) go({keyboard: routeKeyboard.current, demo: demoMode.current, page: p});
  }, []);
  const demoMode = useRef(false);
  const [drawerVersion, setDrawerVersion] = useState(0);
  const [transport, setTransport] = useState<Transport | 'mock' | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  /** 「AI が変更しました」: counts the AI's changes, so the notice pops in again for each (0: closed). */
  const [aiNote, setAiNote] = useState(0);
  /** コンボ・マクロ opened from a key's マクロ / タップダンス: that tab, with that one chosen. */
  const [comboOpen, setComboOpen] = useState<{tab: 'macro' | 'tapdance'; pick: number | null; layer: number} | null>(null);
  const [battery, setBattery] = useState<Record<number, number>>({});
  /** The menu, when the screen is too narrow to show it beside the page. */
  const [menuOpen, setMenuOpen] = useState(false);
  // The connection ended without 切断 (the keyboard, the link, or another app on it): said on the start screen.
  const [lost, setLost] = useState(false);
  const wasLive = useRef(false), leaving = useRef(false);
  /** Updating the firmware over USB: the halves reboot, which is not a lost connection. */
  const [update, setUpdate] = useState<UpdatePlan | null>(null);
  // The first one stays until it is closed: the button behind the update keeps the focus, and pressing it again (Enter,
  // Space) put another plan under the open screen — which stayed at 準備中 while the update went on unseen.
  const openUpdate = (plan: UpdatePlan) => setUpdate(open => open ?? plan);
  const updating = useRef(false); updating.current = !!update;
  const ask = useAsk();
  /** The trackpad half clicked on the keymap, shown first on the trackpad page. */
  const [trackpadSide, setTrackpadSide] = useState<'left' | 'right' | null>(null);
  // The trackpad's settings page (an iframe) stays open once opened, so its unsaved changes are kept while
  // other pages are shown; they are saved with the save bar.
  const [trackpadOpen, setTrackpadOpen] = useState(false);
  const [padChanges, setPadChanges] = useState<TrackpadChanges>({count: 0, busy: false, blocked: false});
  const pad = useRef<TrackpadHandle>(null);
  // "保存しました" for a moment after saving; otherwise the save bar shows only while something is unsaved.
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => { if (!justSaved) return; const id = setTimeout(() => setJustSaved(false), 3000); return () => clearTimeout(id); }, [justSaved]);
  // Saving or discarding runs several requests (the unlock check reads every combo, then each module saves): the save
  // button waits for all of them, so it cannot be pressed again halfway (two saves at once lost the connection).
  // They also take their turn with the AI's calls (lib/ai-tools inTurn): one woven into a save was listed nowhere.
  // And they start once a change the page is still sending is on the keyboard and noted (runtime.settled), so the
  // check below and the save go by it too.
  const [saving, setSaving] = useState(false);
  const savingNow = useRef(false);
  const once = (work: () => Promise<void>) => async () => {
    if (savingNow.current) return;
    savingNow.current = true; setSaving(true);
    try { await inTurn(work, runtime.settled); } finally { savingNow.current = false; setSaving(false); }
  };
  // What 保存 and 破棄 do, by the screen as it is when their turn comes (a call under way has changed it since the
  // button was pressed). Set further down, on every render.
  const pressed = useRef({save: async () => {}, discard: async () => {}});
  const hasKeyboard = !!snapshot;
  useEffect(() => { if (!hasKeyboard) setAiNote(0); }, [hasKeyboard]); // the AI's last change, of the keyboard that left
  useEffect(() => { if (!hasKeyboard) setTrackpadOpen(false); else if (page === 'trackpad') setTrackpadOpen(true); }, [page, hasKeyboard]); // closed with the keyboard
  const [comboList, setComboList] = useState<Combo[]>([]);
  /** The clients whose combos / names were read (or could not be): the first reading of a connection is waited for, later ones are not. */
  const [combosOf, setCombosOf] = useState<unknown>(null), [namesOf, setNamesOf] = useState<unknown>(null);
  /** Names of the runtime tap dances / macros by index, so a key bound to &rtd 0 shows "Q / 2回 Esc", not "rtd". */
  const [entryNames, setEntryNames] = useState<{rtd: Map<number, string>; rmacro: Map<number, string>}>({rtd: new Map(), rmacro: new Map()});
  const keyboard = useRef<ReturnType<typeof createKeyboard> | null>(null);
  const timing = useTiming();
  const appearance = useAppearance(snapshot?.deviceName ?? '');
  // 使用する OS 'auto': the OS the keyboard detected for the connection it is on (read again now and then: the
  // connection can change), else this computer's. Set before the labels are made in this render.
  const [connectedOs, setConnectedOs] = useState<Os | null>(null);
  const osUsed: Os = appearance.look.os === 'auto' ? connectedOs ?? detectOs() : appearance.look.os;
  setCurrentOs(osUsed);

  useEffect(() => {
    const kb = createKeyboard(event => {
      if (event.type === 'snapshot') {
        // A keyboard other than the card that was chosen: disconnect before showing anything.
        const d = matchDefinition(event.snapshot.deviceName), chosen = entryRef.current;
        if (rejected.current) return;
        if (!demoMode.current && chosen && d?.id !== chosen.id) {
          rejected.current = true;
          setError(d ? t`${chosen.name} を選びましたが、つながったのは ${d.name} でした。${d.name} のカードからつないでください。`
            : t`${chosen.name} を選びましたが、つながったのは ${event.snapshot.deviceName} でした。このアプリで使えるキーボードではありません。`);
          void kb.disconnect();
          return;
        }
        if (!demoMode.current && d) store(lastKey, d.id);
        timing.log({phase: 'app', message: event.partial ? t('最初のレイヤーを表示') : t('キーマップを表示')});
        setSnapshot(event.snapshot); setLoadingRest(!!event.partial);
        if (!event.partial) setGeneration(g => g + 1);
        setLayer(l => (l < event.snapshot.layers.length ? l : 0));
      }
      if (event.type === 'status') {
        setStatus(event);
        // Any state but this one ends the reading (one cut short by a lock or an error too).
        if (event.state !== 'connecting') setLoadingRest(false);
        // Connected but the keymap could not be read: said on the start screen, which would only stop waiting.
        if (event.state === 'error' && !snapshotRef.current) setError(event.message ?? '');
        if (event.state === 'disconnected') { if (wasLive.current && !leaving.current && !updating.current) setLost(true); wasLive.current = false; setSnapshot(s => (s?.demo ? s : null)); setSelected(null); setReading(false); rejected.current = false; }
      }
    }, e => {
      // Each reading begins with a 'keymap' step and ends with one that has its time, or its error.
      if (e.phase === 'keymap') setReading(e.elapsedMs === undefined && e.state === undefined);
      timing.log(e);
    });
    keyboard.current = kb;
    return () => { void kb.dispose(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onPop = () => {
      const r = readRoute();
      if (!r.keyboard) { if (snapshotRef.current) void leaveRef.current(); return; }
      setPageState(r.page);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const snapshotRef = useRef(snapshot); snapshotRef.current = snapshot;
  // Once connected, the URL names the keyboard (and the demo): /lism/keymap, /lism/demo/keymap.
  useEffect(() => {
    if (!snapshot?.deviceName) return;
    const first = routeKeyboard.current === null;
    routeKeyboard.current = keyboardPath(matchDefinition(snapshot.deviceName));
    go({keyboard: routeKeyboard.current, demo: demoMode.current, page}, first && readRoute().keyboard === routeKeyboard.current);
  }, [snapshot?.deviceName]); // eslint-disable-line react-hooks/exhaustive-deps
  // Opening a demo URL (/lism/demo/combo) starts that keyboard's demo right away.
  useEffect(() => {
    const r = readRoute(), d = r.demo ? definitionAt(r.keyboard) : undefined;
    if (d) void connectRef.current(d, 'mock');
  }, []);

  const connected = !!snapshot && !snapshot.demo;
  const openEditor = useMemo(() => (connected && status?.state === 'ready' ? () => keyboard.current!.editor() : null), [connected, status?.state]);
  const edit = useEditor(openEditor, generation, snapshot, setSnapshot, async () => { await keyboard.current?.reload(); });
  const openZeroShift = useMemo(() => (connected && status?.state === 'ready' ? () => keyboard.current!.zeroshift() : null), [connected, status?.state]);
  const definition = useMemo(() => (snapshot ? (snapshot.demo ? entry : matchDefinition(snapshot.deviceName)) : undefined), [snapshot?.deviceName, snapshot?.demo, entry]); // eslint-disable-line react-hooks/exhaustive-deps
  setCustomBehaviors(definition?.behaviors); // read while drawing the keys below (labels, そのほかの動作)
  setScrollStep(definition?.demo?.scroll); // a newly chosen scroll moves as much as the firmware's
  const mods = useModules(openZeroShift, generation, definition, page === 'module');
  // Modules to wait for: this keyboard has sockets, and its firmware can tell what is in them.
  const hasSockets = useMemo(() => { try { return !!definition?.slots.length && !!openZeroShift?.(); } catch { return false; } }, [openZeroShift, definition]);
  const live = connected && (status?.state === 'ready' || status?.state === 'locked');
  const moduleChanges = useModuleChanges({definition, sockets: mods.sockets, zeroshift: openZeroShift, live, layers: edit.layers, behaviors: edit.behaviors,
    keymapUnsaved: edit.unsaved, applyMany: edit.applyMany, saveKeymap: edit.save, onWritten: mods.written, onSaved: mods.refresh});
  // Picked modules are not on the keymap until saved (their keys change then), so they are saved or put back
  // before another page is opened: the keymap and the other pages always show what the keyboard has.
  leaveGuard.current = pageNow.current === 'module' && moduleChanges.pending.length > 0 ? async () => {
    const what = await ask.choose({
      title: t('モジュールの変更を保存しますか？'),
      body: <>{t('保存すると、キーマップもモジュールに合わせます。')}<br />{t('保存しないと、選ぶ前のモジュールに戻ります。')}</>,
      options: [{value: 'stay', label: t('このページに残る')}, {value: 'discard', label: t('保存しない'), tone: 'danger'}, {value: 'save', label: t('保存する'), tone: 'primary'}],
    });
    if (what === 'discard') { moduleChanges.revert(); return true; }
    if (what === 'save') { const why = await moduleChanges.save(); if (why) { setError(t`モジュールを保存できませんでした：${why}`); return false; } return true; }
    return false;
  } : null;
  // One client for the connection (not a new one when the keymap is read again, after unlocking or 破棄): the encoder
  // and trackball changes kept for 「保存」 belong to it (useModuleSettings starts over with a new client).
  const encoderClient = useMemo(() => (live ? keyboard.current!.settings('encoder') : null), [live]);
  // null rather than an error when the connection went away a moment ago (the state catches up on the next render).
  // One client per module while connected: a new one on every render re-ran the pages' reads (each a round trip,
  // in line behind the others), so pages took seconds over Bluetooth.
  const settingsOf = useMemo(() => {
    if (!live) return null;
    const made = new Map<string, ReturnType<ReturnType<typeof createKeyboard>['settings']> | null>();
    return (kind: Parameters<ReturnType<typeof createKeyboard>['settings']>[0]) => {
      if (!made.has(kind)) { try { made.set(kind, keyboard.current!.settings(kind)); } catch { return null; } }
      return made.get(kind) ?? null;
    };
  }, [live]);
  const runtime = useRuntime(settingsOf, generation, snapshot?.deviceId);
  const clientOf = useCallback((kind: Parameters<NonNullable<typeof settingsOf>>[0]) => settingsOf?.(kind) ?? null, [settingsOf]);
  // The firmware's update information (zmk-feature-web-firmware-updater: both halves' versions, features such as
  // rip-alt, where its releases are), read once per connection: the 本体 page shows it at once. undefined while reading.
  const [fwKb, setFwKb] = useState<KeyboardFw | null | undefined>(null);
  useEffect(() => {
    const index = live ? fwUpdateIndex(keyboard.current?.studio()) : undefined, client = clientOf('customSettings');
    if (index === undefined || !client) { setFwKb(null); return; }
    let on = true;
    setFwKb(undefined);
    readKeyboard(fwSettings(client, index)).then(k => { if (on) setFwKb(k); }, () => { if (on) setFwKb(null); });
    return () => { on = false; };
  }, [live, clientOf]);
  const fwFeatures = useMemo(() => fwKb?.features ?? [], [fwKb]);
  // zmk-feature-ble-radio (接続: name, transmit power, link strength) and LisM Pro's own settings (本体), when the
  // firmware has them; the demo keeps them in this browser.
  const radio = useMemo<Radio | null>(() => {
    if (transport === 'mock') return demoOldFw ? null : {store: memoryStore([{key: 'tx_power_dbm', source: 0, value: 8}, {key: 'tx_power_dbm', source: 1, value: 8}, {key: 'name', source: 0, value: ''}]), links: demoLinks()};
    const session = live ? keyboard.current?.studio() : undefined, client = clientOf('customSettings'), index = subsystemIndex(session, BLE_RADIO);
    return session && client && index !== undefined ? {store: customStore(client, index), links: readLinks(session)} : null;
  }, [live, clientOf, transport]);
  // The trackball sensor's settings (4mplelab's PAW3222 driver: the Y speed), when the firmware has them.
  const paw = useMemo<CustomStore | null>(() => {
    if (transport === 'mock') return demoOldFw ? null : memoryStore([{key: 'y_percent', source: 0, value: 100}, {key: 'y_percent', source: 1, value: 100}]);
    const session = live ? keyboard.current?.studio() : undefined, client = clientOf('customSettings'), index = subsystemIndex(session, 'simplelab__paw3222');
    return session && client && index !== undefined ? customStore(client, index) : null;
  }, [live, clientOf, transport]);
  // The strength of 縦の動きをまっすぐにする (zmk-input-processor-straighten), one key for each half's ball.
  const straighten = useMemo<CustomStore | null>(() => {
    if (transport === 'mock') return demoOldFw ? null : memoryStore([{key: 'central', source: 0, value: 0}, {key: 'periph', source: 0, value: 0}]);
    const session = live ? keyboard.current?.studio() : undefined, client = clientOf('customSettings'), index = subsystemIndex(session, 'simplelab__straighten');
    return session && client && index !== undefined ? customStore(client, index) : null;
  }, [live, clientOf, transport]);
  runtime.stores.current = {paw, straighten};
  const pro = useMemo<CustomStore | null>(() => {
    if (transport === 'mock') return definition?.id === 'lism-pro' ? memoryStore(demoPro, (key, source, value, v) => {
      // The firmware takes the cell's voltage as 100 % (or forgets it), and clears the request.
      if (key !== 'full_request') return;
      if (value === FULL_NOW || value === FULL_FORGET) v.set(fullKey(v.get('battery_type', source) as number), source, value === FULL_NOW ? 1320 : 0);
      return 0;
    }) : null;
    const session = live ? keyboard.current?.studio() : undefined, client = clientOf('customSettings'), index = subsystemIndex(session, LISM_PRO);
    return session && client && index !== undefined ? customStore(client, index) : null;
  }, [live, clientOf, transport, definition?.id]);
  // US/JIS (zmk-feature-endpoint-layout-shift): one client while connected and unlocked, for the header and the pages.
  // A firmware that converts US -> JIS itself (the keymap stays US): the keys are drawn with US characters.
  const hasLayoutShift = useMemo(() => !!clientOf('layoutShift'), [clientOf]);
  const jisLabels = appearance.look.layout === 'jis' && !hasLayoutShift;
  useEffect(() => startAiLink(), []);
  const layoutShift = useMemo(() => (status?.state === 'ready' ? clientOf('layoutShift') : null), [clientOf, status?.state]);
  // This computer's own layout, and what the keyboard converts for now (from the header): the keymap says whether the
  // drawing is what comes out.
  const hostLayout = useHostLayout();
  const [shiftNow, setShiftNow] = useState<LayoutShiftState | null>(null);
  const jisNow = shiftNow ? hasMap(shiftNow, shiftNow.current, JIS_MAP) : null;
  useEffect(() => {
    const os = clientOf('osDetection');
    if (!os || appearance.look.os !== 'auto') { setConnectedOs(null); return; }
    const read = () => os.call({getState: {}}).then(r => setConnectedOs(fromDetected((r.value as {currentEffective?: number})?.currentEffective)), () => {});
    read();
    const id = setInterval(read, 20000);
    addEventListener('focus', read);
    return () => { clearInterval(id); removeEventListener('focus', read); };
  }, [clientOf, appearance.look.os, page]); // also on moving between pages (after changing a connection's OS, say)
  // Header: battery of each half, and a notice when a newer firmware is released.
  useEffect(() => {
    setBattery({});
    const c = clientOf('battery');
    return c ? watchBattery(c, (source, level) => setBattery(b => ({...b, [source]: level}))) : undefined;
  }, [clientOf]);
  // Combos shown on the keymap drawing: read when connected and unlocked, and again after combo changes are saved or discarded.
  useEffect(() => {
    setComboList([]);
    const c = runtime.clients.combo;
    if (!c || status?.state !== 'ready') return;
    let live = true;
    runtime.cached('combo:all', async () => { const settings = await readComboSettings(c); return {settings, list: await readCombos(c, settings.maxCombo)}; })
      .then(x => { if (live) setComboList(x.list); }).catch(() => { /* drawing only */ }).finally(() => { if (live) setCombosOf(c); });
    return () => { live = false; };
  }, [runtime.clients.combo, runtime.version, runtime.dirty, runtime.edits, status?.state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const {tapdance, macro} = runtime.clients;
    if (status?.state !== 'ready' || (!tapdance && !macro)) { setEntryNames({rtd: new Map(), rmacro: new Map()}); return; }
    let live = true;
    (async () => {
      const tds = tapdance ? (await runtime.cached('tapdance:list', () => readTapDances(tapdance))).list.filter(x => !runtime.pending('tapdance', `delete:${x.index}`)).map(x => [x.index, x.name] as const) : [];
      const mcs = macro ? (await runtime.cached('macro:list', () => readMacros(macro))).macros.filter(x => !runtime.pending('macro', `delete:${x.slot}`)).map(x => [x.slot, x.name] as const) : [];
      if (live) setEntryNames({rtd: new Map(tds), rmacro: new Map(mcs)});
    })().catch(() => { /* labels only */ }).finally(() => { if (live) setNamesOf(runtime.clients); });
    return () => { live = false; };
  }, [runtime.clients, runtime.version, runtime.dirty, runtime.edits, status?.state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setNotices([]);
    const info = clientOf('deviceInfo'), fw = definition?.firmware;
    if (!info || !fw) return;
    let live = true;
    (async () => {
      const [build, release] = [await readBuild(info), await latestRelease(fw)];
      if (live && release && isOutdated(build, release)) setNotices([{id: 'fw', title: t('新しい FW があります'),
        body: t`いま ${build.zmkConfigVersion || t('不明')} ・ 最新 ${release.tag}（${localDate(release.published)}）`, link: {label: t('更新のしかたを見る'), onClick: () => setPage('device')}}]);
    })().catch(() => { /* offline or rate limited: no notice */ });
    return () => { live = false; };
  }, [clientOf, definition]);
  const pointerClient = useMemo(() => (live ? keyboard.current!.settings('pointer') : null), [live]);
  const moduleSettings = useModuleSettings(pointerClient, encoderClient, snapshot?.deviceId);
  const [ballVersion, setBallVersion] = useState(0);
  // The keyboard has the trackpad settings (its IQS9151 module answers): the menu item and the pads on the
  // keymap only then (the demo has its own trackpad page).
  const trackpadThere = useMemo(() => !!definition?.trackpads && (transport === 'mock' || (() => { try { return !!keyboard.current?.studio()?.find('simplelab__iqs9151_settings'); } catch { return false; } })()),
    [definition, transport, snapshot?.deviceName, status?.state]); // eslint-disable-line react-hooks/exhaustive-deps
  const sockets = useMemo(() => snapshot ? socketView(definition, snapshot.keys, mods.sockets, snapshot.deviceName) : null,
    [definition, snapshot?.keys, mods.sockets, snapshot?.deviceName, ballVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const tiles = useMemo(() => [...(sockets?.tiles ?? []).map(x => ({id: x.id, position: x.position,
    icon: topIcon(x.type, x.type === 'trackball' ? ballSize(definition, snapshot?.deviceName ?? '', definition?.slots.find(s => s.id === x.id)?.half ?? '') : undefined,
      definition?.slots.find(s => s.id === x.id)?.half),
    label: t`${t(definition?.slots.find(s => s.id === x.id)?.label ?? '')}：${moduleName(definition, x.type)}。押すと設定`})),
    // Trackpads: free areas of the drawing; a click opens their settings.
    ...(definition?.trackpads?.areas ?? []).map(a => ({id: a.id, position: -1, icon: '', box: a, disabled: !trackpadThere,
      label: trackpadThere ? t('トラックパッド：押すと設定') : t('トラックパッド：この FW では設定できません')}))], [sockets, definition, trackpadThere]);
  const layerNo = useCallback((id: number) => Math.max(0, edit.layers.findIndex(l => l.id === id)), [edit.layers]);
  const drawer = useMemo(() => drawerFor(snapshot?.deviceName ?? '', definition), [snapshot?.deviceName, definition, drawerVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const entries = useMemo(() => ({macro: entryNames.rmacro, tapdance: entryNames.rtd}), [entryNames]);
  const outside = useMemo(() => new Set(definition?.outside ?? []), [definition]);
  /** The keymap's drawing as it is now (modules in their sockets), for the halves' pictures of the firmware update. */
  const halfDrawing = useMemo(() => (snapshot?.keys.length ? {keys: snapshot!.keys, labels: snapshot!.layers[0]?.labels, hidden: sockets?.hidden, tiles, decorations: sockets?.decorations, outside} : undefined),
    [snapshot, sockets, tiles, outside]);
  /** The Studio session for an embedded settings UI (the trackpad's), or null in the demo / when not connected. */
  const studio = useCallback(() => { try { return keyboard.current?.studio() ?? null; } catch { return null; } }, []);
  /** The name of the tap dance / macro a binding runs, or null for other bindings. */
  const entryName = useCallback((b: ZmkBinding) => { const kind = runtimeEntryKind(edit.behaviors.find(x => x.id === b.behaviorId)); const name = kind && entryNames[kind].get(b.param1); return kind && name ? {kind, name} : null; }, [entryNames, edit.behaviors]);
  const labelled = useMemo(() => snapshot && inNotation(snapshot, edit.layers, edit.behaviors, notation, drawer.rules, jisLabels, entryName), [snapshot, edit.layers, edit.behaviors, notation, drawer, jisLabels, osUsed, entryName]);
  /** What the pages draw: the labels in the chosen notation, and a key switch module's key at full 1U size. */
  const shown = useMemo(() => {
    const grow = sockets?.grow;
    if (!labelled || !grow?.size) return labelled;
    return {...labelled, keys: labelled.keys.map(k => (grow.has(k.position) ? {...k, x: k.x + k.width / 2 - 50, y: k.y + k.height / 2 - 50, width: 100, height: 100} : k))};
  }, [labelled, sockets]);
  const layerId = snapshot?.layers[layer]?.id ?? 0;
  const binding = selected !== null ? edit.bindingAt(layerId, selected) : undefined;
  const canEdit = edit.ready && !!binding;

  const change = useCallback((b: ZmkBinding, next: boolean) => {
    if (selected === null || !snapshot) return;
    void edit.apply(layerId, selected, b);
    if (next && advance) setSelected(nextPosition(snapshot.keys, selected));
  }, [selected, snapshot, layerId, advance, edit]);

  // Typing on the PC keyboard assigns that key to the selected key (physical key, so US / JIS do not matter).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, select, textarea') || !snapshot) return;
      if ((e.metaKey || e.ctrlKey) && e.code === 'KeyZ') { e.preventDefault(); void (e.shiftKey ? history.redo() : history.undo()); return; }
      if (selected === null || !canEdit || !binding) return;
      if (e.key === 'Escape') { setSelected(null); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // A firmware that converts US -> JIS itself: its keymap is in US keys, so the character typed is assigned
      // (on a JIS keyboard the @ key is US [, which would type [). Otherwise the physical key, as before.
      const typed = hasLayoutShift ? usageFromChar(e.key) : null;
      const usage = typed ?? usageFromCode(e.code);
      if (usage === null) return;
      e.preventDefault();
      const alias = edit.behaviors.find(b => b.id === binding.behaviorId)?.alias;
      const withShift = typed !== null ? typed : e.shiftKey ? (usage | 1 << 1 << 24) >>> 0 : usage;
      if (alias === 'mt' || alias === 'lt') change({...binding, param2: usage}, true);
      else { const kp = edit.behaviors.find(b => b.alias === 'kp'); if (kp) change({behaviorId: kp.id, param1: withShift, param2: 0}, true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [snapshot, selected, canEdit, binding, edit, change, hasLayoutShift]);

  useEffect(() => { if (edit.ready) timing.log({phase: 'app', message: t('編集の準備完了')}); }, [edit.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async (chosen: Entry, kind: Transport | 'mock') => {
    setError(''); setLost(false); setEntry(chosen); entryRef.current = chosen; rejected.current = false; setTransport(kind); timing.start(kind); demoMode.current = kind === 'mock';
    try { await keyboard.current?.connect(kind, chosen); }
    catch (e) {
      const name = (e as Error).name;
      if (name !== 'NotFoundError' && name !== 'AbortError') setError((e as Error).message);
      // A failed or cancelled connection (timeout…) leaves no session: back to "not connecting" so the buttons work.
      await keyboard.current?.disconnect().catch(() => {});
      setStatus(null);
    }
  };
  /** キーボードなしで試す: the demo keyboard of this definition — everything works, nothing leaves the browser. */
  const demo = (chosen: Entry) => connect(chosen, 'mock');
  const anyUnsaved = edit.unsaved || runtime.dirty.length > 0 || padChanges.count > 0 || moduleChanges.pending.length > 0 || moduleSettings.unsaved;
  const leave = async () => {
    if (anyUnsaved && !(await ask.confirm({title: t('切断しますか？'), body: t('保存していない変更があります。キーボードの電源を切ると元に戻ります。'), ok: t('切断する'), danger: true}))) return false;
    leaving.current = true;
    try { await keyboard.current?.disconnect(); } finally { leaving.current = false; }
    wasLive.current = false; setSnapshot(null); setEntry(undefined); setStatus(null); setSelected(null); setModuleOpen(null);
    demoMode.current = false;
    routeKeyboard.current = null;
    go(null);
    return true;
  };
  const leaveRef = useRef(leave); leaveRef.current = leave;
  const connectRef = useRef(connect); connectRef.current = connect;
  const reconnect = async () => {
    const kind = transport, chosen = entry;
    if (!kind || !chosen || !(await leave())) return;
    await connect(chosen, kind);
  };
  const select = useCallback((p: number) => { setModuleOpen(null); setSelected(s => (s === p ? null : p)); }, []);
  const openModule = useCallback((id: string) => {
    setSelected(null);
    // A trackpad on the drawing: its settings have their own page, opened on the half that was clicked.
    const pad = definition?.trackpads?.areas.find(a => a.id === id);
    if (pad) { setTrackpadSide(pad.half); setPage('trackpad'); return; }
    setModuleOpen(m => (m === id ? null : id));
  }, [definition, setPage]);

  wasLive.current = !!snapshot && !snapshot.demo;
  const updateOverlay = update && <FirmwareUpdate plan={update} onClose={() => setUpdate(null)} />;
  if (!snapshot || !shown) setAiContext(noAiContext);
  if (!snapshot || !shown) return <>{updateOverlay}<Start onConnect={connect} onDemo={demo} error={error} lost={lost} connecting={status?.state === 'connecting' ? {id: entry?.id, reading} : null} transport={transport} theme={appearance.look.theme} onTheme={theme => appearance.update({theme})} />{timing.panel}</>;

  const matched = definition;
  const openSocket = moduleOpen ? mods.sockets.find(s => s.slot.id === moduleOpen && s.type && s.type !== 'none') : undefined;
  const easy = notation === 'easy';
  const place = selected !== null ? keyPlace(snapshot.keys, selected) : null;
  const keyName = (u: number) => (jisLabels && jisLabel(u)) || keyLabel(u); // what the computer types
  /** Keys of this layer that run a runtime macro or tap dance (marked on the drawing, named in the legend). */
  const kinds = new Map<number, 'macro' | 'tapdance'>();
  if (edit.ready) for (const k of snapshot.keys) {
    const id = edit.bindingAt(layerId, k.position)?.behaviorId, role = id === undefined ? undefined : roleOfBehavior(edit.behaviors.find(x => x.id === id));
    if (role === 'macro' || role === 'tapdance') kinds.set(k.position, role);
  }
  /** A key's name as plain text (Esc rather than its icon), for tooltips. */
  const keyText = (p: number) => { const l = shown.layers[layer], g = l?.legends?.[p]; return (g as {title?: string} | undefined)?.title || (g?.tap && !g.tap.includes('$$') ? g.tap : l?.labels[p]) || String(p); };
  const tapOf = (p: number) => shown.layers[layer]?.legends?.[p]?.tap ?? shown.layers[layer]?.labels[p] ?? '';
  const keyLabelOf = (b: ZmkBinding) => { const l = label(b); return l.length > 6 ? `${l.slice(0, 5)}…` : l; };
  const label = (b: ZmkBinding) => easy ? entryName(b)?.name ?? easyLabel(b, edit.behaviors, layerNo, keyName) : zmkCode(b, edit.behaviors, layerNo);
  const editorProps = selected !== null && binding && place ? {
    // The key is marked on the drawing and the layer on the layer bar: the title is only the key (and a module's part).
    // A keyboard's own behavior has its full name here (the key shows a short one: 電池：ニッケル水素 / ニッケル水素).
    title: easy ? (customKeyLabel(binding, edit.behaviors) && friendlyLabel(binding, edit.behaviors)) || tapOf(selected) || t('このキー') : `${tapOf(selected) || '-'} ・ position ${selected}`,
    place: easy ? sockets?.roles.get(selected) ?? '' : '',
    code: zmkCode(binding, edit.behaviors, layerNo), binding, behaviors: edit.behaviors, layers: edit.layers, layer: layerId, notation, entries,
    onChange: change, onClose: () => setSelected(null),
    onOpenEntry: (kind: 'macro' | 'tapdance', n: number | null) => { setComboOpen({tab: kind, pick: n, layer}); setSelected(null); void setPage('combo'); },
  } : null;
  const notice = selected === null ? null
    : snapshot.demo ? t('デモでは割り当てを変更できません。')
    : status?.state === 'locked' ? t('変更するには、キーボード側で Studio のロックを解除してください（Studio 解除のキー）。')
    : !edit.ready ? t('割り当てを読み込んでいます…') : null;
  const seg = (on: boolean) => `px-3 py-[7px] ${on ? 'bg-text text-ground' : 'bg-panel'}`;

  // What a backup or preset is taken from and restored into (バックアップ page, and the keymap's preset menu).
  const screen = {edit, runtime, moduleSettings, moduleChanges};
  const backupSources = live && status?.state === 'ready' && edit.ready ? {deviceName: snapshot.deviceName, definitionId: definition?.id, layers: edit.layers, behaviors: edit.behaviors,
    combo: runtime.clients.combo, macro: runtime.clients.macro, tapdance: runtime.clients.tapdance, pointer: pointerClient, encoder: encoderClient,
    sensors: [...new Set((definition?.slots ?? []).flatMap(x => (x.sensor === undefined ? [] : [x.sensor])))],
    holdTap: runtime.clients.holdTap, statusLed: runtime.clients.statusLed, ble: clientOf('ble'), defaultLayer: clientOf('defaultLayer'), osDetection: clientOf('osDetection'),
    layoutShift, activity: clientOf('activity'), radio: radio?.store ?? null, pro, paw, straighten, ...heldBy(screen, mods.sockets),
    // Browser settings: the look, the keyboard's colours and each half's ball size.
    appearance: {look: appearance.look, colors: appearance.colors, balls: Object.fromEntries((['left', 'right'] as const).map(h => [h, ballSize(definition, snapshot.deviceName ?? '', h)])),
      pushes: Object.fromEntries((['left', 'right'] as const).map(h => [h, encoderPush(snapshot.deviceName ?? '', h)]))}} : null;
  const backupApply = applyBy(screen, {pointer: !!pointerClient, encoder: !!encoderClient});
  const discardAll = () => discardEverything(screen, padChanges.count > 0 ? () => pad.current?.revert() : undefined);
  const otherChanges = otherChangesOf(screen, padChanges.count > 0 ? [t`トラックパッドの設定（${padChanges.count} 項目）`] : []);
  // Connected and unlocked, but its keys are not read (yet, or it failed): the check for Studio Unlock below and the
  // keys that follow a module cannot be told, so nothing is saved.
  const keymapUnread = connected && status?.state === 'ready' && !edit.ready;
  pressed.current = {
    save: async () => { try {
      if (keymapUnread) { setError(t('割り当てを読み込めていないので、保存できません。')); return; }
      // Studio Unlock that no key, combo or tap dance can reach after saving: the next connection could not be unlocked.
      if (edit.unsaved || runtime.dirty.some(k => k === 'combo' || k === 'tapdance')) {
        const extras: UnlockExtras = {};
        try {
          const {combo, tapdance} = runtime.clients;
          if (combo) extras.combos = (await runtime.cached('combo:all', async () => { const settings = await readComboSettings(combo); return {settings, list: await readCombos(combo, settings.maxCombo)}; })).list;
          if (tapdance) extras.tapDances = (await runtime.cached('tapdance:list', () => readTapDances(tapdance))).list.filter(x => !runtime.pending('tapdance', `delete:${x.index}`));
        } catch { /* checked with the keymap alone */ }
        const reach = unlockReach(edit.layers, edit.behaviors, extras);
        if (reach && reach.state !== 'reachable' && !(await ask.confirm({title: t('ロックを解除できなくなります'), warning: true, danger: true, ok: t('それでも保存する'),
          body: <>{reach.state === 'missing' ? t('この変更を保存すると、Studio のロック解除のキーがなくなります。')
            : reach.layer ? t`この変更を保存すると、Studio のロック解除のキーがある「${reach.layer}」へ移動できなくなります。` : t('この変更を保存すると、Studio のロック解除のキーを押せなくなります。')}
            {'\n'}{t('次につないだとき、ロックを解除できず、設定を変えられなくなります。')}{'\n'}{t('元に戻すには、設定を消す FW を書き込む必要があります。')}</>}))) return;
      }
      const failed = await saveAll(screen, padChanges.count > 0 ? async () => pad.current?.save() : undefined);
      if (failed) { setError({module: t`モジュールを保存できませんでした：${failed.why}`, pad: t`トラックパッドの設定を保存できませんでした：${failed.why}`, moduleSettings: t`モジュールの設定を保存できませんでした：${failed.why}`}[failed.what]); return; }
      setJustSaved(true);
    } catch (e) { setError((e as Error).message); } },
    discard: async () => { try { await discardAll(); } catch (e) { setError((e as Error).message); } },
  };
  // The AI's tools (lib/ai-tools) change the keyboard as the screen does, and only while it is unlocked and read.
  setAiContext({snapshot, state: connected ? status?.state ?? null : null, transport: transport === 'mock' ? null : transport, model: definition?.name, sources: backupSources, layout: jisLabels ? 'jis' : 'us', demo: transport === 'mock',
    edit: backupSources ? {apply: backupApply, removeLayer: edit.removeLayer, discard: discardAll, unsaved: () => ({keys: edit.changes, other: otherChanges, fromKeyboard: edit.fromKeyboard}), notify: () => { setAiNote(n => n + 1); runtime.reload(); }, maxLayerName: edit.limits.maxLayerNameBytes, moduleTypes: definition?.modules?.map(m => m.type)} : null});
  const applyAppearance = (a: unknown) => {
    const x = a as {look?: Parameters<typeof appearance.update>[0]; colors?: Parameters<typeof appearance.paint>[0]; balls?: Record<string, number>; pushes?: Record<string, boolean>};
    if (x.look) appearance.update(x.look);
    if (x.colors) appearance.paint(x.colors);
    const sizes = ballModule(definition)?.ballSizes ?? [];
    for (const [half, mm] of Object.entries(x.balls ?? {})) if (sizes.includes(mm)) setBallSize(snapshot.deviceName ?? '', half, mm);
    // Whether each half's vertical encoder can be pressed (モジュール).
    for (const [half, on] of Object.entries(x.pushes ?? {})) setEncoderPush(snapshot.deviceName ?? '', half, on);
    if (x.balls || x.pushes) setBallVersion(v => v + 1);
  };
  // Wide screens, editor below the keyboard: the page is one window tall and only the editor scrolls, so the
  // keyboard stays where it is while keys are picked and edited.
  const pinned = page === 'keymap' && panelDock === 'bottom' && wide && tall;
  // The editor's own switch for where it opens; narrow screens always have it below the keyboard.
  const dockSwitch = {value: panelDock, options: wide ? undefined : ['bottom', 'dialog'] as typeof dock[], onPick: (d: typeof dock) => { setDock(d); store('panel', d); }};
  // What is still being read, once the keymap is on the screen: until it ends, nothing that goes by the keymap (keys,
  // combos, modules) can be changed, nor anything saved.
  const waiting = !connected ? null
    : loadingRest ? t('ほかのレイヤーを読み込んでいます…')
    : reading ? t('キーマップを読み込んでいます…')
    : keymapUnread && !edit.error ? t('割り当てを読み込んでいます…（終わると変更できます）') : null;
  // Then what the drawing still lacks, in the order it is read: the drawing is not touched until it is as it stays.
  const unlocked = connected && status?.state === 'ready', {combo: comboClient, macro: macroClient, tapdance: tapdanceClient} = runtime.clients;
  const modulesWait = waiting ?? (hasSockets && !mods.known && !mods.error ? t('モジュールを読み込んでいます…') : null);
  const drawingWait = modulesWait
    ?? (unlocked && comboClient && combosOf !== comboClient ? t('コンボを読み込んでいます…')
      : unlocked && (macroClient || tapdanceClient) && namesOf !== runtime.clients ? t('マクロ・タップダンスを読み込んでいます…') : null);
  const unsavedAny = edit.unsaved || runtime.dirty.length > 0 || padChanges.count > 0 || moduleChanges.pending.length > 0 || moduleSettings.unsaved, busyAny = saving || !!waiting || keymapUnread || edit.busy || padChanges.busy || moduleChanges.busy || moduleSettings.busy;
  // Out of the way while there is nothing to save: only while something is unsaved, saving, or just saved.
  // In the header on every page, always (enabled only while something is unsaved).
  const saveBar = connected;

  // The update dialog first, in the same place as on the start screen: when the connected half reboots into its
  // bootloader, the app goes back to the start screen, and a dialog drawn elsewhere would be a new one that starts the
  // update a second time (two writers on one port).
  return (<>
    {updateOverlay}
    {aiNote > 0 && <AiNote key={aiNote} onClose={() => setAiNote(0)} />}
    <div className="flex min-h-full flex-col">
      <Header onHelp={() => openHelp(helpTopic(page))} appName={app.name} deviceName={snapshot.deviceName} known={!!matched} demo={transport === 'mock'}
        transport={transport === 'mock' ? null : transport} state={status?.state ?? null} statusText={statusText(status, false)}
        locked={!snapshot.demo && status?.state === 'locked'}
        battery={(() => { const c = definition?.halves.find(h => h.role === 'central')?.id ?? 'right', other = c === 'right' ? 'left' : 'right';
          const b: {left?: number; right?: number} = {}; if (battery[0] !== undefined) b[c as 'left' | 'right'] = battery[0];
          const peer = Object.entries(battery).find(([k]) => k !== '0'); if (peer) b[other] = peer[1]; return b; })()}
        unlock={(() => { const u = unlockKeys(edit.layers, edit.behaviors); return u.press === null ? null : {keys: snapshot.keys, ...u}; })()}
        onMenu={() => setMenuOpen(true)} notices={[...notices, ...moduleChanges.failed.map(m => ({id: `module-${m.slot.id}`, title: t`${m.slot.half === 'left' ? t('左側') : t('右側')}のモジュールを起動できませんでした`,
          body: t`保存されている「${moduleName(definition, m.savedType)}」が応答しません。付けているモジュールと設定が違うかもしれません。`, link: {label: t('モジュールのページを開く'), onClick: () => void setPage('module')}}))]} onReconnect={transport === 'mock' ? undefined : () => void reconnect()} onLeave={() => void leave()} onHome={() => void leave()} 
        tools={<><LayoutShiftStatus client={layoutShift} host={hostLayout} onState={setShiftNow} locked={hasLayoutShift && !snapshot.demo && status?.state === 'locked'} os={osUsed} onConnection={() => void setPage('connection')} />
          <HeaderTools zmk={notation === 'zmk'} onZmk={on => { const n = on ? 'zmk' : 'easy'; setNotation(n); store('notation', n); }}
          os={appearance.look.os} onOs={os => appearance.update({os})} /></>}
        save={saveBar ? <SaveBar changes={edit.changes} layerChanges={otherChanges}
              unsaved={unsavedAny} fromKeyboard={edit.fromKeyboard} busy={busyAny} saving={saving} justSaved={justSaved && !unsavedAny}
              onSave={once(() => pressed.current.save())} onDiscard={once(() => pressed.current.discard())}
              describe={c => { const p = keyPlace(snapshot.keys, c.position); return {
                where: easy ? t`レイヤー ${layerNo(c.layerId)} ・ ${p.half} ${p.row} 段目 ${p.col} 番目` : `layer ${layerNo(c.layerId)} ・ position ${c.position}`,
                before: label(c.before), after: label(c.after)}; }} /> : undefined} />
      {edit.error && <p className="bg-panel px-6 py-2 text-sm text-accent-text">{edit.error}</p>}
      {error && <p className="bg-panel px-6 py-2 text-sm text-accent-text">{error}</p>}

      {/* Each page comes in softly when it is opened. */}
      <div className="flex flex-1 items-stretch [&>main]:animate-page-in">
      <Nav page={page} onPage={p => { setPage(p); setSelected(null); setMenuOpen(false); setTrackpadSide(null); }} modules={!!definition?.slots.length} trackpad={trackpadThere} guide={definition?.links.guide} guideName={definition?.name} open={menuOpen} onClose={() => setMenuOpen(false)} />
      {page === 'backup' ? (
        <main className="flex min-w-0 flex-[999_1_640px] flex-col gap-5 px-4 pt-5 pb-8 sm:px-8 sm:pt-7">
          <BackupPage snapshot={shown} hidden={sockets?.hidden ?? noKeys} outside={outside} layer={layer} colors={appearance.colors} layout={jisLabels ? 'jis' : 'us'}
            sources={backupSources} apply={backupApply} onAppearance={applyAppearance} />
        </main>
      ) : page === 'appearance' ? (
        <main className="flex min-w-0 flex-[999_1_640px] flex-col gap-5 px-4 pt-5 pb-8 sm:px-8 sm:pt-7">
          <AppearancePage layoutShift={hasLayoutShift} snapshot={shown} hidden={sockets?.hidden ?? noKeys} tiles={tiles} outside={outside} palette={definition?.colors} look={appearance.look} onLook={appearance.update}
            colors={appearance.colors} onColors={appearance.paint} notation={notation} onNotation={n => { setNotation(n); store('notation', n); }}
            drawer={<DrawerSetting drawer={drawer} deviceName={snapshot.deviceName} onChange={() => setDrawerVersion(v => v + 1)} />}
            dock={dock} onDock={d => { setDock(d); store('panel', d); }} advance={advance} onAdvance={on => { setAdvance(on); store('advance', on ? 'on' : 'off'); }} />
        </main>
      ) : page === 'connection' ? (
        <main className="flex min-w-0 flex-[999_1_640px] flex-col gap-5 px-4 pt-5 pb-8 sm:px-8 sm:pt-7">
          <ConnectionPage ble={clientOf('ble')} halves={definition?.halves} demo={!!snapshot.demo} locked={status?.state === 'locked'}
            defaultLayer={clientOf('defaultLayer')} osDetection={clientOf('osDetection')} layoutShift={layoutShift} layers={snapshot.layers} runtime={runtime}
            radio={radio} deviceName={definition?.name ?? snapshot.deviceName} />
        </main>
      ) : page === 'device' ? (
        <main className="flex min-w-0 flex-[999_1_640px] flex-col gap-5 px-4 pt-5 pb-8 sm:px-8 sm:pt-7">
          <DevicePage info={clientOf('deviceInfo')} activity={clientOf('activity')} watchdog={clientOf('watchdog')} definition={definition} onBackup={() => setPage('backup')} demo={!!snapshot.demo} locked={status?.state === 'locked'} runtime={runtime}
            fw={live && !snapshot.demo ? (() => { const index = fwUpdateIndex(keyboard.current?.studio()), client = clientOf('customSettings'); return index !== undefined && client ? {client, index} : null; })() : null}
            fwRead={fwKb} unsaved={anyUnsaved} fwDemo={transport === 'mock'} fwBle={transport === 'ble'} drawing={halfDrawing} pro={pro}
            onUpdate={o => {
              if (snapshot.demo || transport === 'mock') {
                openUpdate({keyboard: definition?.name ?? snapshot.deviceName, drawing: o.drawing, folder: null, wipe: o.wipe, central: o.central, rebootCentral: async () => {}, demo: {tag: o.demoTag ?? '', self: demoSelfUpdate}});
                return;
              }
              const index = fwUpdateIndex(keyboard.current?.studio()), client = clientOf('customSettings');
              if (index === undefined || !client) return;
              const session = keyboard.current?.studio();
              // The firmware updates itself (no bootloader, no port to pick): over this connection, the other half through it.
              const self = session && fwKb?.features.includes(SELF_FEATURE) ? {call: fwSelfCall(session), relay: !!fwKb.central?.relay} : undefined;
              openUpdate({keyboard: definition?.name ?? snapshot.deviceName, drawing: o.drawing, folder: o.folder ?? null, product: o.product, files: o.files, wipe: o.wipe, central: o.central, appEnd: appEndOf(definition), self,
                // After a self-update: the versions over the port the connected half came back on.
                verify: port => (port ? readVersionsOverUsb(port) : Promise.reject(Error('no port'))),
                rebootCentral: wipe => requestBootloader(fwSettings(client, index), SOURCE_LOCAL, wipe)});
            }} />
        </main>
      ) : page === 'led' ? (
        <main className="flex min-w-0 flex-[999_1_640px] flex-col gap-5 px-4 pt-5 pb-8 sm:px-8 sm:pt-7">
          <LedPage runtime={runtime} locked={status?.state === 'locked'} layerNames={snapshot.layers.map(l => l.name)} />
        </main>
      ) : page === 'timing' ? (
        <main className="flex min-w-0 flex-[999_1_640px] flex-col gap-5 px-4 pt-5 pb-8 sm:px-8 sm:pt-7">
          <TimingPage runtime={runtime} demo={!!snapshot.demo} locked={status?.state === 'locked'} />
        </main>
      ) : page === 'combo' ? (
        // Tall and wide enough: one window high, and only what is under the tabs scrolls (as on キーマップ).
        <main className={`flex min-w-0 flex-[999_1_640px] flex-col gap-5 px-4 pt-5 sm:px-8 sm:pt-7 ${wide && tall ? 'h-[calc(100dvh-4rem)] overflow-hidden pb-0' : 'pb-8'}`}>
          <ComboPage waiting={waiting} pinned={wide && tall} snapshot={shown} hidden={sockets?.hidden ?? noKeys} layers={edit.layers} behaviors={edit.behaviors} notation={notation}
            runtime={runtime} demo={!!snapshot.demo} locked={status?.state === 'locked'} label={label} code={b => zmkCode(b, edit.behaviors, layerNo)} entries={entries} view={{tiles, colors: appearance.colors, outside, decorations: sockets?.decorations}}
            bindingAt={(l, p) => (edit.ready ? edit.bindingAt(l, p) : undefined)} applyKey={(l, p, b) => void edit.apply(l, p, b)} applyKeys={w => void edit.applyMany(w)} savedAt={(l, p) => edit.changes.find(c => c.layerId === l && c.position === p)?.before}
            open={comboOpen} onOpened={() => setComboOpen(null)} onTiming={() => setPage('timing')} />
        </main>
      ) : page === 'trackpad' && definition?.trackpads ? (
        null // below: kept open while other pages are shown
      ) : page === 'module' && definition ? (
        <main className="flex min-w-0 flex-[999_1_640px] flex-col gap-6 px-4 pt-5 pb-8 sm:px-8 sm:pt-7">
          <ModulePage waiting={modulesWait} definition={definition} device={snapshot.deviceName} sockets={[...mods.sockets].sort((a, b) => (a.slot.half === b.slot.half ? 0 : a.slot.half === 'left' ? -1 : 1))} known={mods.known} moduleError={mods.error}
            locked={status?.state === 'locked'} mc={moduleChanges} onBallChange={() => setBallVersion(v => v + 1)} onOpenKeymap={() => setPage('keymap')} />
        </main>
      ) : (
      <main className={`flex min-w-0 flex-[999_1_640px] flex-col gap-5 px-4 pt-5 sm:px-8 sm:pt-7 ${pinned ? 'h-[calc(100dvh-4rem)] overflow-y-auto pb-0' : 'pb-8'}`}>
        {/* Title, layers, tools and keyboard at the same places as on コンボ・マクロ (its Stage). */}
        {/* The title row is as tall as on コンボ・マクロ (PAGE_TITLE_ROW), so the keyboard sits at the same place. */}
        <div className={`${PAGE_TITLE_ROW} justify-between`}>
          <h1 className="text-[24px] leading-tight font-bold tracking-[-0.01em]">{t('キーマップ')}</h1>
          <PresetMenu sources={backupSources} apply={backupApply} onAppearance={applyAppearance} onManage={() => setPage('backup')} onError={setError} />
        </div>
        <section className="flex shrink-0 flex-col gap-5 surface rounded-lg border border-line bg-panel px-4 py-5 sm:px-7 sm:py-6">
          <div className="flex min-h-[34px] flex-wrap items-center gap-3">
            <LayerBar layers={snapshot.layers} current={layer} onSelect={i => { setLayer(i); setSelected(null); }}
              edit={edit.ready && status?.state === 'ready' ? {
                canAdd: edit.layers.length < edit.limits.maxLayers, maxName: edit.limits.maxLayerNameBytes, busy: edit.busy,
                uses: id => edit.layers.reduce((n, l) => n + l.bindings.filter(b => ['mo', 'tog', 'to', 'sl', 'lt'].includes(edit.behaviors.find(x => x.id === b.behaviorId)?.alias ?? '') && b.param1 === id).length, 0),
                onAdd: () => { void edit.addLayer().then(() => setLayer(edit.layers.length)); }, onRename: (id, name) => void edit.renameLayer(id, name),
                onMove: (from, to) => void edit.moveLayer(from, to), onRemove: i => void edit.removeLayer(i),
              } : undefined} />
          </div>
          <div className={EDIT_KEYBOARD_AREA}>
            <Waiting text={drawingWait}>
            <KeymapView snapshot={shown} layer={layer} hidden={sockets?.hidden ?? noKeys} decorations={sockets?.decorations} selected={selected} onSelect={select}
              tiles={tiles} selectedTile={moduleOpen} onTile={openModule} colors={appearance.colors} outside={outside}
              kinds={kinds} combos={comboList.filter(c => c.enabled && (!c.layerMask || (c.layerMask >>> layerId) & 1)).map(c => ({keys: c.keys, label: keyLabelOf(c.binding), full: `${c.keys.map(keyText).join(' ＋ ')} → ${label(c.binding)}`}))} />
            </Waiting>
          </div>
          {/* A firmware that converts US -> JIS: the drawing stays US (it is what comes out); say so, and warn when this
              computer's layout does not match what the keyboard converts for. */}
          {jisNow !== null && (hostLayout && (hostLayout === 'jis') !== jisNow
            ? <p className="rounded-md border border-dashed border-[#D9930D] px-3 py-2 text-[13px] leading-relaxed">{layoutMismatchText(hostLayout, jisNow)}</p>
            : jisNow && <p className="text-help text-muted"><span className="font-medium text-state-on">JIS</span>{hostLayout
              ? t('：JIS 設定の PC 向けに変換して送っています。図の文字のとおりに入力されます。')
              // The browser cannot tell this computer's layout (Brave and others hide it): say what to check.
              : t('：JIS 設定の PC 向けに変換して送っています。PC の入力が JIS の設定なら、図の文字のとおりに入力されます。PC が US の設定だと、@ が [ になるなど、記号が図と違う文字で出ます。')}</p>)}
          {/* Legend and the trial input, on one line. */}
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line pt-2.5 text-help text-muted">
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span><span className="font-medium" style={{color: 'var(--hold-text)'}}>{(n => n ? t`${n}字` : t('この色の字'))(legendName(legendOf(appearance.look, 'hold')))}</span>{easy ? t('：長押ししたとき') : t('：hold')}</span>
              {<span className="flex items-center gap-1.5"><span className="rounded border-2 border-[var(--combo-text)] px-1 text-[11px] font-bold text-[var(--combo-text)]">(</span>{t('コンボ')}</span>}
              {(['macro', 'tapdance'] as const).map(k => <span key={k} className="flex items-center gap-1.5"><span className="font-bold" style={{color: KIND_COLOR[k]}}>{KIND_MARK[k]}</span>{k === 'macro' ? t('マクロ') : t('タップダンス')}</span>)}
              {outside.size > 0 && <span className="flex items-center gap-1.5"><span className="inline-block h-[14px] w-[7px] rounded-sm border-2" style={{borderColor: OUTSIDE_COLOR}} />{t('側面のタッチ')}</span>}
            </span>
            <input aria-label={t('試し打ち')} placeholder={t('試し打ち：ここに打って確かめる')} className="w-60 rounded-md border border-line bg-ground px-3 py-1.5 text-[13px] text-text" />
          </div>
        </section>

        {/* The editor (and a module's panel): below the keyboard; on wide screens it scrolls by itself. */}
        <div className={`flex flex-col gap-4 ${pinned ? 'min-h-[240px] flex-1 overflow-y-auto pb-6' : ''}`}>
          {openSocket && (
            <section className="flex flex-col gap-4 surface rounded-lg border border-line bg-panel px-4 py-5 sm:px-7 sm:py-6">
              <ModulePanel slot={openSocket.slot} type={openSocket.type!} device={snapshot.deviceName ?? ''} key={`${openSocket.slot.id}:${ballVersion}`} typeName={moduleName(definition, openSocket.type)}
                layer={{index: layer, id: layerId, name: snapshot.layers[layer]?.name ?? ''}} layers={edit.layers} behaviors={edit.behaviors} notation={notation}
                locked={status?.state === 'locked'} demo={!!snapshot.demo}
                bindingAt={p => (edit.ready ? edit.bindingAt(layerId, p) : undefined)} applyKey={(p, b) => void edit.apply(layerId, p, b)} codeOf={b => zmkCode(b, edit.behaviors, layerNo)}
                encoder={encoderClient} pointer={pointerClient} ms={moduleSettings} features={fwFeatures} onClose={() => setModuleOpen(null)}
                straighten={straighten} paw={paw} pawSource={openSocket.slot.half === (definition?.halves.find(h => h.role === 'central')?.id ?? 'right') ? 0 : 1} stage={runtime.stage} pending={runtime.pending} version={runtime.version}
                ballSizes={ballModule(definition)?.ballSizes ?? []} ballMm={ballSize(definition, snapshot.deviceName ?? '', openSocket.slot.half)}
                onBallSize={mm => { setBallSize(snapshot.deviceName ?? '', openSocket.slot.half, mm); setBallVersion(v => v + 1); }} />
            </section>
          )}
          {panelDock === 'bottom' && selected !== null && (
            // One window high (below the header), so the role list and the detail each reach the bottom of the window.
            <section className={`flex flex-col gap-4 surface rounded-lg border border-line bg-panel px-4 py-5 sm:px-7 sm:py-6 ${editorProps && canEdit ? 'sm:h-[calc(100dvh-6rem)] sm:min-h-[360px]' : ''}`}>
              {editorProps && canEdit ? <KeyEditor key={`${layer}-${selected}`} {...editorProps} dock={dockSwitch} fill />
                : <Notice text={notice ?? ''} onClose={() => setSelected(null)} />}
            </section>
          )}
          {pinned && selected === null && !openSocket && (
            <p className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
              {t('キーを押して選ぶと、ここで割り当てを変えられます（PC のキーボードで打っても割り当てられます。Esc で選択を解除）。')}
            </p>
          )}
        </div>
      </main>
      )}
      {definition?.trackpads && trackpadOpen && (
        // One window high: the trackpad page (an iframe) fills it down to the same bottom margin as キーマップ.
        <main className={`h-[calc(100dvh-4rem)] min-w-0 flex-[999_1_640px] flex-col gap-4 overflow-y-auto px-4 pt-5 sm:px-8 sm:pt-7 ${page === 'trackpad' ? 'flex' : 'hidden'}`}>
          <h1 className="text-[24px] leading-tight font-bold tracking-[-0.01em]">{t('トラックパッド')}</h1>
          {status?.state === 'locked' && transport !== 'mock' && <p className="text-sm text-muted">{t('トラックパッドの設定を変えるには、キーボード側で Studio のロックを解除してください。')}</p>}
          <div className={status?.state === 'locked' && transport !== 'mock' ? 'hidden' : 'flex min-h-0 flex-1 flex-col'}>
            <TrackpadPanel session={studio} demo={transport === 'mock'} side={trackpadSide} central={definition.halves.find(h => h.role === 'central')?.id === 'left' ? 'left' : 'right'}
              names={{central: t(definition.halves.find(h => h.role === 'central')?.label ?? ''), peripheral: t(definition.halves.find(h => h.role !== 'central')?.label ?? '')}}
              onChanges={setPadChanges} handle={pad} />
          </div>
        </main>
      )}
      </div>

      {page === 'keymap' && panelDock !== 'bottom' && selected !== null && (
        <FloatingPanel mode={panelDock} onClose={() => setSelected(null)}>
          {(width: number) => editorProps && canEdit ? <KeyEditor key={`${layer}-${selected}`} {...editorProps} compact={panelDock === 'float' && width < 600} dock={dockSwitch} />
            : <Notice text={notice ?? ''} onClose={() => setSelected(null)} />}
        </FloatingPanel>
      )}

      {timing.panel}
    </div></>
  );
}

const noKeys = new Set<number>();

/** Whether a media query matches, following resizes (default: at least 1024px wide, Tailwind's lg). */
function useMedia(query = '(min-width: 1024px)') {
  const [wide, setWide] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query), on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return wide;
}


/** Left menu of the screen design. Items not built yet are shown but cannot be opened. */
const menu: {id: Page | string; icon: string; label: string}[] = [
  {id: 'keymap', icon: '⌨', label: t('キーマップ')}, {id: 'combo', icon: '⧉', label: t('コンボ・マクロ')}, {id: 'timing', icon: '⏱', label: t('判定時間')},
  {id: 'module', icon: '◎', label: t('モジュール')}, {id: 'trackpad', icon: '▭', label: t('トラックパッド')}, {id: 'connection', icon: '⇄', label: t('接続')}, {id: 'device', icon: '⏻', label: t('本体')}, {id: 'led', icon: '◐', label: 'LED'},
  {id: 'backup', icon: '⤓', label: t('バックアップ')},
  // Rarely changed: kept apart at the bottom of the menu.
  {id: 'appearance', icon: '⚙', label: t('設定')},
];
/**
 * The menu: a column beside the page on wide screens; on narrower ones (below 1024px) it is hidden and
 * slides in over the page from the header's menu button, like most apps.
 */
function Nav({page, onPage, modules, trackpad, guide, guideName, open, onClose}: {page: Page; onPage: (p: Page) => void; modules: boolean; trackpad: boolean; guide?: string; guideName?: string; open: boolean; onClose: () => void}) {
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [open, onClose]);
  return (
    <>
    {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={onClose} aria-hidden="true" />}
    {/* Wide screens: sticky, one window tall (minus the header), so it stays in place while the page scrolls. */}
    <nav aria-label={t('メニュー')} className={`${open ? 'flex' : 'hidden'} fixed inset-y-0 left-0 z-40 w-[240px] shadow-xl lg:sticky lg:top-16 lg:z-auto lg:flex lg:h-[calc(100dvh-4rem)] lg:w-auto lg:max-w-[220px] lg:flex-[1_1_200px] lg:self-start lg:overflow-y-auto lg:shadow-none flex-col gap-1 border-r border-line bg-panel px-3 py-5`}>
      {menu.map(m => {
        if (m.id === 'trackpad' && !trackpad) return null; // only keyboards with a trackpad
        const ready = ['keymap', 'combo', 'timing', 'connection', 'device', 'led', 'appearance', 'backup'].includes(m.id) || (m.id === 'module' && modules) || (m.id === 'trackpad' && trackpad);
        return (
          <Fragment key={m.id}>
          {/* The keyboard's guide (keyboard.json links.guide: building and using the hardware), at the bottom with
              設定. Named after the keyboard, not 使い方, which is this app's own help (the header's ?). */}
          {m.id === 'appearance' && guide && (
            <a href={guide} target="_blank" rel="noreferrer" className="mt-auto flex items-center gap-3 rounded-md px-3.5 py-2.5 text-sm text-muted hover:text-text">
              <span className="w-[18px] text-center text-[15px]">▤</span>{t`${guideName || t('キーボード')} の使い方`}<ExternalIcon className="ml-auto" />
            </a>
          )}
          <button disabled={!ready} aria-label={ready ? undefined : t`${m.label}（${m.id === 'module' ? t('この機種にはありません') : t('準備中')}）`} onClick={() => onPage(m.id as Page)}
            className={`flex items-center gap-3 rounded-md px-3.5 py-2.5 text-left text-sm disabled:opacity-40 ${m.id === 'appearance' && !guide ? 'mt-auto' : ''} ${page === m.id ? 'bg-text text-ground' : 'text-muted hover:text-text'}`}>
            <span className="w-[18px] text-center text-[15px]">{m.icon}</span>{m.label}
          </button>
          </Fragment>
        );
      })}
    </nav>
    </>
  );
}

/**
 * Key labels follow a keymap-drawer config.yaml (parse_config): one the user loaded for this keyboard,
 * else the one bundled with its definition. Kept in this browser only.
 */
const drawerKey = (deviceName: string) => `drawer-config:${deviceName}`;
function drawerFor(deviceName: string, definition?: KeyboardDefinition) {
  let custom: {name: string; source: string} | null = null;
  try { const v = localStorage.getItem(drawerKey(deviceName)); custom = v ? JSON.parse(v) : null; } catch { /* none */ }
  const source = custom?.source ?? definition?.drawer;
  if (!source) return {rules: [], label: t('なし'), custom: false, warnings: [] as string[]};
  try {
    const {rules, warnings} = importDrawerConfig(source, {allowEmpty: true});
    return {rules, label: custom ? custom.name : t`${definition?.name ?? ''} 同梱の config.yaml`, custom: !!custom, warnings};
  } catch (e) {
    return {rules: [], label: t`${custom?.name ?? 'config.yaml'}（読み込めません：${(e as Error).message}）`, custom: !!custom, warnings: []};
  }
}

function DrawerSetting({drawer, deviceName, onChange}: {drawer: ReturnType<typeof drawerFor>; deviceName: string; onChange: () => void}) {
  const [message, setMessage] = useState('');
  const load = async (file: File) => {
    const source = await file.text();
    try { importDrawerConfig(source, {allowEmpty: true}); } catch (e) { setMessage(t`読み込めませんでした：${(e as Error).message}`); return; }
    try { localStorage.setItem(drawerKey(deviceName), JSON.stringify({name: file.name, source})); setMessage(''); } catch { setMessage(t('ブラウザに保存できませんでした（保存領域）')); }
    onChange();
  };
  const reset = () => { try { localStorage.removeItem(drawerKey(deviceName)); } catch { /* none */ } onChange(); };
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="text-text" title={drawer.warnings.join('\n')}>{t`keymap-drawer の設定（${drawer.label}）`}{drawer.warnings.length ? t`・読めない行 ${drawer.warnings.length}` : ''}</span>
      <label className="cursor-pointer rounded border border-line px-2 py-1 hover:border-text">
        {t('ファイルを読み込む')}<input type="file" accept=".yaml,.yml" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ''; }} />
      </label>
      {drawer.custom && <button className="rounded border border-line px-2 py-1 hover:border-text" onClick={reset}>{t('同梱に戻す')}</button>}
      {message && <span className="text-accent-text">{message}</span>}
    </span>
  );
}


/** `?debug`: how long each connection step takes, from the button press (on screen and in the console). */
function useTiming() {
  const on = useMemo(() => new URLSearchParams(location.search).has('debug'), []);
  const [rows, setRows] = useState<string[]>([]);
  const t0 = useRef(0), last = useRef(0);
  const log = useCallback((e: Diagnostic) => {
    if (!on || !t0.current || e.action === 'rpc-start') return;
    const now = performance.now(), row = `+${Math.round(now - t0.current)} ms（${Math.round(now - last.current)}）${e.message}${e.request ? ` ${e.request}` : ''}${e.elapsedMs !== undefined ? ` ${e.elapsedMs} ms` : ''}`;
    last.current = now; console.info('[timing]', row); setRows(r => [...r, row]);
  }, [on]);
  // Folded to one line by default (it stays over the page); × hides it until the next connection.
  const [open, setOpen] = useState(false), [hidden, setHidden] = useState(false);
  const start = useCallback((kind: string) => { t0.current = last.current = performance.now(); setRows([t`0 ms ${kind} ボタン`]); setHidden(false); }, []);
  const panel = on && rows.length && !hidden ? (
    <div className="fixed bottom-4 left-4 z-30 max-w-[calc(100%-32px)] rounded border border-line bg-panel text-[11px] shadow-lg">
      <div className="flex items-center gap-3 px-3 py-1.5">
        <button onClick={() => setOpen(o => !o)} className="flex-1 truncate text-left">{open ? '▾' : '▸'} {rows[rows.length - 1]}</button>
        <button onClick={() => void navigator.clipboard?.writeText(rows.join('\n'))} className="text-muted hover:text-text">{t('コピー')}</button>
        <button onClick={() => setHidden(true)} aria-label={t('閉じる')} className="text-muted hover:text-text">×</button>
      </div>
      {open && <pre className="max-h-[50vh] overflow-y-auto border-t border-line px-3 py-2 leading-relaxed">{rows.join('\n')}</pre>}
    </div>
  ) : null;
  return {log, start, panel};
}


/** 「AI が変更しました」: what the AI changed last (it waits for 「キーボードに保存」 like any change). */
// Floating at the top right, by the save button, so it is seen without moving the page; it pops in again for each change.
// What changed is in the save button's 「変更を見る」 (several changes asked at once are all there).
function AiNote({onClose}: {onClose: () => void}) {
  return <div role="status" className="ai-note fixed top-[72px] right-4 z-40 flex animate-pop-in items-center gap-2.5 rounded-xl py-2.5 pr-2 pl-3 text-sm shadow-[0_12px_32px_rgba(0,0,0,.22)]">
    <span className="chip chip-info font-bold">AI</span>
    <span className="font-bold">{t('AI が変更しました')}</span>
    <Info label={t('AI が変更しました')}>{t('まだ保存していません。右上の「キーボードに保存」で保存、そのメニューの「変更を見る」で中身を確かめ、「破棄」で元に戻せます。')}</Info>
    <button onClick={onClose} aria-label={t('閉じる')} className="flex size-7 items-center justify-center rounded-md text-muted hover:bg-ground hover:text-text">×</button>
  </div>;
}

function Notice({text, onClose}: {text: string; onClose: () => void}) {
  return <div className="flex items-start justify-between gap-3 text-sm text-muted"><span>{text}</span><button onClick={onClose} aria-label={t('閉じる')}>×</button></div>;
}

function statusText(status: Status | null, demo: boolean) {
  if (demo) return t('キーボードにはつないでいません');
  if (!status) return '';
  if (status.state === 'locked') return t('ロック中（変更にはキーボード側で Studio の解除が必要です）');
  if (status.state === 'ready') return t('接続中');
  return status.message ?? status.state;
}

const lastKey = 'last-keyboard';
const lastKeyboard = () => { try { return localStorage.getItem(lastKey); } catch { return null; } };

/** 入り口 (screen design): one card per keyboard in src/keyboards/ with its connection buttons, then the demo and links. */
function Start({onConnect, onDemo, error, lost, connecting, transport, theme, onTheme}: {
  onConnect: (entry: Entry, kind: Transport | 'mock') => void; onDemo: (entry: Entry) => void; error: string; lost: boolean;
  /** Connecting: the card it was started from, and whether the keymap is being read already. */
  connecting: {id?: string; reading: boolean} | null;
  /** How the last connection was tried (for the USB hint under an error). */
  transport: Transport | 'mock' | null;
  theme: Appearance['theme']; onTheme: (theme: Appearance['theme']) => void;
}) {
  const last = lastKeyboard();
  const unsupported = !support.usb && !support.ble;
  const button = (primary: boolean) => `min-w-[140px] flex-1 whitespace-nowrap rounded-md px-3 py-3 text-sm font-medium disabled:opacity-40 ${primary ? 'bg-text text-ground' : 'border border-text bg-panel'}`;
  return (
    <div className="flex min-h-full flex-col">
      <header className="flex h-16 items-center border-b border-line bg-panel px-8">
        <span className="flex items-center gap-3">
          {/* The same picture as the browser tab's icon (public/favicon.svg), so a fork changes both at once. */}
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={28} height={28} className="size-7" />
          <span className="text-[17px] font-bold">{app.name}</span>
        </span>
        <span className="ml-auto flex items-center gap-2">
          <HelpButton />
          <ThemeButton theme={theme} onTheme={onTheme} />
          <LangSwitch />
        </span>
      </header>
      <main className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col gap-10 px-8 pt-[72px] pb-14">
        {/* What the app is (app.config.json: catch, lead), then the keyboards to pick from. */}
        <div className="flex flex-col gap-3">
          <h1 className="text-[32px] leading-tight font-bold">{t(app.catch ?? '')}</h1>
          {app.lead && <p className="text-[15px] leading-relaxed text-muted">{t(app.lead)}</p>}
        </div>
        {unsupported && <p className="rounded border border-line bg-panel p-3 text-sm">{t('このブラウザはキーボードとの接続（Web Serial・Web Bluetooth）に対応していません。Chrome か Edge で開いてください。')}</p>}
        <div className="flex flex-col gap-5">
        <h2 className="text-[17px] font-bold">{t('キーボードを選ぶ')}</h2>
        <div className="grid items-start gap-6 [grid-template-columns:repeat(auto-fit,minmax(300px,1fr))]">
          {definitions.map(d => (
            <section key={d.id} className="flex flex-col gap-5 surface rounded-lg border border-line bg-panel p-7">
              <div className="flex h-[120px] items-center justify-center rounded-md bg-ground" aria-hidden="true">
                {/* The keyboard's own picture if it has one, else the drawing from its layout. */}
                {d.imageUrl ? <img src={d.imageUrl} alt="" className="max-h-[88px] max-w-full" /> : <KeyboardPicture definition={d} />}
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xl font-bold">{d.name}</h2>
                  {last === d.id && <span className="chip chip-ok">{t('前回つないだキーボード')}</span>}
                </div>
                {d.card?.catch && <p className="text-sm font-medium">{t(d.card.catch)}</p>}
                <p className="text-help text-muted">{t(d.card?.note ?? '')}</p>
              </div>
              {/* While connecting, what is going on takes the buttons' place (they keep their room, so nothing moves). */}
              <div className="relative">
              {connecting?.id === d.id && (
                <div className="absolute inset-0 flex items-center justify-center rounded-md border border-line bg-ground px-3">
                  <Loading className="text-sm">{connecting.reading ? t('キーマップを読み込んでいます…') : t('キーボードに接続しています…')}</Loading>
                </div>
              )}
              <div className={`flex flex-wrap gap-2.5 ${connecting?.id === d.id ? 'invisible' : ''}`}>
                <button disabled={!support.ble || !!connecting} onClick={() => onConnect(d, 'ble')} className={button(true)}>{t('BLE でつなぐ')}</button>
                <button disabled={!support.usb || !!connecting} onClick={() => onConnect(d, 'usb')} className={button(false)}>{t('USB でつなぐ')}</button>
              </div>
              </div>
              <div className="-mx-3 flex flex-col gap-1 border-t border-line pt-3">
                {/* Each keyboard's own demo (its keymap and modules), without a keyboard. */}
                <button disabled={!!connecting} onClick={() => onDemo(d)}
                  className="group flex items-center justify-between gap-3 rounded-md px-3 py-2.5 text-left hover:bg-ground disabled:opacity-40">
                  <span className="flex flex-col gap-0.5">
                    <span className="text-[13px] font-medium">{t('キーボードなしで試す')}</span>
                    <span className="text-help leading-relaxed text-muted">{t('見本のキーボードで、すべての画面を試せます。保存しても何も書き込みません。')}</span>
                  </span>
                  <span aria-hidden="true" className="text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-text">→</span>
                </button>
              {d.unlock && d.layout && (
                <details className="group/unlock px-3 text-[13px]">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-2 text-muted hover:text-text [&::-webkit-details-marker]:hidden">
                    {t('BLE でつなぐ前に、キーボードでロックを解除します')}
                    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className="flex-none transition-transform group-open/unlock:rotate-180"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </summary>
                  <div className="flex flex-col gap-2 pt-2.5">
                    <span className="leading-[1.8]">{d.unlock.hold.length ? <>{t('黒い枠のキーを押したまま、')}<br />{t('赤いキーを 1 回押してから、「BLE でつなぐ」を押してください。')}</> : t('赤いキーを 1 回押してから、「BLE でつなぐ」を押してください。')}</span>
                    <UnlockMap keys={d.layout} hold={d.unlock.hold} press={d.unlock.press} />
                    <span className="text-help leading-relaxed text-muted">{t('ロックを解除しないと、接続の一覧にキーボードが出ません。USB では解除しなくてもつながります。')}</span>
                  </div>
                </details>
              )}
              </div>
            </section>
          ))}
        </div>
        </div>
        {(error || lost) && (
          <div className="flex flex-col gap-1">
            <p className="text-sm text-accent-text">{error ? <>{t('接続できませんでした：')}{error}</> : t('キーボードとの接続が切れました。')}</p>
            {/* ZMK over USB can show two serial ports with the same name; only one answers Studio (the other times out). */}
            {error && transport === 'usb' && <p className="text-help leading-relaxed text-muted">{t('USB では、同じ名前のポートが 2 つ出ることがあります。つながらないときは、もう 1 つのほうを選んでください。')}</p>}
            {/* Another app on the keyboard (Chirakey…) is the usual cause: over USB the port is taken, over BLE the answers mix. */}
            <p className="text-help leading-relaxed text-muted">{t('Chirakey など、ほかのアプリがキーボードとつながっていると、つなげなかったり途中で切れたりすることがあります。')}<br />{t('ほかのアプリを切断してから、もう一度つないでください。Chirakey の場合は、「設定」の「Chirakey との連携」をオンにすると、自動で受け渡せます。')}</p>
          </div>
        )}
        <SiteFooter />
      </main>
    </div>
  );
}

/** The theme, one button going round ライト → ダーク → OS に合わせる (the same setting as 設定 → テーマ). */
function ThemeButton({theme, onTheme}: {theme: Appearance['theme']; onTheme: (theme: Appearance['theme']) => void}) {
  const next = {light: 'dark', dark: 'os', os: 'light'} as const;
  const name = {light: t('ライト'), dark: t('ダーク'), os: t('OS に合わせる')}[theme];
  return (
    <Tip label={t`テーマ：${name}`}>
      <button aria-label={t`テーマ：${name}`} onClick={() => onTheme(next[theme])}
        className="flex size-8 items-center justify-center rounded-md text-muted hover:bg-ground hover:text-text">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {theme === 'light' ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>
            : theme === 'dark' ? <path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" />
              : <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>}
        </svg>
      </button>
    </Tip>
  );
}

/** 日本語 / English. Switching reloads the page so every label follows. */
function LangSwitch({className = ''}: {className?: string}) {
  return (
    <div aria-label={t('言語')} className={`flex overflow-hidden rounded-md border border-line text-xs ${className}`}>
      {(['ja', 'en'] as const).map(l => (
        <button key={l} onClick={() => l !== lang && setLang(l)} className={`px-3 py-[7px] ${l === lang ? 'bg-text text-ground' : 'bg-panel'}`}>{l === 'ja' ? '日本語' : 'English'}</button>
      ))}
    </div>
  );
}
