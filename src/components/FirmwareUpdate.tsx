/**
 * Updates both halves over USB, one after the other: the connected central (rebooted into the serial bootloader through
 * Studio), then the peripheral (asked on its own USB serial port). The steps are zmk-feature-web-firmware-updater's Updater
 * (src/lib/web-firmware-updater/updater.ts); this is keeb-studio's screen for them. Rendered by App above everything, since the
 * central's reboot ends the Studio connection and with it the connected screens.
 */
import {useEffect, useMemo, useReducer, useRef, type CSSProperties} from 'react';
import {t} from '../lib/i18n.ts';
import {HalfPicture as Half, type KeyboardDrawing} from './HalfPicture';
import {SOFTDEVICE_NAME} from '../lib/web-firmware-updater/serial-dfu.ts';
import {Updater} from '../lib/web-firmware-updater/updater.ts';
import {isMac} from '../lib/web-firmware-updater/web-firmware-updater.ts';
import type {ReadyFirmware, Side} from '../lib/lism-fw.ts';
import type {SelfCall} from '../lib/web-firmware-updater/self-update.ts';

export interface UpdatePlan {
  keyboard: string;
  /** The keymap screen's drawing (keys and modules) when the update started, for the halves' pictures. */
  drawing?: KeyboardDrawing;
  /** Where firmware.json is (the firmware's update source, else the keyboard definition's pages); null when the files were chosen by hand. */
  folder: string | null;
  /** The keyboard's product name (a list for another keyboard is refused). */
  product?: string;
  /** Chosen by hand (a test build): used instead of downloading. */
  files?: Partial<Record<Side, ReadyFirmware>>;
  /** Erase both halves' settings before writing. */
  wipe: boolean;
  /** The half Studio is connected to. */
  central: Side;
  /** Where the application area ends (the settings storage starts): a longer image is refused. */
  appEnd?: number;
  /** The firmware updates itself over this connection (its features have "self1"); `relay`: the other half through the central. */
  self?: {call: SelfCall; relay: boolean};
  /** Reboot the central into the serial bootloader (Studio, while still connected). */
  rebootCentral: (wipe: boolean) => Promise<void>;
  /** The demo: the same steps with nothing written (`tag`: the version it pretends to write). */
  demo?: {tag: string; self?: boolean};
  /** After a self-update: the halves' versions, read over the port the connected half came back on. */
  verify?: (port: SerialPort | null) => Promise<Partial<Record<Side, string>>>;
}

const halfName = (s: Side) => (s === 'right' ? t('右手') : s === 'left' ? t('左手') : t('キーボード'));

