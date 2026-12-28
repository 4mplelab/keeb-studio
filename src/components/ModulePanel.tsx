import {useEffect, useRef, useState, type ReactNode} from 'react';
import {Loading} from './ui/loading';
import {Pick} from './ui/select';
import type {SettingsClient, ZmkBehavior, ZmkBinding} from '@4mplelab/keebline-zmk';
import type {Slot} from '../lib/definitions';
import {usesOf} from '../lib/modules-view';
import {layersMask, maskLayers, pointerSetters, type Processor} from '../lib/pointer';
import type {ModuleSettings} from '../lib/use-module-settings';
import type {Notation} from '../lib/roles';
import {KeyEditor} from './KeyEditor';
import {ModuleIcon} from './ModuleIcon';
import {t} from '../lib/i18n';
import {FwChip, NeedsFw} from './FwSince';
import {fwSince} from '../lib/fw-since';
import {demoOldFw} from '../lib/demo-fw';
import {Switch} from './ui/switch';
import {BallRatio} from './BallRatio';
import {BallStraighten} from './BallStraighten';
import type {CustomStore} from '../lib/custom-store';
import type {SettingsSources, Stage} from '../lib/backup-settings';

interface Props {
  slot: Slot; type: string; typeName: string; device: string;
  layer: {index: number; id: number; name: string}; layers: {id: number; name: string}[];
  behaviors: ZmkBehavior[]; notation: Notation; locked: boolean; demo: boolean;
  /** Key bindings of the socket keys go through the keymap editor (saved with the keymap). */
  bindingAt: (position: number) => ZmkBinding | undefined; applyKey: (position: number, b: ZmkBinding) => void; codeOf: (b: ZmkBinding) => string;
  encoder: SettingsClient | null; pointer: SettingsClient | null;
  /** Turns and trackball settings: they wait for the header's 「保存」. */
  ms: ModuleSettings;
  /** The trackball's size for the drawing (this browser only), as on the module page. */
  ballSizes: number[]; ballMm: number; onBallSize: (mm: number) => void;
  /** The trackball sensor's settings (the driver's custom settings: the Y speed), and which half's (0: the one the app is on). */
  paw?: CustomStore | null; pawSource?: number;
  /** How much near-vertical movements are straightened (zmk-input-processor-straighten), when the firmware has it. */
  straighten?: CustomStore | null;
  /** Keeps a setting change until 「キーボードに保存」 (Runtime.stage), and reads the kept one (Runtime.pending); `version` counts 保存 and 破棄 (Runtime.version). */
  stage?: Stage; pending?: SettingsSources['pending']; version?: number;
  /** What the firmware can do (zmk-feature-web-firmware-updater's features): rip-alt, scroll layers follow the active layer. */
  features?: string[];
  onClose: () => void;
}

type RoleItem = {id: string; icon: string; title: string; desc: string; when: string};

/** 「…したとき」 for a socket key's role (押す, 押し込み, 上…). */
const whenOf = (role: string) => ({'押す': t('押したとき'), '押し込み': t('押し込んだとき'), '上': t('上に倒したとき'), '下': t('下に倒したとき'), '左': t('左に倒したとき'), '右': t('右に倒したとき')} as Record<string, string>)[role] ?? t(role);

/**
 * 選んだキーの役割 for a module tile (screen design): what each part of the module does on this layer.
 * Everything here waits for the header's 「保存」 (socket keys with the keymap; turns and trackball in useModuleSettings).
 */
