import {Fragment, useCallback, useEffect, useState, type ReactNode} from 'react';
import {Pick} from './ui/select';
import type {SettingsClient} from '@4mplelab/keebline-zmk';
import type {KeyboardDefinition} from '../lib/definitions';
import {
  forgetSplit, isOutdated, latestRelease, versionOf, nameProfile, readActivity, readBuild, readPriority, readProfiles, readSplit, switchProfile, unpairProfile,
  writeActivity, writePriority, type Activity, type BuildInfo, type Profile, type Release,
} from '../lib/device';
import {t} from '../lib/i18n';
import {useAsk} from './Dialog';
import {Info} from './ui/info';
import type {Runtime} from '../lib/use-runtime';
import {Switch} from './ui/switch';
import {JIS_MAP, SWAP_MAP, has, layoutShiftChanged, readLayoutShift, setEndpointLayoutShift, swapLabel, swapPairs, withMap, type LayoutShiftEndpoint, type LayoutShiftState} from '../lib/layout-shift';
import {WatchdogCard} from './WatchdogCard';

interface Common {demo: boolean; locked: boolean}
const blockedText = (p: Common) => (p.demo ? t('デモでは使えません。キーボードにつなぐと表示します。') : p.locked ? t('変えるには、キーボード側で Studio のロックを解除してください。') : null);

/*
 * Per connection (USB, BLE profiles), with zmk-feature-default-layer and zmk-feature-os-detection (as DYA Studio
 * has them): the host OS (detected, or set by hand for a BLE profile) and the layer turned on when the keyboard
 * switches to it (a Windows layer for the office PC, say), or the layer of its OS. Layer values are order numbers
 * (-1: leave the layers as they are, -2: the layer of the connection's OS), so moving layers changes which it is.
 */
type Endpoint = {index: number; isUsb: boolean; bleProfileIndex: number; value: number};
type LayerState = {endpoints: Endpoint[]; osLayers: {os: number; value: number}[]; active: number; count: number; byOs: boolean};
type OsProfile = {index: number; detected: number; override: number; effective: number};
type OsState = {usb: {connected: boolean; detected: number}; profiles: OsProfile[]};
/** default-layer numbers OSes 0 unknown … 5 Android; os-detection's protocol 1 unknown … 6 Android (0: auto). */
const LAYER_OSES: [number, string][] = [[1, 'Windows'], [2, 'macOS'], [3, 'Linux'], [4, 'iOS'], [5, 'Android'], [0, '']];
const detectedName = (n: number) => ['', t('不明'), 'Windows', 'macOS', 'Linux', 'iOS', 'Android'][n] ?? '';

/**
 * The per-connection settings (layer, OS, US/JIS and the Ctrl swap) and the layer of each OS. A change is shown at
 * once and kept by the app (runtime.stage) until 「キーボードに保存」 writes it, like every other setting.
 */
