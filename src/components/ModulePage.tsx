import {useState} from 'react';
import {Waiting} from './ui/loading';
import type {KeyboardDefinition} from '../lib/definitions';
import {ballModule, ballSize, encoderPush, hasPushChoice, moduleName as nameOf, setBallSize, setEncoderPush, type SocketState} from '../lib/modules-view';
import {Switch} from './ui/switch';
import type {ModuleChanges} from '../lib/use-module-changes';
import {ModuleIcon} from './ModuleIcon';
import {t} from '../lib/i18n';
import {RadioGroup, RadioGroupCard} from './ui/radio-group';
import {Tip} from './ui/tooltip';
import {ExternalIcon} from './ExternalIcon';

interface Props {
  definition: KeyboardDefinition; device: string; sockets: SocketState[]; known: boolean; moduleError: string;
  locked: boolean;
  /** The keymap or the modules are still being read (what, to show): a module changes keys too, so none can be picked yet. */
  waiting: string | null;
  /** The picked modules (saved, discarded and counted by the header's 「保存」). */
  mc: ModuleChanges;
  onBallChange: () => void; onOpenKeymap: () => void;
}

const halfName = {left: t('左側'), right: t('右側')};

/** モジュール (screen design): which module each socket has, and the ball size for drawing. */
export function ModulePage(p: Props) {
  const modules = p.definition.modules ?? [];
  const moduleName = (type: string | null) => nameOf(p.definition, type);
  const sizes = ballModule(p.definition)?.ballSizes ?? [];
  const {descriptor, choice, busy, message, writesFor} = p.mc;
  const [, setBall] = useState(0);

  if (p.locked) return <Page guide={p.definition.links.moduleSwap}><p className="text-sm text-muted">{t('モジュールの設定には、キーボード側で Studio のロックを解除してください。')}</p></Page>;
  if (!p.mc.available) return <Page guide={p.definition.links.moduleSwap}><p className="text-sm text-muted">{t('キーボードにつなぐと、モジュールを切り替えられます。')}</p></Page>;

  return (
    <Page mc={p.mc} guide={p.definition.links.moduleSwap}>
      {(message || p.moduleError) && <p className="rounded-md border border-line bg-panel px-4 py-2.5 text-[13px]">{message || p.moduleError}</p>}
      <Waiting text={p.waiting}>
      <div className="flex flex-wrap items-start gap-6">
        {p.sockets.map(s => {
          const fw = descriptor?.sides.find(x => x.side === s.slot.half)?.slots[s.slot.zeroshift.slot];
          const offered = modules.filter(m => !fw || fw.modes.some(x => x.id === m.zeroshiftMode));
          const picked = choice[s.slot.id] ?? s.savedType;
          const mm = ballSize(p.definition, p.device, s.slot.half);
          const failed = p.mc.failed.includes(s);
          const restart = s.savedType !== s.type;
          return (
            <section key={s.slot.id} className="flex min-w-0 flex-[1_1_480px] flex-col gap-5 surface rounded-lg border border-line bg-panel px-4 py-5 sm:px-7 sm:py-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[17px] font-bold">{halfName[s.slot.half]}</h2>
                {!p.known ? null : s.missing ? <Badge tone="muted">{t('つながっていません')}</Badge> : failed ? <Badge tone="error">{t('起動していません')}</Badge>
                  : restart ? <Badge tone="warn">{t('保存済み ・ 再起動すると有効')}</Badge> : <Badge tone="ok">{t('起動中')}</Badge>}
              </div>
              {s.missing && (
                <p className="text-help leading-relaxed text-muted">
                  {t`${halfName[s.slot.half]}がつながっていないので、モジュールを変えられません。`}<br />
                  {t('電源を入れてつながると、自動で読み直します。')}
                </p>
              )}
              {failed && (
                <p className="glow glow-accent rounded-md px-4 py-3 text-[13px] leading-relaxed">
                  <strong className="text-accent-text">{t`保存されている「${moduleName(s.savedType)}」を起動できませんでした。`}</strong><br />
                  {t('付けているモジュールと、ここで選んでいるモジュールが違うかもしれません。')}<br />
                  {t('付けているモジュールを選んで保存し、その側を再起動してください。')}
                </p>
              )}
              <RadioGroup className="grid grid-cols-3 gap-2" aria-label={t`${halfName[s.slot.half]}のモジュール`} value={picked === undefined ? '' : String(picked)}
                disabled={!p.known || s.missing || busy} onValueChange={v => { const m = offered.find(x => String(x.type) === v); if (m) p.mc.pick(s.slot.id, m.type); }}>
                {offered.map(m => {
                  const on = picked === m.type;
                  return (
                    <RadioGroupCard key={m.type} value={String(m.type)}
                      className={`relative flex flex-col items-center gap-2 rounded-lg border px-2 pt-3.5 pb-2.5 text-xs disabled:opacity-50 ${on ? 'border-text bg-ground shadow-[inset_0_0_0_1px_var(--text)] [--icon-face:var(--ground)]' : 'border-line bg-panel hover:border-text'}`}>
                      <span className={on ? 'text-accent-text drop-shadow-[0_0_6px_rgba(154,0,0,.45)]' : 'text-muted'}><ModuleIcon type={m.type} size={64} /></span>
                      <span>{m.name}</span>
                      {on && <span className="absolute top-2 right-2 size-2.5 rounded-full bg-text" />}
                    </RadioGroupCard>
                  );
                })}
              </RadioGroup>
              {picked === 'trackball' && sizes.length > 0 && (
                <Detail>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-sm font-medium">{t('ボールの大きさ')}</span>
                    {sizes.map(size => (
                      <button key={size} onClick={() => { setBallSize(p.device, s.slot.half, size); setBall(v => v + 1); p.onBallChange(); }}
                        className={`rounded-md border px-3 py-1.5 text-[13px] ${mm === size ? 'border-text bg-text text-ground' : 'border-line bg-panel hover:border-text'}`}>{size} mm</button>
                    ))}
                  </div>
                  <span className="text-help leading-relaxed text-muted">{t('図の表示に使います。')}<br />{t('FW の設定は変わりません（このブラウザに保存）。')}</span>
                  {s.slot.ballRemoves?.[String(mm)] !== undefined && <span className="text-xs leading-relaxed text-[#5B4BB7]">{t`${mm} mm は隣のキー 1 つ分を使います。`}<br />{t('そのキーはキーマップの図からも消えます。')}</span>}
                </Detail>
              )}
              {(picked === 'encoder-v' || picked === 'encoder-h') && (
                <Detail>
                  <span className="flex flex-col gap-1.5 text-[13px]">
                    <span>{picked === 'encoder-v' ? t('↻　右に回す ・ ↺　左に回す') : t('↑　上に回す ・ ↓　下に回す')}</span>
                    {(!hasPushChoice(picked) || encoderPush(p.device, s.slot.half)) && <span>{t('●　押し込む')}</span>}
                  </span>
                  {hasPushChoice(picked) && <>
                    <label className="flex items-center justify-between gap-4 border-t border-line pt-3 text-sm">
                      <span className="flex flex-col gap-0.5"><span className="font-medium">{t('押し込みのあるエンコーダー')}</span>
                        <span className="text-help text-muted">{t('4mple Lab で頒布しているエンコーダーは、押し込みがありません。')}</span></span>
                      <Switch checked={encoderPush(p.device, s.slot.half)} onCheckedChange={on => { setEncoderPush(p.device, s.slot.half, on); setBall(v => v + 1); p.onBallChange(); }} />
                    </label>
                    <span className="text-help leading-relaxed text-muted">{t('押し込みのあるものを付けたときだけオンにします。オフのときは、キーマップに押し込みを出しません。')}<br />{t('FW の設定は変わりません（このブラウザに保存）。')}</span>
                  </>}
                </Detail>
              )}
              {choice[s.slot.id] && choice[s.slot.id] !== s.savedType && (
                <p className="text-help leading-relaxed text-muted">
                  {t`保存すると、${moduleName(choice[s.slot.id])}で使わないキーは「何もしない」に、`}<br />{t`使うようになるキーは FW の初期の割り当てに戻します（${writesFor(s).length} か所）。`}
                </p>
              )}
              {picked && <p className="text-[13px] leading-relaxed">
                {picked === 'trackball' ? t('ポインターの速さ・スクロール・オートマウスレイヤーなどの設定は、') : t('回したとき・押したときなどの動作は、')}<br />
                <button className="link" onClick={p.onOpenKeymap}>{t('キーマップ')}</button>{t('の図でこのモジュールを押して、「選んだキーの役割」の欄で変えます。')}
              </p>}
            </section>
          );
        })}
      </div>
      </Waiting>
    </Page>
  );
}