export function ModulePanel(p: Props) {
  const encoder = p.type === 'encoder-v' || p.type === 'encoder-h';
  const keys: RoleItem[] = usesOf(p.slot, p.type, p.device).map(([pos, role]) => ({id: `key:${pos}`, icon: '●', title: t(role), desc: t('キーと同じように割り当てます'), when: whenOf(role)}));
  const turns: RoleItem[] = !encoder ? [] : p.type === 'encoder-v'
    ? [{id: 'cw', icon: '↻', title: t('右に回す'), desc: t('時計回り'), when: t('右に回したとき')}, {id: 'ccw', icon: '↺', title: t('左に回す'), desc: t('反時計回り'), when: t('左に回したとき')}]
    : [{id: 'cw', icon: '↓', title: t('下に回す'), desc: t('手前に転がす'), when: t('下に回したとき')}, {id: 'ccw', icon: '↑', title: t('上に回す'), desc: t('奥に転がす'), when: t('上に回したとき')}];
  const roles = [...turns, ...keys];
  const [role, setRole] = useState(roles[0]?.id ?? '');
  useEffect(() => setRole(roles[0]?.id ?? ''), [p.slot.id, p.type]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col gap-[18px]">
      <div className="flex flex-wrap items-baseline gap-3.5">
        <h2 className="text-[17px] font-bold">{t('選んだキーの役割')}</h2>
        <span className="text-help text-muted">{t(p.slot.label)} ・ {p.typeName}{p.type === 'trackball' ? '' : t` ・ レイヤー ${p.layer.index} ${p.layer.name}`}</span>
        <button className="ml-auto text-muted hover:text-text" onClick={p.onClose} aria-label={t('閉じる')}>×</button>
      </div>
      {p.type === 'trackball' ? <><BallSize {...p} /><PointerSettings {...p} /></> : (
        <div className="flex flex-wrap items-start gap-6">
          <div className="flex max-w-80 flex-[1_1_260px] flex-col gap-1">
            <span className="mb-1 flex items-center gap-2 text-muted"><ModuleIcon type={p.type} size={40} /></span>
            {roles.map(r => (
              <button key={r.id} onClick={() => setRole(r.id)}
                className={`flex items-start gap-3 rounded-md border px-3 py-2.5 text-left ${r.id === role ? 'border-text bg-panel' : 'border-transparent hover:border-line'}`}>
                <span className="flex size-[26px] flex-none items-center justify-center rounded-md bg-line text-[13px]">{r.icon}</span>
                <span className="flex flex-col"><span className="text-sm font-medium">{r.title}</span><span className="text-help text-muted">{r.desc}</span></span>
              </button>
            ))}
            {encoder && <Detents {...p} />}
          </div>
          <div className="flex min-w-0 flex-[999_1_400px] flex-col gap-3.5 rounded-md border border-line bg-panel px-5 py-4">
            {role.startsWith('key:') ? <SocketKey {...p} position={Number(role.slice(4))} title={roles.find(r => r.id === role)?.when ?? ''} />
              : role ? <Turn {...p} direction={role as 'cw' | 'ccw'} title={roles.find(r => r.id === role)?.when ?? ''} /> : null}
          </div>
        </div>
      )}
    </div>
  );
}

function SocketKey(p: Props & {position: number; title: string}) {
  const b = p.bindingAt(p.position);
  if (!b) return p.demo ? <Muted>{t('デモでは割り当てを変更できません。')}</Muted> : <Loading>{t('割り当てを読み込んでいます…')}</Loading>;
  return <KeyEditor title={p.title} place="" code={p.codeOf(b)} binding={b} behaviors={p.behaviors} layers={p.layers} layer={p.layer.id} notation={p.notation} compact
    onChange={next => p.applyKey(p.position, next)} />;
}