function useConnectionExtras(layer: SettingsClient | null, os: SettingsClient | null, shift: SettingsClient | null, off: boolean, runtime: Runtime) {
  const [layers, setLayers] = useState<LayerState | null>(null);
  const [shifts, setShifts] = useState<LayoutShiftState | null>(null);
  const [oses, setOses] = useState<OsState | null>(null);
  const [error, setError] = useState('');
  const pend = (key: string) => runtime.pending('connection', key) as number | undefined;
  // What the keyboard has, with the changes not saved yet on top.
  const takeLayers = (v: any) => setLayers({endpoints: (v.endpoints ?? []).map((e: Endpoint) => ({...e, value: pend(`layer:${e.index}`) ?? e.value})),
    osLayers: (v.osLayers ?? []).map((o: {os: number; value: number}) => ({...o, value: pend(`oslayer:${o.os}`) ?? o.value})), active: v.activeEndpointIndex, count: v.layerCount, byOs: !!v.osDetectionAvailable});
  const takeOses = (v: any) => setOses({usb: {connected: !!v.usb?.connected, detected: v.usb?.detected ?? 0},
    profiles: (v.bleProfiles ?? []).map((o: OsProfile) => ({...o, override: pend(`os:${o.index}`) ?? o.override}))});
  const takeShifts = (v: LayoutShiftState) => setShifts({...v, endpoints: v.endpoints.map(e => ({...e, mask: pend(`shift:${e.index}`) ?? e.mask}))});
  const fail = (e: unknown) => setError((e as Error).message);
  useEffect(() => {
    if (off) return;
    if (layer) layer.call({getState: {}}).then(r => takeLayers(r.value), fail);
    if (os) os.call({getState: {}}).then(r => takeOses(r.value), fail);
    if (shift) readLayoutShift(shift).then(takeShifts, fail);
  }, [layer, os, shift, off, runtime.version]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    layers, oses, shifts, error,
    // US/JIS and the Ctrl swap of a connection (applied at once by the keyboard when it is the one in use, on save).
    setShift: (e: LayoutShiftEndpoint, map: string, on: boolean) => {
      if (!shift || !shifts) return;
      const mask = withMap(shifts, e.mask, map, on);
      setShifts({...shifts, endpoints: shifts.endpoints.map(x => (x.index === e.index ? {...x, mask} : x))});
      runtime.stage('connection', `shift:${e.index}`, e.mask, mask, () => setEndpointLayoutShift(shift, e.index, mask).then(layoutShiftChanged));
    },
    setEndpoint: (index: number, value: number) => {
      const before = layers?.endpoints.find(x => x.index === index)?.value;
      setLayers(l => l && {...l, endpoints: l.endpoints.map(x => (x.index === index ? {...x, value} : x))});
      runtime.stage('connection', `layer:${index}`, before, value, () => layer!.call({setEndpointLayer: {endpointIndex: index, value}}));
    },
    setOsLayer: (o: number, value: number) => {
      const before = layers?.osLayers.find((x: {os: number; value: number}) => x.os === o)?.value;
      setLayers(l => l && {...l, osLayers: l.osLayers.map((x: {os: number; value: number}) => (x.os === o ? {...x, value} : x))});
      runtime.stage('connection', `oslayer:${o}`, before, value, () => layer!.call({setOsLayer: {os: o, value}}));
    },
    // A profile's OS by hand (0: detect it).
    setOverride: (profile: number, value: number) => {
      const before = oses?.profiles.find(x => x.index === profile)?.override ?? 0;
      setOses(o => o && {...o, profiles: o.profiles.map(x => (x.index === profile ? {...x, override: value} : x))});
      runtime.stage('connection', `os:${profile}`, before, value, () => os!.call({setBleOverride: {profileIndex: profile, os: value}}));
    },
    /**
     * A BLE profile back to the defaults (layer: 切り替えない, OS: detect, US, no Ctrl swap), when it is unpaired: the
     * next device registered there starts fresh. The keyboard keeps them per profile number, not per device.
     */
    resetProfile: async (profile: number) => {
      const endpoint = layers?.endpoints.find(e => !e.isUsb && e.bleProfileIndex === profile);
      const shiftEndpoint = shifts?.endpoints.find(e => !e.isUsb && e.bleProfileIndex === profile);
      // Changes not saved yet for this number are of the device just unpaired: dropped, not written later.
      if (endpoint) runtime.unstage('connection', `layer:${endpoint.index}`);
      if (shiftEndpoint) runtime.unstage('connection', `shift:${shiftEndpoint.index}`);
      runtime.unstage('connection', `os:${profile}`);
      runtime.unstage('connection', `name:${profile}`);
      try {
        if (layer && endpoint) await layer.call({setEndpointLayer: {endpointIndex: endpoint.index, value: -1}});
        if (os) await os.call({setBleOverride: {profileIndex: profile, os: 0}});
        if (shift && shiftEndpoint) { takeShifts(await setEndpointLayoutShift(shift, shiftEndpoint.index, 0)); layoutShiftChanged(); }
        if (os) takeOses((await os.call({getState: {}})).value);
        if (layer) takeLayers((await layer.call({getState: {}})).value);
        setError('');
      } catch (e) { fail(e); }
    },
  };
}