function Badge({tone, children}: {tone: 'ok' | 'warn' | 'error' | 'muted'; children: React.ReactNode}) {
  return <span className={`chip ${{ok: 'chip-ok', warn: 'chip-warn', error: 'chip-accent', muted: 'chip-muted'}[tone]}`}>{children}</span>;
}
function Detail({children}: {children: React.ReactNode}) {
  return <div className="flex flex-col gap-3 rounded-lg border border-line bg-ground/40 p-5">{children}</div>;
}

function Page({children, mc, guide}: {children: React.ReactNode; mc?: ModuleChanges; guide?: string}) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <h1 className="text-[24px] leading-tight font-bold tracking-[-0.01em]">{t('モジュール')}</h1>
          {mc?.available && (
            <Tip label={t('モジュールの状態を読み直す')}>
              <button aria-label={t('モジュールの状態を読み直す')} onClick={mc.reload}
                className="flex size-8 items-center justify-center rounded-md text-muted hover:bg-ground hover:text-text">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 7a9 9 0 1 0 1 8" /><path d="M20 2v5h-5" /></svg>
              </button>
            </Tip>
          )}
          {mc?.watching && <span className="text-help text-muted">{t('再起動を待っています（自動で読み直します）')}</span>}
        </div>
        <p className="text-help leading-relaxed text-muted">{t('付けているモジュールを選びます。FW を書き換えずに切り替わります。')}</p>
        {/* How to take a module off and put another on (keyboard.json links.moduleSwap). */}
        {guide && (
          <a href={guide} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 self-start text-help text-muted hover:text-text hover:underline">
            {t('モジュールの付け替え方')}<ExternalIcon size={12} />
          </a>
        )}
      </div>
      {/* Settings first, then the swap: the half starts with the new module when it is switched on again.
          Drawn like the docs site's asides (a note: coloured edge, light tint, a title with an icon). */}
      <aside className="flex flex-col gap-2 rounded-md border-l-4 border-[#5B7FD6] bg-[color-mix(in_srgb,#5B7FD6_10%,transparent)] px-5 py-4">
        <span className="flex items-center gap-2 text-[13px] font-bold text-[color-mix(in_srgb,#5B7FD6_70%,var(--text))]">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 8h.01" /></svg>
          {t('付け替えの手順')}
        </span>
        <ol className="flex flex-col gap-1 text-[13px] leading-relaxed">
          <li>{t('1. 付けるモジュールを選んで、画面の右上の保存ボタンで保存する')}</li>
          <li>{t('2. その側の電源を切って、モジュールを付け替える')}</li>
          <li>{t('3. 電源を入れる（新しいモジュールで動きます。この画面も自動で切り替わります）')}</li>
        </ol>
      </aside>
      {children}
    </div>
  );
}