/** One turn direction on the current layer (runtime-sensor-rotate). */
function Turn(p: Props & {direction: 'cw' | 'ccw'; title: string}) {
  const [error, setError] = useState('');
  const sensor = p.slot.sensor;
  const {loadTurns, rotations} = p.ms;
  useEffect(() => {
    if (!p.encoder || sensor === undefined || p.locked || rotations.has(sensor)) return;
    loadTurns(sensor).then(() => setError(''), e => setError((e as Error).message));
  }, [p.encoder, sensor, p.locked, rotations, loadTurns]);
  if (p.demo) return <Muted>{t('デモでは変更できません。')}</Muted>;
  if (!p.encoder || sensor === undefined) return <NeedsFw feature="encoder" what={t('この FW では、回したときの動作を変えられません。')} fallback={t('この FW では、回したときの動作を変えられません（runtime-sensor-rotate が必要です）。')} />;
  if (p.locked) return <Muted>{t('変えるには、キーボード側で Studio のロックを解除してください。')}</Muted>;
  if (error) return <Muted>{error}</Muted>;
  if (!rotations.has(sensor)) return <Loading>{t('読み込んでいます…')}</Loading>;
  const own = p.ms.turnOf(sensor, p.layer.id, p.direction);
  const inherited = !own || own.behaviorId === 0;
  const write = (b: ZmkBinding, tapMs = own?.tapMs ?? 0) => p.ms.setTurn(sensor, p.layer.id, p.direction, b, tapMs);
  const trans = p.behaviors.find(b => b.alias === 'trans');
  return <>
    {inherited && p.layer.index > 0 ? (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>{t('このレイヤーでは、下のレイヤーと同じ動作です。')}</span>
        <button className="rounded-md border border-line px-3 py-1.5 text-[13px] hover:border-text" onClick={() => { const kp = p.behaviors.find(b => b.alias === 'kp'); if (kp) write({behaviorId: kp.id, param1: 0x700e9, param2: 0}); }}>{t('このレイヤーだけの動作にする')}</button>
      </div>
    ) : (
      <>
        <KeyEditor note={t('回すたびに 1 回押した扱いです')} title={p.title} place="" code={p.codeOf(own ?? {behaviorId: 0, param1: 0, param2: 0})} binding={own ?? {behaviorId: trans?.id ?? 0, param1: 0, param2: 0}}
          exclude={['mod-tap', 'layer-tap', 'tapdance']} behaviors={p.behaviors} layers={p.layers} layer={p.layer.id} notation={p.notation} compact onChange={b => write(b)} />
        <label className="flex flex-wrap items-center gap-2 text-[13px]">{t('1 回の押す長さ')}
          <input type="number" min={0} max={1000} defaultValue={own?.tapMs ?? 0} key={own?.tapMs ?? 0} className="w-[72px] rounded-md border border-line bg-panel px-2 py-1 text-right"
            onBlur={e => { const v = Math.min(1000, Math.max(0, Math.round(Number(e.target.value) || 0))); if (own && v !== own.tapMs) write(own, v); }} /> ms
          <span className="text-help text-muted">{t('回すたびにキーを押している時間。0 で FW の値')}</span>
        </label>
        {p.layer.index > 0 && <button className="link self-start text-xs text-muted" onClick={() => write({behaviorId: 0, param1: 0, param2: 0}, 0)}>{t('下のレイヤーと同じにする')}</button>}
      </>
    )}
  </>;
}

/**
 * How many detents make one turn (4mplelab's runtime-sensor-rotate fork): for every layer, waits for 「保存」.
 * Shown only when the firmware reports it (the demo keeps it here).
 */
/** Turns per action 1..4, named as sensitivity (vertical encoders have no detents to count). */
const speeds = () => [t('高い'), t('やや高い'), t('やや低い'), t('低い')];

function Detents(p: Props) {
  const sensor = p.slot.sensor;
  const {clicks, loadClicks, clicksOf, setClicks} = p.ms;
  useEffect(() => {
    if (!p.encoder || (p.demo && !demoOldFw) || p.locked || clicks !== undefined) return;
    loadClicks().catch(() => {});
  }, [p.encoder, p.demo, p.locked, clicks, loadClicks]);
  const [demoValue, setDemoValue] = useState(1);
  const value = p.demo && !demoOldFw ? demoValue : sensor === undefined ? undefined : clicksOf(sensor);
  // Read, but this firmware has no sensitivity: the version that brings it (else nothing, as before).
  if ((!p.demo || demoOldFw) && !p.locked && p.encoder && sensor !== undefined && clicks !== undefined && value === undefined && fwSince('encoder-sensitivity')) return (
    <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
      <span className="flex flex-col gap-0.5"><span className="text-sm font-medium text-muted">{t('回したときの感度')}</span><span className="text-help text-muted">{t('感度を下げるほど、たくさん回さないと動きません。全部のレイヤーで同じです。')}</span></span>
      <FwChip feature="encoder-sensitivity" />
    </div>
  );
  if (p.locked || value === undefined || sensor === undefined) return null;
  return (
    <div className="mt-3 flex flex-col gap-1.5 border-t border-line pt-3">
      <span className="text-sm font-medium">{t('回したときの感度')}</span>
      <div className="flex flex-wrap gap-1.5">
        {speeds().map((label, i) => (
          <button key={label} aria-pressed={value === i + 1} onClick={() => (p.demo ? setDemoValue(i + 1) : setClicks(sensor, i + 1))}
            className={`rounded-md border px-2.5 py-1 text-[12px] ${value === i + 1 ? 'border-text bg-text text-ground' : 'border-line bg-panel hover:border-text'}`}>{label}</button>
        ))}
      </div>
      <span className="text-help leading-relaxed text-muted">{t('感度を下げるほど、たくさん回さないと動きません。全部のレイヤーで同じです。')}<br />{t('スクロールが速すぎるときや、少し触れただけで動いてしまうときは下げます。')}</span>
    </div>
  );
}