/**
 * The OS and layer of one connection, under its row: label / field pairs in fixed columns, so they line up from
 * row to row (side by side on wide screens, one under the other on narrow ones).
 */
function ConnectionExtras({x, endpoint, profile, layers, usbOs, names, shift}: {
  x: ReturnType<typeof useConnectionExtras>; endpoint?: Endpoint; profile?: OsProfile; layers: LayerState | null; usbOs?: number; names: {name: string}[];
  /** This connection's US/JIS and Ctrl swap (zmk-feature-endpoint-layout-shift), when the firmware has it. */
  shift?: LayoutShiftEndpoint;
}) {
  const os = profile ?? null;
  // The host's OS (os-detection numbers), for naming the keys the swap changes (Cmd on a Mac, Win on Windows).
  const hostOs = profile ? profile.effective : usbOs;
  const shifts = x.shifts;
  return (
    <div className="col-span-full grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-[13px] sm:col-start-2 sm:grid-cols-[auto_10rem_auto_minmax(12rem,max-content)] sm:justify-start sm:gap-x-3">
      <span className="text-muted">{t('OS')}</span>
      {os ? (
        <Pick label={t('OS')} value={os.override || 0} onPick={v => void x.setOverride(os.index, v)} className="w-full"
          options={[[0, os.detected > 1 ? t`自動（${detectedName(os.detected)}）` : t('自動')], ...[2, 3, 4, 5, 6].map(n => [n, detectedName(n)] as const)]} />
      ) : <span className="px-2">{usbOs !== undefined && usbOs > 1 ? t`${detectedName(usbOs)}（自動）` : t('つないだときに判定')}</span>}
      {endpoint && layers ? <>
        <span className="text-muted sm:pl-3">{t('レイヤー')}</span>
        <Pick label={t('レイヤー')} value={endpoint.value < -2 ? -1 : endpoint.value} onPick={v => void x.setEndpoint(endpoint.index, v)} className="w-full"
          options={[[-1, t('切り替えない')], ...(layers.byOs ? [[-2, t('OS に合わせる')] as const] : []), ...names.slice(0, layers.count).map((l, i) => [i, `${i} ${l.name || t('（名前なし）')}`] as const)]} />
      </> : null}
      {shift && shifts ? <>
        {!(endpoint && layers) && <><span /><span /></>}
        <span className="text-muted">{t('配列')}</span>
        <Seg value={has(shifts, shift.mask, JIS_MAP) ? 'jis' : 'us'} options={[['us', 'US'], ['jis', 'JIS']]} onPick={v => void x.setShift(shift, JIS_MAP, v === 'jis')} />
        <span className="hidden sm:block" />
        <span className="col-span-full flex items-center gap-2 sm:col-span-1">
          <Switch checked={has(shifts, shift.mask, SWAP_MAP)} onCheckedChange={on => void x.setShift(shift, SWAP_MAP, on)} aria-label={swapLabel(hostOs)} />
          <span className="whitespace-nowrap">{swapLabel(hostOs)}</span>
          <Info label={swapLabel(hostOs)}>
            <span className="flex flex-col gap-2">
              <span>{t('オンにすると、次のように入れ替わります。')}</span>
              {swapPairs(hostOs).map(([from, to]) => (
                <span key={from} className="flex items-center gap-1.5"><Cap>{from}</Cap>{t('のキーで')}<Cap strong>{to}</Cap>{t('が出る')}</span>
              ))}
              <span className="text-muted">{t('Mac 用に作ったキーマップを、Windows でも同じ指の位置で使いたいときに。')}</span>
            </span>
          </Info>
        </span>
      </> : null}
    </div>
  );
}