export function FirmwareUpdate({plan, onClose}: {plan: UpdatePlan; onClose: () => void}) {
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const updater = useMemo(() => new Updater(plan, rerender), [plan]);
  // Once: React's StrictMode runs effects twice while developing (Updater.start ignores a second call too).
  const started = useRef(false);
  useEffect(() => { if (!started.current) { started.current = true; void updater.start(); } }, [updater]);

  const {step, error} = updater;
  const peripheral = updater.peripheral ?? plan.central;
  // A stage that failed has stopped: 「やめる」 and 「もう一度」 show again (a failed write kept them hidden).
  const busy = !error && (step.at === 'prepare' || step.at === 'reboot' || step.at === 'write' || step.at === 'apply' || step.at === 'verify');
  const tag = updater.firmware.right?.tag ?? updater.firmware.left?.tag ?? updater.firmware.unibody?.tag;
  const sd = updater.firmware[plan.central]?.image.start;
  const percent = step.at === 'write' && step.progress ? Math.round((step.progress.sent / step.progress.total) * 100) : 0;

  /** Where each half is: waiting, its turn (with what is happening), or done. */
  const stateOf = (side: Side): {state: 'wait' | 'now' | 'done'; label: string} => {
    if (step.at === 'apply' && step.side === side) return {state: 'now', label: t('書き換え中')};
    if (step.at === 'verify') return {state: 'now', label: t('確認中')};
    if (step.at === 'done' || updater.done.includes(side)) return {state: 'done', label: t('完了')};
    // Before a half is named (preparing), the connected one is the one at work.
    const now = 'side' in step ? step.side === side : side === plan.central;
    if (!now) return {state: 'wait', label: t('待機')};
    const label = step.at === 'prepare' ? t('準備中') : step.at === 'reboot' ? t('書き込みモードへ') : step.at === 'pick' ? t('許可待ち')
      : step.at === 'write' ? (step.progress?.phase === 'erase' ? t('前の FW を消去') : `${percent}%`) : step.at === 'plug' ? t('USB でつなぐ') : '';
    return {state: 'now', label};
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-labelledby="web-firmware-updater-title">
      <div className="surface flex w-full max-w-2xl flex-col gap-6 rounded-xl border border-line bg-panel px-6 py-7 sm:px-8">
        <header className="flex flex-col gap-2">
          <div className="text-[11px] font-bold tracking-[0.2em] text-muted">FIRMWARE · USB</div>
          <h2 id="web-firmware-updater-title" className="text-lg leading-tight font-bold">{plan.wipe ? t('設定を消して最新にする') : plan.files ? t('選んだ FW を書き込む') : t('FW を最新にする')}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {tag && <span className="chip chip-muted font-mono">{tag}</span>}
            {sd && <span className="chip chip-muted">{SOFTDEVICE_NAME[sd]}</span>}
            {plan.wipe && <span className="chip chip-accent">{t('設定を消す')}</span>}
            {plan.demo && <span className="chip chip-warn">{t('デモ')}</span>}
          </div>
        </header>

        <div className="grid grid-cols-2 gap-3">
          {(['left', 'right'] as const).map(side => {
            // In the order they are written: a self-update does the other half first.
            const first = (plan.self?.relay || plan.demo?.self) && !plan.wipe ? peripheral : plan.central;
            const {state, label} = stateOf(side), order = side === first ? 1 : 2;
            return (
              <div key={side} className={`flex flex-col gap-3 rounded-lg border px-4 py-4 transition-colors ${state === 'now' ? 'glow' : 'border-line'} ${state === 'wait' ? 'text-muted' : ''}`}
                style={state === 'now' ? {'--chip': 'var(--state-on)'} as CSSProperties : undefined}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] tracking-[0.12em] text-muted">{`0${order} · ${side.toUpperCase()}`}</span>
                  <span className={`chip ${state === 'done' ? 'chip-ok' : state === 'now' ? '' : 'chip-muted'}`} style={state === 'now' ? {'--chip': 'var(--state-on)'} as CSSProperties : undefined}>{label}</span>
                </div>
                <HalfPicture drawing={plan.drawing} side={side as 'left' | 'right'} dim={state === 'wait'} done={state === 'done'} />
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-bold">{halfName(side)}</span>
                  {side === plan.central && <span className="text-help text-muted">{t('いまつないでいる側')}</span>}
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-line">
                  <div className="h-full rounded-full bg-state-on transition-[width] duration-200" style={{width: state === 'done' || (state === 'now' && step.at === 'apply') ? '100%' : state === 'now' && step.at === 'write' ? `${percent}%` : '0%'}} />
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-lg border border-line bg-ground px-4 py-3.5 text-[13px] leading-relaxed whitespace-pre-line">
          {step.at === 'prepare' && t('最新の FW を準備しています…')}
          {step.at === 'reboot' && t`${halfName(step.side)}を書き込みモードにしています…`}
          {step.at === 'pick' && step.why === 'bootloader' && <>{t`書き込みを始めるには、ブラウザで${halfName(step.side)}への接続を許可します。「許可して書き込む」を押し、出てきた一覧の項目を選んで「接続」を押すと、書き込みが始まります。`}{'\n'}<span className="text-help text-muted">{t('この許可は最初の 1 回だけです。書き込み中のキーボードは使えないので、マウスやほかのキーボードで選んでください。')}</span></>}
          {step.at === 'pick' && step.why === 'keyboard' && <>{t`${halfName(step.side)}に書き込むには、ブラウザで${halfName(step.side)}への接続を許可します。「許可して続ける」を押し、出てきた一覧の項目を選んで「接続」を押してください。`}{'\n'}<span className="text-help text-muted">{t('この許可は最初の 1 回だけです。書き込み中のキーボードは使えないので、マウスやほかのキーボードで選んでください。')}</span></>}
          {step.at === 'write' && step.via === 'relay' && <>{t`${halfName(plan.central)}を通して、${halfName(step.side)}に無線で送っています。両手とも電源を切らないでください。`}{'\n'}<span className="text-help text-muted">{updater.peripheralCable ? t`${halfName(step.side)}は、${halfName(plan.central)}のあとで USB でつないで送ります。` : t`${halfName(step.side)}のケーブルは要りません。送り終えると${halfName(step.side)}が再起動し、続けて${halfName(plan.central)}を更新します。`}</span></>}
          {step.at === 'write' && step.via === 'usb' && t`${halfName(step.side)}に送っています。ケーブルを抜かないでください。送り終えると再起動します。`}
          {step.at === 'write' && step.via === 'studio' && <>{t`${halfName(step.side)}に送っています。ケーブルを抜かないでください。送り終えると再起動します。`}{'\n'}<span className="text-help text-muted">{t`再起動すると${halfName(step.side)}との接続が切れて、後ろの画面はトップに戻ります。この画面はそのまま続きます。`}</span></>}
          {step.at === 'write' && !step.via && (step.progress?.phase === 'erase' ? t`${halfName(step.side)}の前の FW を消しています。ケーブルを抜かないでください。` : t`${halfName(step.side)}に書き込んでいます。ケーブルを抜かないでください。`)}
          {'side' in step && step.side === plan.central && (step.at === 'reboot' || step.at === 'pick' || (step.at === 'write' && !step.via)) && <>{'\n'}<span className="text-help text-muted">{t`書き込みモードにすると、${halfName(plan.central)}との接続が切れて、後ろの画面はトップに戻ります。この画面はそのまま続きます。`}</span></>}
          {!plan.demo && isMac() && (step.at === 'reboot' || (step.at === 'write' && !step.via)) && <>{'\n'}<span className="text-help text-muted">{t('Mac で「ディスクの不正な取り出し」と出ることがありますが、問題ありません。')}</span></>}
          {step.at === 'apply' && <>{t`${halfName(step.side)}が新しい FW に書き換えています。終わるまで、ケーブルを抜かず、電源も切らないでください（あと約 ${step.left} 秒）。`}{'\n'}<span className="text-help text-muted">{t`途中で電源が切れると、${halfName(step.side)}は書き込みモードになります。そのときは、出てきたドライブに${halfName(step.side)}用の .uf2 をコピーすると戻せます。`}</span></>}
          {step.at === 'verify' && t`${halfName(plan.central)}につなぎ直して、版を確かめています…`}
          {step.at === 'plug' && <>{t`${halfName(plan.central)}は終わりました。`}{'\n'}{t`${halfName(plan.central)}のケーブルを外して、${halfName(step.side)}を USB でつないでください。つなぐと自動で始まります（始まらないときは「${halfName(step.side)}をつないだ」を押してください）。`}{'\n'}<span className="text-help text-muted">{t`${halfName(plan.central)}を外しても、この画面はそのまま続きます（後ろの画面はトップのままです）。`}</span></>}
          {step.at === 'done' && <>{t`両手とも ${tag ?? ''} にしました。`}{'\n'}{updater.verified ? t('左右の版も確かめました。') : t`${halfName(plan.central)}をつなぎ直すと、左右の版を確かめられます。`}{plan.wipe && <>{'\n'}{t('設定を消したので、パソコンとの Bluetooth の登録もやり直してください。')}</>}</>}
        </div>
        {plan.demo && <p className="-mt-3 text-help text-muted">{t('デモです。キーボードには何も書き込みません。')}</p>}
        {error && <p className="-mt-2 text-[13px] leading-relaxed text-accent-text" role="alert">{error}</p>}

        <div className="flex flex-wrap justify-end gap-2.5">
          {step.at !== 'done' && !busy && <button className="rounded-md border border-line px-4 py-2 text-[13px] hover:border-text" onClick={onClose}>{t('やめる')}</button>}
          {error && !busy && <button className="rounded-md border border-line px-4 py-2 text-[13px] hover:border-text" onClick={() => void updater.retry()}>{t('もう一度')}</button>}
          {step.at === 'write' && step.via === 'relay' && !error && !updater.peripheralCable && <button className="rounded-md border border-line px-4 py-2 text-[13px] hover:border-text" onClick={() => updater.usePeripheralCable()}>{t`${halfName(step.side)}を USB でつないで送る（速い）`}</button>}
          {step.at === 'pick' && <button className="rounded-md bg-text px-4 py-2 text-[13px] font-bold text-ground" onClick={() => void updater.pick()}>{step.why === 'bootloader' ? t('許可して書き込む') : t('許可して続ける')}</button>}
          {step.at === 'plug' && <button className="rounded-md bg-text px-4 py-2 text-[13px] font-bold text-ground" onClick={() => void updater.peripheralPlugged()}>{t`${halfName(step.side)}をつないだ`}</button>}
          {step.at === 'done' && <button className="rounded-md bg-text px-4 py-2 text-[13px] font-bold text-ground" onClick={onClose}>{t('閉じる')}</button>}
        </div>
      </div>
    </div>
  );
}

/** One half, drawn from the keyboard's layout (the keymap screen's drawing). Dim while waiting; a check mark once written. */
function HalfPicture({drawing, side, dim, done}: {drawing?: KeyboardDrawing; side: 'left' | 'right'; dim: boolean; done: boolean}) {
  return (
    <div className={`relative ${dim ? 'opacity-45' : ''}`}>
      {drawing
        ? <Half drawing={drawing} side={side} className="pointer-events-none mx-auto w-full max-w-[220px] [--keyboard-height:92px]" />
        : <div className="h-[92px]" />}
      {done && (
        <svg viewBox="-12 -12 24 24" className="absolute right-1 bottom-0 size-7" aria-hidden="true">
          <circle r={11} fill="var(--panel)" stroke="currentColor" strokeWidth="1.4" />
          <path d="M-5 0.5l3.3 3.3L5.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </div>
  );
}