/** The ball's size, for the drawing only: the same buttons as on the module page. */
function BallSize(p: Props) {
  if (p.ballSizes.length < 2) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="text-sm font-medium">{t('ボールの大きさ')}</span>
        {p.ballSizes.map(size => (
          <button key={size} onClick={() => p.onBallSize(size)}
            className={`rounded-md border px-3 py-1.5 text-[13px] ${p.ballMm === size ? 'border-text bg-text text-ground' : 'border-line bg-panel hover:border-text'}`}>{size} mm</button>
        ))}
      </div>
      <span className="text-help leading-relaxed text-muted">{t('図の表示に使います。')}<br />{t('FW の設定は変わりません（このブラウザに保存）。')}</span>
      {p.slot.ballRemoves?.[String(p.ballMm)] !== undefined && <span className="text-xs leading-relaxed text-[#5B4BB7]">{t`${p.ballMm} mm は隣のキー 1 つ分を使います。`}<br />{t('そのキーはキーマップの図からも消えます。')}</span>}
    </div>
  );
}

/** Trackball (runtime-input-processor): pointer, scroll layer and auto mouse layer, as in the screen design. */
function PointerSettings(p: Props) {
  const [error, setError] = useState('');
  const names = p.slot.pointer;
  const {processors: list, loadPointer} = p.ms;
  useEffect(() => {
    if (!p.pointer || p.locked || list) return;
    loadPointer().then(() => setError(''), e => setError((e as Error).message));
  }, [p.pointer, p.locked, list, loadPointer]);
  if (p.demo) return <Muted>{t('デモでは変更できません。')}</Muted>;
  if (!p.pointer || !names) return <NeedsFw feature="trackball" what={t('この FW では、トラックボールの設定を変えられません。')} fallback={t('この FW では、トラックボールの設定を変えられません（runtime-input-processor が必要です）。')} />;
  if (p.locked) return <Muted>{t('変えるには、キーボード側で Studio のロックを解除してください。')}</Muted>;
  if (error) return <Muted>{error}</Muted>;
  if (!list) return <Loading>{t('読み込んでいます…')}</Loading>;
  const move = list.find(x => x.name === names.processor), scroll = names.scroll ? list.find(x => x.name === names.scroll) : undefined;
  if (!move) return <Muted>{t`FW にこのモジュールのポインター（${names.processor}）が見つかりません。`}</Muted>;
  const send = (requests: Record<string, unknown>[]) => {
    const before = list.find(x => requests.some(r => (Object.values(r)[0] as {id: number}).id === x.id));
    if (before) p.ms.setPointer(requests, before).catch(e => setError((e as Error).message));
  };
  const percent = (x: {scaleMultiplier: number; scaleDivisor: number}) => Math.round(x.scaleMultiplier * 100 / Math.max(1, x.scaleDivisor));
  const base = names.scrollDivisor ?? 60;
  const rotate = (d: number) => { void send(pointerSetters.rotation(move.id, d)); if (scroll) void send(pointerSetters.rotation(scroll.id, d)); };
  return (
    <div className="flex flex-wrap items-start gap-5">
      <Group title={t('ポインター')} sub={t('画面の矢印の動き')}>
        <Row title={t('ポインターの速さ')} sub={t('ボールを転がしたときの矢印の速さ')}>
          <NumberField value={percent(move)} min={10} max={400} step={10} unit="%" onCommit={v => void send(pointerSetters.speed(move.id, v))} />
        </Row>
        {/* Up/down against sideways: also how the pointer moves, so in this card. */}
        <BallRatio store={p.paw ?? null} source={p.pawSource ?? 0} stage={p.stage} pending={p.pending} version={p.version} />
        <BallStraighten store={p.straighten ?? null} name={move.name} stage={p.stage} pending={p.pending} version={p.version}
          rotation={move.rotationDegrees} mirrored={move.xInvert !== move.yInvert} onRotate={rotate} unsaved={p.ms.pointerUnsaved}>
          <Row title={t('回す角度')} sub={t('ボールの動きを、この角度だけ回します')}><AngleSlider value={move.rotationDegrees ?? 0} onCommit={rotate} /></Row>
          <Row title={t('上下と左右を入れ替える')} sub={t('縦に転がすと横に動きます')}>
            <Switch checked={!!move.xySwapEnabled} onCheckedChange={on => { void send(pointerSetters.swap(move.id, on)); if (scroll) void send(pointerSetters.swap(scroll.id, on)); }} />
          </Row>
        </BallStraighten>
      </Group>
      {scroll && (
        <Group title={t('スクロール')} sub={t('ボールでページを動かすとき')}>
          <ScrollLayers layers={p.layers} scroll={scroll} list={list} followsTop={!!scroll.activeLayersTop || !!p.features?.includes('rip-alt') || p.demo} onChange={ids => void send(pointerSetters.activeLayers(scroll.id, layersMask(ids, p.layers)))} />
          <Row title={t('スクロールの速さ')} sub={t('100% が出荷時の速さ')}>
            <NumberField value={Math.round(base * 100 / Math.max(1, scroll.scaleDivisor) * scroll.scaleMultiplier)} min={10} max={400} step={10} unit="%"
              onCommit={v => void send(pointerSetters.scale(scroll.id, 1, Math.max(1, Math.round(base * 100 / v))))} />
          </Row>
          <Row title={t('スクロールを逆向きにする')} sub={t`いまの設定：ボールを下へ → ページが${scroll.yInvert ? t('上') : t('下')}へ`}>
            <Switch checked={!scroll.yInvert} onCheckedChange={on => void send(pointerSetters.invert(scroll.id, scroll.xInvert, !on))} />
          </Row>
          <Row title={t('縦だけにスクロールする')} sub={t('斜めに転がしても、縦にだけ動かします')}>
            <Switch checked={scroll.axisSnapMode === 2} onCheckedChange={on => void send(pointerSetters.snap(scroll.id, on ? 2 : 0))} />
          </Row>
          {/* The firmware has y-invert by default (the ball and the page move the other way), and no x-invert. */}
          {scroll.axisSnapMode !== 2 && (
            <Row title={t('横スクロールを逆向きにする')} sub={scroll.xInvert ? t('いまの設定：ボールを右へ → ページが右へ') : t('いまの設定：ボールを右へ → ページが左へ')}>
              <Switch checked={scroll.xInvert} onCheckedChange={on => void send(pointerSetters.invert(scroll.id, on, scroll.yInvert))} />
            </Row>
          )}
        </Group>
      )}
      <Group title={t('オートマウスレイヤー')} sub={t('転がすと、自動でマウスのレイヤーにする')}>
        <Row title={t('使う')}><Switch checked={move.tempLayerEnabled} onCheckedChange={on => void send(pointerSetters.tempLayer(move.id, on))} /></Row>
        {move.tempLayerEnabled && <>
          <Row title={t('切り替えるレイヤー')}><LayerSelect layers={p.layers} value={move.tempLayerLayer} onPick={id => id !== undefined && void send(pointerSetters.tempLayerLayer(move.id, id))} /></Row>
          <Row title={t('切り替わるまでの時間')} sub={t('転がし始めてから')}><NumberField value={move.tempLayerActivationDelayMs} min={0} max={2000} step={10} unit="ms" onCommit={v => void send(pointerSetters.tempLayerOn(move.id, v))} /></Row>
          <Row title={t('元に戻るまでの時間')} sub={t('ボールを止めてから')}><NumberField value={move.tempLayerDeactivationDelayMs} min={50} max={5000} step={50} unit="ms" onCommit={v => void send(pointerSetters.tempLayerOff(move.id, v))} /></Row>
          <p className="py-2 text-[11px] text-muted">{t('キーを押すとすぐ元に戻ります（Shift などの修飾キーでは戻りません）。')}</p>
        </>}
      </Group>
      {/* 動く向きの調整 in an older firmware: folded away, with the version that brings it. */}
      {move.rotationDegrees === undefined && fwSince('ball-direction') && (
        <details className="basis-full text-sm">
          <summary className="cursor-pointer text-help text-muted hover:text-text">{t('動く向きの調整（センサーの付け方に合わせる）')}</summary>
          <div className="mt-2 max-w-[540px] rounded-lg border border-line bg-panel px-[18px] py-1 [&>div:first-child]:border-t-0">
            <Row title={t('回す角度')} sub={t('ボールの動きを、この角度だけ回します')} dim><FwChip feature="ball-direction" /></Row>
            <Row title={t('上下と左右を入れ替える')} sub={t('縦に転がすと横に動きます')} dim><FwChip feature="ball-direction" /></Row>
            {!p.straighten && fwSince('ball-straighten') && <Row title={t('縦の動きをまっすぐにする')} sub={t('上下に転がしたときの横のぶれを小さくします。')} dim><FwChip feature="ball-straighten" /></Row>}
          </div>
        </details>
      )}
    </div>
  );
}