/** A key, drawn small (the Ctrl swap's explanation); `strong`: the key it becomes (blue, not red: red reads as an error). */
function Cap({strong, children}: {strong?: boolean; children: ReactNode}) {
  return <span className={`inline-flex h-5 min-w-[34px] items-center justify-center rounded border border-b-2 px-1.5 text-[11px] ${strong ? 'border-state-on font-bold text-state-on' : 'border-line'}`}>{children}</span>;
}

/** One connection: its number, name and state; its buttons beside it (below on narrow screens); its OS and layer under it. */
function ConnectionRow({badge, active, title, status, actions, extras}: {badge: ReactNode; active: boolean; title: ReactNode; status?: ReactNode; actions?: ReactNode; extras?: ReactNode}) {
  return (
    <div className={`grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3.5 gap-y-3 rounded-md border bg-panel px-3.5 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] ${active ? 'border-text' : 'border-line'}`}>
      {badge}
      <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">{title}{status}</span>
      {actions && <span className="col-span-full flex flex-wrap gap-2 sm:col-span-1 sm:justify-end">{actions}</span>}
      {extras}
    </div>
  );
}

/** 接続 (screen design): the connections (USB, BLE profiles) with their OS and layer, USB / BLE priority, the link between the halves. Changes apply at once. */
export function ConnectionPage(p: Common & {ble: SettingsClient | null; halves: KeyboardDefinition['halves'] | undefined;
  /** zmk-feature-default-layer and -os-detection, and the layers in order (layer values are order numbers). */
  defaultLayer: SettingsClient | null; osDetection: SettingsClient | null; layers: {name: string}[];
  /** zmk-feature-endpoint-layout-shift: US/JIS and the Ctrl swap of each connection. */
  layoutShift: SettingsClient | null;
  /** Keeps the setting changes until 「キーボードに保存」. */
  runtime: Runtime}) {
  const ask = useAsk();
  const [state, setState] = useState<{profiles: Profile[]; max: number; priority: number; split: {isSplit: boolean; peripheralConnected: boolean} | null} | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const extras = useConnectionExtras(p.defaultLayer, p.osDetection, p.layoutShift, p.locked, p.runtime);
  const load = useCallback(async () => {
    if (!p.ble || p.demo || p.locked) return;
    try {
      const read = await readProfiles(p.ble), max = read.max;
      // Names changed but not saved yet, shown over what the keyboard has.
      const profiles = read.profiles.map(x => ({...x, name: (p.runtime.pending('connection', `name:${x.index}`) as string | undefined) ?? x.name}));
      const priority = (p.runtime.pending('connection', 'priority') as number | undefined) ?? await readPriority(p.ble).catch(() => 0);
      const split = await readSplit(p.ble).catch(() => null);
      setState({profiles, max, priority, split}); setError('');
    } catch (e) { setError((e as Error).message); }
  }, [p.ble, p.demo, p.locked]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load, p.runtime.version]);
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const central = p.halves?.find(h => h.role === 'central'), peripheral = p.halves?.find(h => h.role === 'peripheral');
  const blocked = blockedText(p);
  const {layers, oses, shifts} = extras;
  const usbShift = shifts?.endpoints.find(e => e.isUsb), bleShift = (i: number) => shifts?.endpoints.find(e => !e.isUsb && e.bleProfileIndex === i);
  const usbEndpoint = layers?.endpoints.find(e => e.isUsb), bleEndpoint = (i: number) => layers?.endpoints.find(e => !e.isUsb && e.bleProfileIndex === i);
  const hasExtras = !!(layers || oses || shifts);
  return (
    <Page title={t('接続')} lead={<>{t('つなぐ相手（USB・BLE）ごとの設定と、左右のつながりを確認します。')}<br />{t('設定と名前は「キーボードに保存」で保存します。登録と解除は、すぐキーボードに反映されます。')}</>}>
      {blocked ? <Muted>{blocked}</Muted> : !p.ble ? <Muted>{t('この FW では接続の設定を変えられません（ble-management が必要です）。')}</Muted> : !state ? <Muted>{error || t('読み込んでいます…')}</Muted> : <>
        {(error || extras.error) && <p className="text-sm text-accent-text">{error || extras.error}</p>}
        <Card title={t('接続先')} aside={t('名前もキーボードに保存されます')} info={(layers || oses) && <div className="flex flex-col gap-2">
          {layers && <p>{t('レイヤー：その接続先に切り替えたときに有効にするレイヤーです（例：会社の PC は Windows 用のレイヤー）。「OS に合わせる」は、下の「OS ごとのレイヤー」を使います。')}<br />{t('レイヤーは番号で覚えます。レイヤーの順番を変えたら、ここも選び直してください。')}</p>}
          {oses && <p>{t('OS：つないだときの通信の様子から自動で判定します（外れることもあります）。BLE の接続先は手で決めることもできます。')}</p>}
        </div>}>
          {hasExtras && (
            <ConnectionRow active={!!usbEndpoint && usbEndpoint.index === layers?.active}
              badge={<span className="flex size-7 flex-none items-center justify-center rounded-full bg-ground text-[10px] font-bold">USB</span>}
              title={<span className="font-medium">{t('USB')}</span>}
              status={oses && <span className="text-help text-muted">{oses.usb.connected ? t('接続中') : t('つないでいません')}</span>}
              extras={<ConnectionExtras x={extras} endpoint={usbEndpoint} layers={layers} usbOs={oses?.usb.detected} names={p.layers} shift={usbShift} />} />
          )}
          {Array.from({length: state.max || state.profiles.length}, (_, i) => state.profiles.find(x => x.index === i) ?? {index: i, name: '', address: '', connected: false, open: true, active: false}).map(x => (
            <ConnectionRow key={x.index} active={x.active}
              badge={<span className={`flex size-7 flex-none items-center justify-center rounded-full text-[13px] font-bold ${x.active ? 'bg-text text-ground' : 'bg-ground'}`}>{x.index + 1}</span>}
              title={x.open ? <span className="font-medium text-muted">{t('空き')}</span> : (
                <span className="flex min-w-0 flex-col gap-0.5"><span className="font-medium">{x.name || t`相手 ${x.index + 1}`}</span><span className="font-mono text-help text-muted">{x.address}</span></span>
              )}
              status={x.active ? <span className="chip chip-ok">{x.connected ? t('使用中・接続中') : t('使用中・待機中')}</span>
                : !x.open ? <span className="text-help text-muted">{t('登録済み')}</span> : undefined}
              actions={<>
                {/* Only to register a new device here: switching to a registered one from the app is rarely of use (keys go to the other device). */}
                {!x.active && x.open && <Btn disabled={busy} onClick={() => void run(() => switchProfile(p.ble!, x.index))}>{t('ここで新しい相手を登録する')}</Btn>}
                {!x.open && <Btn disabled={busy} onClick={async () => { const n = await ask.prompt({title: t('相手の名前'), body: t('「キーボードに保存」で保存します。'), value: x.name, maxLength: 32, ok: t('名前を変える')}); if (n !== null) { setState(s => s && {...s, profiles: s.profiles.map(y => (y.index === x.index ? {...y, name: n} : y))}); p.runtime.stage('connection', `name:${x.index}`, x.name, n, () => nameProfile(p.ble!, x.index, n)); } }}>{t('名前を変える')}</Btn>}
                {!x.open && <Btn danger disabled={busy} onClick={async () => { if (await ask.confirm({title: t`相手 ${x.index + 1}（${x.name || x.address}）の登録を解除しますか？`, body: <>{t('相手側でもキーボードを削除してから登録し直してください。')}{hasExtras && <><br />{t('この番号のレイヤー・OS・配列の設定も、初期の状態に戻します。')}</>}</>, ok: t('登録を解除'), danger: true})) void run(async () => { await unpairProfile(p.ble!, x.index); await extras.resetProfile(x.index); }); }}>{t('登録を解除')}</Btn>}
              </>}
              extras={hasExtras && !x.open ? <ConnectionExtras x={extras} endpoint={bleEndpoint(x.index)} profile={oses?.profiles.find(o => o.index === x.index)} layers={layers} names={p.layers} shift={bleShift(x.index)} /> : undefined} />
          ))}
          <Muted>{t('キーボードだけで切り替えるには、キーマップで接続先を切り替える動作（&bt）を使います。')}<br />{t('登録を解除すると、相手側でもキーボードを削除してから登録し直してください。')}</Muted>
        </Card>
        {layers?.byOs && (
          <Card title={t('OS ごとのレイヤー')}>
            <div className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] items-center gap-x-5 gap-y-2.5 text-sm">
              {LAYER_OSES.map(([o, name]) => { const v = layers.osLayers.find(x => x.os === o)?.value ?? -1; return (
                <Fragment key={o}>
                  <span>{name || t('判定できないとき')}</span>
                  <Pick label={t`${name || t('判定できないとき')}のレイヤー`} value={v < 0 ? -1 : v} onPick={x => void extras.setOsLayer(o, x)} className="self-start justify-self-start"
                    options={[[-1, t('切り替えない')], ...p.layers.slice(0, layers.count).map((l, i) => [i, `${i} ${l.name || t('（名前なし）')}`] as const)]} />
                </Fragment>
              ); })}
            </div>
            <Muted>{t('接続先のレイヤーを「OS に合わせる」にしたときに使います。')}</Muted>
          </Card>
        )}
        <div className="flex flex-wrap gap-5">
          <Card title={t('USB と BLE の両方につながっているとき')} grow>
            <Seg value={state.priority} options={[[0, t('USB を優先')], [1, t('BLE を優先')]]} onPick={v => { const before = state.priority; setState(s => s && {...s, priority: v}); p.runtime.stage('connection', 'priority', before, v, () => writePriority(p.ble!, v)); }} />
            <Muted>{t('キーを送る先です。充電しながら別の機器を BLE で使うときは「BLE を優先」にします。')}</Muted>
          </Card>
          {state.split?.isSplit && (
            <Card title={t('左右のつながり')} grow>
              <div className="flex items-center gap-2.5 text-sm"><span className={`size-2.5 rounded-full ${state.split.peripheralConnected ? 'bg-[#2E8B57]' : 'bg-[#C9A227]'}`} />
                {state.split.peripheralConnected ? t`${t(central?.label ?? '親機')}（親機）と${t(peripheral?.label ?? 'もう片方')}がつながっています` : t`${t(central?.label ?? '親機')}（親機）と${t(peripheral?.label ?? 'もう片方')}がつながっていません`}</div>
              <Muted>{t`${peripheral?.label ?? t('もう片方')}が反応しないときは、両方の電源を入れ直します。`}<br />{t('直らないときだけ、左右の組み合わせをやり直します。')}</Muted>
              <Btn disabled={busy} onClick={async () => { if (await ask.confirm({title: t('左右の組み合わせを解除しますか？'), body: t('解除したあと、もう片方もリセットして組み合わせ直す必要があります。'), ok: t('解除する'), danger: true})) void run(() => forgetSplit(p.ble!)); }}>{t('左右の組み合わせをやり直す…')}</Btn>
            </Card>
          )}
        </div>
      </>}
    </Page>
  );
}

