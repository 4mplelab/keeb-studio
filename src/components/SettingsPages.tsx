import {Fragment, useCallback, useEffect, useState, type ReactNode} from 'react';
import {Loading} from './ui/loading';
import {Pick} from './ui/select';
import type {SettingsClient} from '@4mplelab/keebline-zmk';
import type {KeyboardDefinition} from '../lib/definitions';
import {
  forgetSplit, isOutdated, latestRelease, versionOf, nameProfile, readActivity, readBuild, readPriority, readProfiles, readSplit, switchProfile, unpairProfile,
  writeActivity, writePriority, type Activity, type BuildInfo, type Profile, type Release,
} from '../lib/device';
import {t} from '../lib/i18n';
import {nameBytes, PROFILE_NAME_MAX_BYTES, tooLong} from '../lib/name-limits';
import {useAsk} from './Dialog';
import {Info} from './ui/info';
import type {Runtime} from '../lib/use-runtime';
import {Switch} from './ui/switch';
import {JIS_MAP, SWAP_MAP, has, layoutShiftChanged, readLayoutShift, setEndpointLayoutShift, swapLabel, swapPairs, withMap, type LayoutShiftEndpoint, type LayoutShiftState} from '../lib/layout-shift';
import {WatchdogCard} from './WatchdogCard';
import {RadioCard, type Radio} from './RadioCard';
import {FwChip, NeedsFw} from './FwSince';
import {fwSince} from '../lib/fw-since';
import {ProSettings} from './ProSettings';
import type {CustomStore} from '../lib/custom-store';
import {HalfPicture, type KeyboardDrawing} from './HalfPicture';
import {SOFTDEVICE_NAME} from '../lib/web-firmware-updater/serial-dfu';
import {demoSelfUpdate} from '../lib/demo-fw';
import {appEndOf, SELF_FEATURE, checkImage, compareHalves, fetchManifest, imageHalf, imageOf, localDate, sourceFolder, upToDate, type HalfInfo, type KeyboardFw, type ReadyFirmware, type Side} from '../lib/lism-fw';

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
  runtime: Runtime;
  /** zmk-feature-ble-radio (BLE name, transmit power, link strength), when the firmware has it. */
  radio?: Radio | null;
  /** The keyboard's own name (the firmware's, shown when no name is set). */
  deviceName: string}) {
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
      {blocked ? <Muted>{blocked}</Muted> : !p.ble ? <NeedsFw feature="connection" what={t('この FW では接続の設定を変えられません。')} fallback={t('この FW では接続の設定を変えられません（ble-management が必要です）。')} /> : !state ? error ? <Muted>{error}</Muted> : <Loading>{t('読み込んでいます…')}</Loading> : <>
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
                {!x.open && <Btn disabled={busy} onClick={async () => { const n = await ask.prompt({title: t('相手の名前'), body: t('「キーボードに保存」で保存します。'), value: x.name, maxLength: PROFILE_NAME_MAX_BYTES, ok: t('名前を変える')}); if (n !== null && nameBytes(n) > PROFILE_NAME_MAX_BYTES) setError(tooLong(PROFILE_NAME_MAX_BYTES)); else if (n !== null) { setError(''); setState(s => s && {...s, profiles: s.profiles.map(y => (y.index === x.index ? {...y, name: n} : y))}); p.runtime.stage('connection', `name:${x.index}`, x.name, n, () => nameProfile(p.ble!, x.index, n)); } }}>{t('名前を変える')}</Btn>}
                {!x.open && <Btn danger disabled={busy} onClick={async () => { if (await ask.confirm({title: t`相手 ${x.index + 1}（${x.name || x.address}）の登録を解除しますか？`, body: <>{t('相手側でもキーボードを削除してから登録し直してください。')}{hasExtras && <><br />{t('この番号のレイヤー・OS・配列の設定も、初期の状態に戻します。')}</>}</>, ok: t('登録を解除'), danger: true})) void run(async () => { await unpairProfile(p.ble!, x.index); await extras.resetProfile(x.index); }); }}>{t('登録を解除')}</Btn>}
              </>}
              extras={hasExtras && !x.open ? <ConnectionExtras x={extras} endpoint={bleEndpoint(x.index)} profile={oses?.profiles.find(o => o.index === x.index)} layers={layers} names={p.layers} shift={bleShift(x.index)} /> : undefined} />
          ))}
          <Muted>{t('キーボードだけで切り替えるには、キーマップで接続先を切り替える動作（&bt）を使います。')}<br />{t('登録を解除すると、相手側でもキーボードを削除してから登録し直してください。')}</Muted>
        </Card>
        {p.radio && <RadioCard radio={p.radio} runtime={p.runtime} locked={p.locked} profiles={state.profiles} defaultName={p.deviceName}
          halves={{central: t(central?.label ?? '親機'), peripheral: t(peripheral?.label ?? 'もう片方')}} />}
        {/* An older firmware: the card says which version brings it (nothing when the version is not known). */}
        {!p.radio && !p.locked && fwSince('radio') && (
          <Card title={t('電波')} aside={<FwChip feature="radio" />}><Muted>{t('届き具合・送信出力・Bluetooth の名前')}</Muted></Card>
        )}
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
  runtime: Runtime;
  /** The firmware can be updated over USB (zmk-config-LisMPro's lism_fw): its custom settings. */
  fw?: {client: SettingsClient; index: number} | null;
  /** There are changes not saved yet: the update restarts the keyboard, which loses them. */
  unsaved?: boolean;
  onUpdate?: (o: UpdateRequest) => void;
  /** The keymap screen's drawing (keys, modules), for the halves' pictures. */
  drawing?: KeyboardDrawing;
  /** What the firmware reported (App reads it once per connection): undefined while reading, null when unreadable. */
  fwRead?: KeyboardFw | null;
  /** キーボードなしで試す (the mock connection): the USB update runs as a demo. */
  fwDemo?: boolean;
  /** Connected over Bluetooth: the firmware is updated over USB only (its restart is seen on the USB port). */
  fwBle?: boolean;
  /** LisM Pro's own settings (the case magnet, side touch keys, AAAA battery), when the firmware has them. */
  pro?: CustomStore | null}) {
  const [build, setBuild] = useState<BuildInfo | null>(null);
  const [release, setRelease] = useState<Release | null | undefined>(undefined);
  const ask = useAsk();
  const [halves, setHalves] = useState<HalfInfo[] | null>(null);
  // Where the firmware says its newest version is (zmk-feature-web-firmware-updater's source), and its product name.
  const [fwSource, setFwSource] = useState<{folder: string | null; product: string}>({folder: null, product: ''});
  const fwClient = p.fw?.client, fwIndex = p.fw?.index;
  const fwDemo = !!(p.demo || p.fwDemo);
  // The firmware's update source first; the keyboard definition's pages for one that reports none.
  const pages = fwSource.folder ?? p.definition?.firmware?.pages;
  useEffect(() => {
    // The demo: both halves one release behind the newest, so the update can be tried.
    // (No release found, e.g. a private repository: a stand-in version.)
    if (fwDemo) { setHalves(pages && release !== undefined ? (['right', 'left'] as const).map((side, source) => ({side, version: olderTag(release?.tag ?? 'v1.1.0'), compat: 1, source})) : null); return; }
    if (!fwClient || fwIndex === undefined || p.fwRead === undefined) { setHalves(null); return; }
    if (p.fwRead === null) { setHalves([]); return; }
    setHalves(p.fwRead.halves);
    setFwSource({folder: sourceFolder(p.fwRead.source), product: p.fwRead.product});
  // Not on pages: it follows what this effect reads (the firmware's source), and the demo reads the definition's.
  }, [fwClient, fwIndex, fwDemo, p.fwRead, p.definition, release]); // eslint-disable-line react-hooks/exhaustive-deps
  const [activity, setActivity] = useState<Activity | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    // The build info needs Studio unlocked: asked while locked, the keyboard answers with an error (1, unlock
    // required). Read it once unlocked instead.
    if (p.demo || !p.info || p.locked) return;
    readBuild(p.info).then(setBuild).catch(e => setError((e as Error).message));
  }, [p.info, p.demo, p.locked]);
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
  // A firmware that says where its newest version is (zmk-feature-web-firmware-updater's source): the newest is that list's,
  // the one 「最新にする」 writes. An older firmware: the GitHub release, as before.
  const [listed, setListed] = useState<Release | null | undefined>(undefined);
  useEffect(() => {
    if (!fwSource.folder) { setListed(undefined); return; }
    let live = true;
    fetchManifest(fwSource.folder, fwSource.product || undefined).then(
      m => { if (live) setListed({tag: m.tag, published: m.published, url: '', commit: '', committed: ''}); },
      e => { if (live) { setListed(null); setError((e as Error).message); } });
    return () => { live = false; };
  }, [fwSource.folder, fwSource.product]);
  const latest = fwSource.folder ? (listed && release?.tag === listed.tag ? {...listed, url: release.url} : listed) : release;
  const outdated = fwSource.folder
    ? !!(listed && halves?.some(h => h.version !== listed.tag))
    : build && release ? isOutdated(build, release) : false;
  const save = async (next: Activity) => {
    if (next.sleepMs && next.idleMs >= next.sleepMs) { setError(t('眠るまでの時間は、省電力にするまでの時間より長くしてください')); return; }
    // Shown at once; written on 「キーボードに保存」.
    p.runtime.stage('power', 'activity', activity, next, () => writeActivity(p.activity!, next));
    setActivity(next); setError('');
  };
  return (
    <Page title={t('本体')}>
      {error && <p className="text-sm text-accent-text">{error}</p>}
      <Card title={t('FW（ファームウェア）')} badge={outdated && latest ? t`新しい版 ${latest.tag} があります` : undefined}>
        {(() => {
          const usb = !!((p.fw || (fwDemo && halves)) && p.onUpdate && pages);
          const update = async (o: UpdateRequest) => {
            // Always asked first: once it has started, the cable must stay in until it ends.
            const self = fwDemo ? demoSelfUpdate : !!p.fwRead?.features.includes(SELF_FEATURE);
            const care = <Warn>{self && !o.wipe ? t('「完了」が出るまで、両手とも電源を切らず、USB ケーブルを抜かないでください。') : t('画面に案内が出るまで、USB ケーブルを抜かず、電源も切らないでください。')}</Warn>;
            const ok = await ask.confirm(o.wipe
              ? {title: t('設定を消して最新にしますか？'), danger: true, ok: t('消して最新にする'),
                body: <div className="flex flex-col gap-3"><p>{t('両手の設定をすべて消してから、最新の FW を書き込みます。')}<br />{t('キーマップ・コンボ・マクロ・Bluetooth の登録なども消えます。')}<br />{t('残したい設定は、先にバックアップしてください。')}</p>{care}</div>}
              : {title: o.files ? t('選んだ FW を書き込みますか？') : !latest ? t('FW を最新にしますか？') : halves && upToDate(halves, latest.tag, true) ? t`${latest.tag} をもう一度書き込みますか？` : t`FW を ${latest.tag} に更新しますか？`,
                ok: o.files || (halves && upToDate(halves, latest?.tag, true)) ? t('書き込む') : t('更新する'),
                body: <div className="flex flex-col gap-3">{care}{p.unsaved && <Warn>{t('保存していない変更は消えます。残すときは、先に「キーボードに保存」を押してください。')}</Warn>}<p>{t('終わるまで数分かかります。その間、キーボードを使えないことがあります。')}<br />{t('設定（キーマップ・コンボなど）は残ります。')}</p></div>});
            if (!ok) return;
            p.onUpdate!({...o, drawing: p.drawing, folder: o.files ? null : pages ?? null, product: fwSource.product || undefined, ...(fwDemo ? {demoTag: release?.tag ?? 'v1.0.0'} : {})});
          };
          // The connected half's info is enough to update: the other half is written over its own USB port, so a
          // relay that failed to bring its info back only hides its version.
          const central = halves?.find(h => h.source === 0);
          // While App reads the firmware's information: a line, not the older firmware's layout that would come first.
          if (!fwDemo && fwClient && fwIndex !== undefined && p.fwRead === undefined) return <Loading>{t('FW の情報を読み込んでいます…')}</Loading>;
          if (halves && central) return <>
            <SectionLabel text="CURRENT" />
            <HalvesFw halves={halves} drawing={p.drawing} release={latest} built={build?.buildTimestamp} />
            {halves && (c => c === 'compat'
          ? <Warn strong>{t('左右の FW の組み合わせが合っていません。')}<br />{t('左右がつながらなかったり、一部の機能が動かなかったりします。両手を同じ版にしてください。')}</Warn>
          : c === 'version' ? <Warn>{t('左右の版が違います。動きますが、両手を同じ版にするのがおすすめです。')}</Warn>
          : c === 'one' && central.relay === false ? (name => <p className="text-help text-muted">{t`${name}の版は、USB でつないだときに確かめます。`}</p>)(central.side === 'right' ? t('左手') : t('右手'))
          : c === 'one' ? (name => <Warn>{t`${name}の版を読めませんでした。更新はそのままできます（届かないときは、${name}を USB でつないで書き込みます）。`}</Warn>)(central.side === 'right' ? t('左手') : t('右手')) : null)(compareHalves(halves))}
            {usb && <>
              <SectionLabel text="UPDATE" />
              <UpdatePanel release={latest} demo={fwDemo} locked={!!p.locked} ble={!!p.fwBle} central={central.side} appEnd={appEndOf(p.definition)} onUpdate={update} latestAll={upToDate(halves, latest?.tag, true)} self={fwDemo ? demoSelfUpdate : !!p.fwRead?.features.includes(SELF_FEATURE)} />
            </>}
          </>;
          return <>
            <div className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[13px]">
          <span className="text-help text-muted">{t('いまの版')}</span>
          <span>{p.demo ? '—' : !p.info ? <NeedsFw feature="device-info" className="" what={t('この FW では確かめられません')} fallback={t('この FW では確かめられません（device-info が必要です）')} /> : build ? <>{(v => (v ? (v.guessed ? t`${v.text}（ビルドした時刻からの推定）` : v.text) : t('不明')))(versionOf(build, release))} <span className="font-mono text-help text-muted">{t`（${localDateTime(build.buildTimestamp)} ビルド）`}</span></> : (p.locked ? t('Studio のロックを解除すると表示します') : t('読み込んでいます…'))}</span>
          <span className="text-help text-muted">{t('最新の版')}</span>
          <span>{!p.definition?.firmware ? '—' : release === undefined ? t('確かめています…') : release ? <>{release.tag} <span className="font-mono text-help text-muted">（{localDate(release.published)}）</span> <a href={release.url} target="_blank" rel="noreferrer">{t('変更点')}</a></> : t('見つかりません')}</span>
        </div>
            {halves && (c => c === 'compat'
          ? <Warn strong>{t('左右の FW の組み合わせが合っていません。')}<br />{t('左右がつながらなかったり、一部の機能が動かなかったりします。両手を同じ版にしてください。')}</Warn>
          : c === 'version' ? <Warn>{t('左右の版が違います。動きますが、両手を同じ版にするのがおすすめです。')}</Warn>
          : c === 'one' && halves.length === 1 ? <Warn>{t('もう片方の版を読めませんでした（左右がつながっていないか、古い FW です）。')}</Warn> : null)(compareHalves(halves))}
          </>;
        })()}
        {!((p.fw || (fwDemo && halves)) && p.onUpdate && pages) && p.definition?.firmware?.steps && (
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
        {blockedText(p) ? <Muted>{blockedText(p)}</Muted> : !p.activity ? <NeedsFw feature="power" what={t('この FW では変えられません。')} fallback={t('この FW では変えられません（settings-rpc が必要です）。')} /> : !activity ? !error && <Loading>{t('読み込んでいます…')}</Loading> : <>
          <label className="flex flex-wrap items-center gap-2.5 text-sm">{t('操作しないで')} <Num value={Math.round(activity.idleMs / 1000)} min={5} max={3600} onCommit={v => void save({...activity, idleMs: v * 1000})} /> {t('秒たつと、省電力にする')}
            <span className="text-help text-muted">{t('光る部品やトラックボールを止めます')}</span></label>
          <label className="flex flex-wrap items-center gap-2.5 text-sm">{t('操作しないで')} <Num value={Math.round(activity.sleepMs / 60000)} min={0} max={1440} onCommit={v => void save({...activity, sleepMs: v * 60000})} /> {t('分たつと、眠る')}
            <span className="text-help text-muted">{t('0 で眠らない。キーを押すと起きます（少し時間がかかります）')}</span></label>
          <Muted>{t('短くすると電池が長持ちします。')}<br />{t('変更は「キーボードに保存」で保存します。')}</Muted>
        </>}
      </Card>
      {p.pro && <ProSettings store={p.pro} runtime={p.runtime} locked={!!p.locked}
        halves={{central: t(p.definition?.halves.find(h => h.role === 'central')?.label ?? '親機'), peripheral: t(p.definition?.halves.find(h => h.role === 'peripheral')?.label ?? 'もう片方')}} />}
      <WatchdogCard client={p.watchdog} halves={p.definition?.halves} locked={!!p.locked} />
    </Page>
  );
}

/** 「最新にする」 over USB, with the halves' own files for a test build. */
/**
 * Both halves side by side as on the desk (left, right), each drawn from the keyboard's own layout with its version,
 * and whether it is the newest release. The half the app is connected to says so.
 */
function HalvesFw({halves, drawing, release, built}: {halves: HalfInfo[]; drawing?: KeyboardDrawing; release: Release | null | undefined; built?: string}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {(['left', 'right'] as const).map(side => {
        const h = halves.find(x => x.side === side);
        const newest = !!(h && release && h.version === release.tag), older = !!(h && release && !newest);
        return (
          <div key={side} className="flex flex-col gap-3 rounded-lg border border-line bg-ground px-4 py-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] tracking-[0.14em] text-muted">{side.toUpperCase()}</span>
              {newest ? <span className="chip chip-ok">{t('最新')}</span> : older ? <span className="chip chip-muted">{t('新しい版があります')}</span> : null}
            </div>
            {drawing ? <HalfPicture drawing={drawing} side={side} className="pointer-events-none mx-auto w-full max-w-[280px] py-1 [--keyboard-height:116px]" /> : <div className="h-[116px]" />}
            <div className="flex flex-col gap-0.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold">{side === 'right' ? t('右手') : t('左手')}</span>
                {h?.source === 0 && <span className="text-help text-muted">{t('いまつないでいる側')}</span>}
              </div>
              <span className="font-mono text-[15px]">{h?.version ?? '—'}</span>
              {h?.source === 0 && built && <span className="font-mono text-help text-muted">{t`${localDateTime(built)} ビルド`}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export interface UpdateRequest {wipe: boolean; central: Side; files?: Partial<Record<Side, ReadyFirmware>>; drawing?: KeyboardDrawing; /** Where firmware.json is, and the keyboard's product name. */ folder?: string | null; product?: string; /** The demo: the version it pretends to write. */ demoTag?: string}

/** A warning: yellow (the warn glow), with a mark. Red stays for errors and erasing. strong: the halves may not work together. */
/** "2026-12-17T18:49:28Z" → "2026-12-18 03:49": the firmware's build time (UTC) in the viewer's own time. */
function localDateTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${localDate(iso)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** The demo's installed version: one before the newest ("v2.1.1" → "v2.1.0", "v2.1.0" → "v2.0.0"). */
function olderTag(tag: string) {
  const m = /^v(\d+)\.(\d+)\.(\d+)/.exec(tag);
  if (!m) return 'v1.0.0';
  const [x, y, z] = m.slice(1).map(Number);
  return z > 0 ? `v${x}.${y}.${z - 1}` : y > 0 ? `v${x}.${y - 1}.0` : `v${Math.max(0, x - 1)}.0.0`;
}

function Warn({strong, children}: {strong?: boolean; children: ReactNode}) {
  return (
    <p role={strong ? 'alert' : undefined} className={`glow glow-warn flex gap-2 rounded-md px-3 py-2 text-[12px] leading-relaxed ${strong ? 'font-bold' : ''}`}>
      <span aria-hidden="true" className="mt-[3px] flex size-[15px] flex-none items-center justify-center rounded-full border-[1.5px] border-current text-[10px] leading-none font-bold">!</span>
      <span>{children}</span>
    </p>
  );
}

/** A small label over a part of a card, with a line to its right (CURRENT, UPDATE). */
function SectionLabel({text}: {text: string}) {
  return <div className="flex items-center gap-3 pt-1 text-[11px] font-bold tracking-[0.2em] text-muted"><span>{text}</span><span className="h-px flex-1 bg-line" /></div>;
}

/** The newest release, large, beside the two ways to update; the files of a test build under it. */
function UpdatePanel({release, demo, locked, ble, central, appEnd, onUpdate, latestAll, self}: {release: Release | null | undefined; demo: boolean; locked: boolean; /** Connected over Bluetooth. */ ble?: boolean; central: Side; appEnd?: number; onUpdate: (o: UpdateRequest) => void; latestAll?: boolean; /** The keyboard runs a self-update version. */ self?: boolean}) {
  const name = (s: Side) => (s === 'right' ? t('右手') : t('左手')), other: Side = central === 'right' ? 'left' : 'right';
  const blocked = !demo && !('serial' in navigator) ? t('Chrome か Edge で開くと、USB でつないで更新できます。')
    : !demo && ble ? t`FW の更新は、USB でつないでいるときだけできます。${name(central)}を USB でつなぎ直してください。`
    : !demo && locked ? t('Studio のロックを解除すると、USB でつないで更新できます。') : '';
  return <>
    <div className="grid gap-5 rounded-lg border border-line bg-ground px-5 py-5 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-8 sm:px-7 sm:py-6">
      <div className="flex flex-col gap-1">
        <span className="text-[11px] font-bold tracking-[0.2em] text-muted">LATEST</span>
        <span className="font-mono text-[32px] leading-tight font-bold">{release === undefined ? '…' : release ? release.tag : '—'}</span>
        <span className="text-help text-muted">{release === undefined ? t('確かめています…') : release
          ? <>{localDate(release.published)}{release.url && <> · <a className="link" href={release.url} target="_blank" rel="noreferrer">{t('変更点')}</a></>}</> : t('最新の版を確かめられませんでした')}</span>
      </div>
      {blocked ? <div className="max-w-[300px]"><Warn>{blocked}</Warn></div> : (
        // Both halves already run the newest: the button writes it again (to repair a half), quietly.
        latestAll
          ? <button className="rounded-md border border-line px-6 py-2.5 text-[13px] hover:border-text sm:w-60" onClick={() => onUpdate({wipe: false, central})}>{t('もう一度書き込む')}</button>
          : <button className="rounded-md bg-text px-6 py-2.5 text-[13px] font-bold text-ground sm:w-60" onClick={() => onUpdate({wipe: false, central})}>{t('最新にする')}</button>
      )}
      <p className="border-t border-line pt-4 text-help leading-relaxed text-muted sm:col-span-2">{latestAll && <>{t('両手とも最新です。')}<br /></>}{self
        ? <>{t`USB でつないだまま、${name(other)}（${name(central)}を通して）→ ${name(central)}の順に書き込みます。ケーブルの差し替えも、一覧から選ぶ操作もありません。`}<br />{t('設定（キーマップ・コンボなど）は残ります。')}</>
        : <>{t`USB でつないで、${name(central)} → ${name(other)}の順に書き込みます。キーボードのボタンを押す必要はありません。`}<br />{t('設定（キーマップ・コンボなど）は残ります。')}<br />{t('はじめての更新では、途中でブラウザの一覧から選ぶ操作があります。書き込み中のキーボードは使えないので、マウスやほかのキーボードを用意してください。')}</>}</p>
    </div>
    {!blocked && <div className="flex flex-col gap-2.5">
      <WipeUpdate onWipe={() => onUpdate({wipe: true, central})} />
      <TestFiles central={central} appEnd={appEnd} onUpdate={onUpdate} />
    </div>}
  </>;
}

/** A closed row under the panel; opened, it shows what it is for. quiet: for the developer's test builds; danger: it erases. */
function More({summary, quiet, danger, children}: {summary: string; quiet?: boolean; danger?: boolean; children: ReactNode}) {
  return (
    <details className="group">
      <summary className={`flex cursor-pointer list-none items-center gap-2 ${quiet ? 'text-help text-muted hover:text-text' : danger ? 'text-[13px] text-accent-text/80 hover:text-accent-text' : 'text-[13px] font-bold'}`}>
        <span className="inline-block transition-transform group-open:rotate-90">›</span>{summary}
      </summary>
      {children}
    </details>
  );
}

/** Erase the settings and write the newest: kept away from 「最新にする」, behind its own row and the confirm dialog. */
function WipeUpdate({onWipe}: {onWipe: () => void}) {
  return (
    <More danger summary={t('設定をすべて消して最新にする')}>
      <div className="mt-3 flex flex-col gap-4 rounded-lg border border-line px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-help leading-relaxed text-muted">{t('キーマップなどの設定がおかしくなり、元に戻らないときに使います。')}<br />{t('両手の設定をすべて消してから、最新の FW を書き込みます。')}</p>
        <button className="flex-none rounded-md border border-accent-text px-5 py-2 text-[13px] text-accent-text hover:bg-accent hover:text-white" onClick={onWipe}>{t('設定を消して最新にする')}</button>
      </div>
    </More>
  );
}

/** A test build: one .uf2 per half, checked as it is chosen. */
function TestFiles({central, appEnd, onUpdate}: {central: Side; appEnd?: number; onUpdate: (o: UpdateRequest) => void}) {
  const [files, setFiles] = useState<Partial<Record<Side, ReadyFirmware>>>({});
  const [errors, setErrors] = useState<Partial<Record<Side, string>>>({});
  const choose = async (side: Side, file: File | undefined) => {
    if (!file) return;
    setFiles(f => ({...f, [side]: undefined})); setErrors(e => ({...e, [side]: undefined}));
    try { const image = imageOf(new Uint8Array(await file.arrayBuffer())); checkImage(image, side, appEnd); setFiles(f => ({...f, [side]: {tag: imageHalf(image)?.version ?? file.name, side, name: file.name, image}})); }
    catch (e) { setErrors(x => ({...x, [side]: (e as Error).message})); }
  };
  return (
    <More quiet summary={t('FW のファイルを選んで書き込む')}>
      <div className="mt-3 flex flex-col gap-4 rounded-lg border border-dashed border-line px-5 py-5">
        <div className="grid gap-3 sm:grid-cols-2">
          {(['left', 'right'] as const).map(side => {
            const f = files[side], err = errors[side];
            return (
              <label key={side} className="flex cursor-pointer flex-col gap-2 rounded-md border border-line bg-panel px-4 py-3.5 hover:border-text">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-bold">{side === 'right' ? t('右手') : t('左手')}</span>
                  {f ? <span className="chip chip-ok">{SOFTDEVICE_NAME[f.image.start] ?? ''}</span> : <span className="text-help text-muted">.uf2</span>}
                </span>
                <span className={`truncate font-mono text-help ${err ? 'text-accent-text' : f ? '' : 'text-muted'}`}>{err ?? f?.name ?? t('クリックしてファイルを選ぶ')}</span>
                <input type="file" accept=".uf2" className="sr-only" onChange={e => void choose(side, e.target.files?.[0])} />
              </label>
            );
          })}
        </div>
        <div className="flex justify-end">
          <button className="rounded-md border border-line px-5 py-2 text-[13px] hover:border-text disabled:opacity-40" disabled={!files.right || !files.left} onClick={() => onUpdate({wipe: false, central, files})}>{t('選んだファイルを書き込む')}</button>
        </div>
      </div>
    </More>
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
export function Card({title, aside, badge, info, grow, children}: {title: string; aside?: ReactNode; badge?: string; info?: ReactNode; grow?: boolean; children: ReactNode}) {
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