/**
 * The layers on which the ball scrolls, any number of them. With the newer firmware (features rip-alt) only while the
 * keys are on one of them; older firmware counts a layer that is merely on, and the first layer always is.
 */
function ScrollLayers({layers, scroll, list, followsTop, onChange}: {layers: {id: number; name: string}[]; scroll: Processor; list: Processor[]; followsTop: boolean; onChange: (ids: number[]) => void}) {
  const value = maskLayers(scroll.activeLayers, layers);
  const toggle = (id: number) => onChange(value.includes(id) ? value.filter(x => x !== id) : [...value, id]);
  const name = (l: {id: number; name: string}) => `${layers.indexOf(l)} ${l.name}`;
  const first = layers[0], autoMouse = layers.find(l => value.includes(l.id) && list.some(x => x.tempLayerEnabled && x.tempLayerLayer === l.id));
  return (
    <div className="flex flex-col gap-2 border-t border-line py-2.5">
      <div className="flex flex-col gap-0.5"><b className="text-[13px] font-medium">{t('スクロールにするレイヤー')}</b>
        <span className="text-[11px] text-muted">{t('選んだレイヤーの間だけ、ボールがスクロールになります（いくつでも選べます）')}</span></div>
      <div className="flex flex-wrap gap-1.5">
        {layers.map(l => (
          <button key={l.id} aria-pressed={value.includes(l.id)} onClick={() => toggle(l.id)}
            className={`rounded-md border px-2.5 py-1 text-[12px] ${value.includes(l.id) ? 'border-text bg-text text-ground' : 'border-line bg-panel hover:border-text'}`}>{name(l)}</button>
        ))}
      </div>
      <span className="text-[11px] text-muted">{value.length ? t('ほかのレイヤーに切り替えると、ポインターに戻ります。') : t('いまはどのレイヤーでもスクロールしません。')}</span>
      {!followsTop && first && value.includes(first.id) && (
        <span className="text-[11px] leading-relaxed text-warn">{t`この FW では、「${name(first)}」を選ぶと、どのレイヤーでもスクロールになります。`}<br />{fwSince('scroll-layers') ? <span className="inline-flex items-center gap-2">{t`新しい FW では、「${name(first)}」の間だけになります。`}<FwChip feature="scroll-layers" /></span> : t`FW を最新にすると、「${name(first)}」の間だけになります。`}</span>
      )}
      {autoMouse && (
        <span className="text-[11px] leading-relaxed text-warn">{t`「${name(autoMouse)}」は、オートマウスで切り替わるレイヤーです。`}<br />{t('転がし始めはポインターで、切り替わるとスクロールになります。')}</span>
      )}
    </div>
  );
}