/** 本体 (screen design): firmware version and how to update it, power saving. */
export function DevicePage(p: Common & {info: SettingsClient | null; activity: SettingsClient | null; watchdog: SettingsClient | null; definition: KeyboardDefinition | undefined; onBackup?: () => void;
  /** Keeps the power saving change until 「キーボードに保存」. */
  runtime: Runtime}) {
  const [build, setBuild] = useState<BuildInfo | null>(null);
  const [release, setRelease] = useState<Release | null | undefined>(undefined);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (p.demo || !p.info) return;
    readBuild(p.info).then(setBuild).catch(e => setError((e as Error).message));
  }, [p.info, p.demo]);
  useEffect(() => {
    if (!p.definition?.firmware) return;
    latestRelease(p.definition.firmware).then(setRelease).catch(e => { setRelease(null); setError((e as Error).message); });
  }, [p.definition]);
  useEffect(() => {
    if (p.demo || p.locked || !p.activity) return;
    readActivity(p.activity).then(a => {
      setActivity((p.runtime.pending('power', 'activity') as Activity | undefined) ?? a);
      setError(e => (e === t('省電力の設定を読めませんでした') ? '' : e));
    }).catch(e => setError((e as Error).message));
  }, [p.activity, p.demo, p.locked, p.runtime.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const outdated = build && release ? isOutdated(build, release) : false;
  const save = async (next: Activity) => {
    if (next.sleepMs && next.idleMs >= next.sleepMs) { setError(t('眠るまでの時間は、省電力にするまでの時間より長くしてください')); return; }
    // Shown at once; written on 「キーボードに保存」.
    p.runtime.stage('power', 'activity', activity, next, () => writeActivity(p.activity!, next));
    setActivity(next); setError('');
  };
  return (
    <Page title={t('本体')}>
      {error && <p className="text-sm text-accent-text">{error}</p>}
      <Card title={t('FW（ファームウェア）')} badge={outdated && release ? t`新しい版 ${release.tag} があります` : undefined}>
        <div className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[13px]">
          <span className="text-help text-muted">{t('いまの版')}</span>
          <span>{p.demo ? '—' : !p.info ? t('この FW では確かめられません（device-info が必要です）') : build ? <>{(v => (v ? (v.guessed ? t`${v.text}（ビルドした時刻からの推定）` : v.text) : t('不明')))(versionOf(build, release))} <span className="font-mono text-help text-muted">{t`（${build.buildTimestamp} ビルド）`}</span></> : t('読み込んでいます…')}</span>
          <span className="text-help text-muted">{t('最新の版')}</span>
          <span>{!p.definition?.firmware ? '—' : release === undefined ? t('確かめています…') : release ? <>{release.tag} <span className="font-mono text-help text-muted">（{release.published.slice(0, 10)}）</span> <a href={release.url} target="_blank" rel="noreferrer">{t('変更点')}</a></> : t('見つかりません')}</span>
        </div>
        {p.definition?.firmware?.steps && (
          <details>
            <summary className="cursor-pointer text-[13px]">{t('更新のしかた')}</summary>
            <ol className="flex flex-col gap-2.5 pt-3.5 pl-1 text-[13px] leading-relaxed">
              {p.definition.firmware.steps.map((s, i) => <li key={i} className="flex gap-3"><span className="flex size-[22px] flex-none items-center justify-center rounded-full bg-text text-[11px] font-bold text-ground">{i + 1}</span><span>{t(s)}</span></li>)}
            </ol>
            <p className="pt-2.5 text-help leading-relaxed text-muted">{t('設定（キーマップ・コンボなど）は、ふつうは残ります。')}<br />{t('念のため先にバックアップをおすすめします。リリースノートに「設定が消える」とある版は、必ずバックアップしてください。')}
              {p.onBackup && <><br /><button className="link-go" onClick={p.onBackup}>{t('設定を引き継ぐ手順（バックアップ）')} →</button></>}</p>
          </details>
        )}
      </Card>
      <Card title={t('省電力')}>
        {blockedText(p) ? <Muted>{blockedText(p)}</Muted> : !p.activity ? <Muted>{t('この FW では変えられません（settings-rpc が必要です）。')}</Muted> : !activity ? <Muted>{t('読み込んでいます…')}</Muted> : <>
          <label className="flex flex-wrap items-center gap-2.5 text-sm">{t('操作しないで')} <Num value={Math.round(activity.idleMs / 1000)} min={5} max={3600} onCommit={v => void save({...activity, idleMs: v * 1000})} /> {t('秒たつと、省電力にする')}
            <span className="text-help text-muted">{t('光る部品やトラックボールを止めます')}</span></label>
          <label className="flex flex-wrap items-center gap-2.5 text-sm">{t('操作しないで')} <Num value={Math.round(activity.sleepMs / 60000)} min={0} max={1440} onCommit={v => void save({...activity, sleepMs: v * 60000})} /> {t('分たつと、眠る')}
            <span className="text-help text-muted">{t('0 で眠らない。キーを押すと起きます（少し時間がかかります）')}</span></label>
          <Muted>{t('短くすると電池が長持ちします。')}<br />{t('変更は「キーボードに保存」で保存します。')}</Muted>
        </>}
      </Card>
      <WatchdogCard client={p.watchdog} halves={p.definition?.halves} locked={!!p.locked} />
    </Page>
  );
}

export function Page({title, lead, children}: {title: string; lead?: ReactNode; children: ReactNode}) {
  return (
    <div className="flex max-w-[1040px] flex-col gap-5">
      <div><h1 className="text-[24px] leading-tight font-bold tracking-[-0.01em]">{title}</h1>{lead && <p className="mt-1.5 text-help leading-relaxed text-muted">{lead}</p>}</div>
      {children}
    </div>
  );
}
/** info: explanations of the card's settings, behind an (i) beside the title. */
export function Card({title, aside, badge, info, grow, children}: {title: string; aside?: string; badge?: string; info?: ReactNode; grow?: boolean; children: ReactNode}) {
  return (
    <section className={`flex flex-col gap-3.5 surface rounded-lg border border-line bg-panel px-4 py-5 sm:px-7 sm:py-6 ${grow ? 'min-w-0 flex-[1_1_320px]' : ''}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <span className="flex flex-wrap items-center gap-3"><span className="flex items-center gap-1.5"><h2 className="text-base font-bold">{title}</h2>{info && <Info label={title}>{info}</Info>}</span>{badge && <span className="chip chip-accent">{badge}</span>}</span>
        {aside && <span className="text-help text-muted">{aside}</span>}
      </div>
      {children}
    </section>
  );
}
export function Muted({children}: {children: ReactNode}) { return <span className="text-help leading-relaxed text-muted">{children}</span>; }
export function Btn({danger, add, disabled, onClick, children}: {danger?: boolean; add?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode}) {
  return <button disabled={disabled} onClick={onClick} className={`self-start rounded-md border border-line bg-panel px-3 py-1.5 text-xs hover:border-text disabled:opacity-40 ${danger ? 'text-accent-text' : add ? 'add' : ''}`}>{children}</button>;
}
export function Seg<T extends string | number>({value, options, onPick}: {value: T; options: [T, string][]; onPick: (v: T) => void}) {
  return (
    <div className="flex self-start justify-self-start overflow-hidden rounded-md border border-line text-[13px]">
      {options.map(([v, label]) => <button key={String(v)} onClick={() => v !== value && onPick(v)} className={`px-3 py-[7px] ${v === value ? 'bg-text text-ground' : 'bg-panel'}`}>{label}</button>)}
    </div>
  );
}
/**
 * A choice that is set once and rarely changed: a select, which shows only the current value (calmer than a
 * row of buttons). Seg (all choices side by side, one click) is for choices switched while working.
 */
export function Choice<T extends string>({value, options, onPick, label}: {value: T; options: [T, string][]; onPick: (v: T) => void; label: string}) {
  return (
    <Pick label={label} value={value} options={options} onPick={onPick} className="self-start justify-self-start" />
  );
}
function Num({value, min, max, onCommit}: {value: number; min: number; max: number; onCommit: (v: number) => void}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => { const v = Math.round(Number(text)); if (!Number.isFinite(v)) { setText(String(value)); return; } const c = Math.min(max, Math.max(min, v)); setText(String(c)); if (c !== value) onCommit(c); };
  return <input type="number" value={text} min={min} max={max} onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') commit(); }}
    className="w-16 rounded-md border border-line bg-panel px-2 py-1.5 text-right" />;
}