function Muted({children}: {children: ReactNode}) { return <p className="text-sm text-muted">{children}</p>; }
function Group({title, sub, children}: {title: string; sub: string; children: ReactNode}) {
  return (
    <div className="min-w-0 flex-[1_1_300px] surface rounded-lg border border-line bg-panel px-[18px] pt-1 pb-2">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 pt-3.5 pb-1.5"><b className="text-[15px] whitespace-nowrap">{title}</b><span className="text-help text-muted">{sub}</span></div>
      {children}
    </div>
  );
}
/** `dim`: not in this firmware (the name in grey, a version chip instead of the control). */
function Row({title, sub, dim, children}: {title: string; sub?: string; dim?: boolean; children: ReactNode}) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line py-2.5">
      <div className="flex flex-col gap-0.5"><b className={`text-[13px] font-medium ${dim ? 'text-muted' : ''}`}>{title}</b>{sub && <span className="text-[11px] text-muted">{sub}</span>}</div>
      {children}
    </div>
  );
}
/** A number committed on blur or Enter, kept within min–max. */
function NumberField({value, min, max, step, unit, label, onCommit}: {value: number; min: number; max: number; step: number; unit: string; label?: string; onCommit: (v: number) => void}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => { const v = Math.round(Number(text)); if (!Number.isFinite(v)) { setText(String(value)); return; } const c = Math.min(max, Math.max(min, v)); setText(String(c)); if (c !== value) onCommit(c); };
  return (
    <label className="flex items-center gap-1.5 text-[13px]" title={label}>
      <input type="number" inputMode="numeric" min={min} max={max} step={step} value={text} onChange={e => setText(e.target.value)} onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') commit(); }} className="w-[72px] rounded-md border border-line bg-panel px-2 py-1 text-right" />
      {unit}
    </label>
  );
}
function LayerSelect({layers, value, none, onPick}: {layers: {id: number; name: string}[]; value: number | undefined; none?: string; onPick: (id: number | undefined) => void}) {
  return (
    // -1 stands for "none" (layer ids are 0 and up).
    <Pick label={none ?? t('レイヤー')} value={value ?? -1} onPick={v => onPick(v < 0 ? undefined : v)}
      options={[...(none ? [[-1, none] as const] : []), ...layers.map((l, i) => [l.id, `${i} ${l.name}`] as const)]} />
  );
}

/**
 * The angle the ball's movement is turned by, −180〜180°: dragged, 1° at a time (a sensor mounted a little askew);
 * clicked without dragging, it goes to the nearest 45° (a module turned by quarters). Sent when let go, not while
 * dragging. The arrow keys move it 1° at a time.
 */
function AngleSlider({value, onCommit}: {value: number; onCommit: (degrees: number) => void}) {
  const [v, setV] = useState(value);
  // The angle last sent: the keyboard's read-back is shown only once it has caught up with it.
  const sent = useRef<number | null>(null);
  useEffect(() => { if (sent.current === null || sent.current === value) { sent.current = null; setV(value); } }, [value]);
  const down = useRef<number | null>(null), moved = useRef(false);
  const commit = (d: number) => { const x = Math.max(-180, Math.min(180, Math.round(d))); setV(x); if (x !== (sent.current ?? value)) { sent.current = x; onCommit(x); } };
  return (
    <div className="flex items-center gap-2.5">
      <input type="range" min={-180} max={180} step={1} value={v} aria-label={t('回す角度')} aria-valuetext={`${v}°`} list="angle-ticks"
        className="w-[180px] accent-[var(--text)]"
        onPointerDown={e => { down.current = e.clientX; moved.current = false; }}
        onPointerMove={e => { if (down.current !== null && Math.abs(e.clientX - down.current) > 3) moved.current = true; }}
        onPointerUp={e => { const x = Number((e.target as HTMLInputElement).value); down.current = null; commit(moved.current ? x : Math.round(x / 45) * 45); }}
        onKeyUp={e => commit(Number((e.target as HTMLInputElement).value))}
        onChange={e => setV(Number(e.target.value))} />
      <datalist id="angle-ticks">{[-180, -135, -90, -45, 0, 45, 90, 135, 180].map(d => <option key={d} value={d} />)}</datalist>
      <span className="w-11 text-right text-[13px] tabular-nums">{v}°</span>
    </div>
  );
}
