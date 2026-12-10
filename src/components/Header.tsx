import {useEffect, useRef, useState, type ReactNode} from 'react';
import type {Key} from '@4mplelab/keebline';
import {bounds} from '../lib/bounds';
import {t} from '../lib/i18n';
import {Popover, PopoverAnchor, PopoverContent} from './ui/popover';
import {Tip} from './ui/tooltip';

export interface Notice {id: string; title: string; body: string; link?: {label: string; onClick: () => void}}

interface Props {
  appName: string; deviceName: string; known: boolean; demo: boolean;
  transport: 'usb' | 'ble' | 'mock' | null; state: string | null; statusText: string;
  battery?: {left?: number; right?: number};
  locked: boolean; unlock: {keys: Key[]; hold: number[]; press: number | null} | null;
  notices: Notice[];
  onReconnect?: () => void; onLeave: () => void;
  /** Back to the start screen (the app name). */
  onHome: () => void;
  /** Opens the menu on narrow screens (the button is hidden where the menu is always shown). */
  onMenu?: () => void;
  /** Saving (shown only while something is unsaved). */
  save?: ReactNode;
  /** 元に戻す・やり直す and 「表示」 (HeaderTools), left of the save button. */
  tools?: ReactNode;
  /** This app's help (HelpPage, in a new tab). */
  onHelp?: () => void;
}

/** Header of the screen design: app ・ keyboard, connection icon, battery | lock chip, notices. */
export function Header(p: Props) {
  const [open, setOpen] = useState<'conn' | 'lock' | 'bell' | null>(null);
  const toggle = (which: typeof open) => setOpen(o => (o === which ? null : which));
  const ready = p.state === 'ready' || p.state === 'locked';
  const via = p.transport === 'usb' ? 'USB' : p.transport === 'ble' ? 'BLE' : '';
  return (
    <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-line bg-panel/85 px-4 py-2.5 backdrop-blur-md sm:px-6">
      <div className="flex min-w-0 items-center gap-4">
        {p.onMenu && (
          <button onClick={p.onMenu} aria-label={t('メニュー')} className="-ml-2 flex size-9 items-center justify-center rounded-md text-muted hover:text-text lg:hidden">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
        )}
        <button onClick={p.onHome} title={t('キーボードの選択に戻る')} className="hidden whitespace-nowrap font-bold hover:underline sm:block">{p.appName}</button>
        <div className="flex min-w-0 items-center gap-2.5 sm:border-l sm:border-line sm:pl-4">
          <span className="text-[15px] font-bold">{p.deviceName}</span>
          {!p.known && <span className="text-help text-muted">{t('（機種定義なし）')}</span>}
          {p.demo && <Tip label={t('保存しても、実物のキーボードには何も書き込みません。')}><span className="chip chip-warn">{t('デモ')}</span></Tip>}
          <Pop open={open === 'conn'} onClose={() => setOpen(null)} align="left"
            button={
              <IconButton label={p.demo ? t('デモ用の仮のキーボードです') : t`接続：${via} で${p.statusText}（詳しく）`} onClick={() => toggle('conn')}
                tone={p.demo ? 'muted' : 'link'}
                icon={p.transport === 'usb'
                  ? <path d="M12 2v14M8 6l4-4 4 4M7 12v3l5 3 5-3v-3M12 22a2 2 0 100-4 2 2 0 000 4z" />
                  : <path d="M7 7l10 10-5 5V2l5 5L7 17" />}
                badge={!p.demo && <span className={`absolute right-1 bottom-1 size-[7px] rounded-full border-[1.5px] border-panel ${ready ? 'bg-[#2E8B57]' : 'bg-[#C9A227]'}`} />} />
            }>
            <span className="text-sm font-bold">{p.demo ? t('デモ用の仮のキーボードです') : t`${via} で${p.statusText}`}</span>
            {p.demo && <span className="text-help leading-relaxed text-muted">{t('すべての画面を試せます。保存しても、実物のキーボードには何も書き込みません。')}<br />{t('キーボードの選択に戻ると、デモは最初の状態に戻ります。')}</span>}
            {!p.demo && <span className="text-help leading-relaxed text-muted">{p.deviceName}{p.transport === 'ble' && <><br />{t('USB でもつなげます。USB のほうが読み込みが速くなります。')}</>}</span>}
            <div className="flex gap-2">
              {!p.demo && p.onReconnect && <SmallButton onClick={() => { setOpen(null); p.onReconnect!(); }}>{t('つなぎ直す')}</SmallButton>}
              <SmallButton onClick={() => { setOpen(null); p.onLeave(); }}>{p.demo ? t('キーボードの選択に戻る') : t('切断')}</SmallButton>
            </div>
          </Pop>
          {p.battery && (p.battery.left !== undefined || p.battery.right !== undefined) && (
            <span className="whitespace-nowrap text-help text-muted">
              {(['left', 'right'] as const).flatMap(h => p.battery![h] !== undefined ? [t`${h === 'left' ? t('左') : t('右')} ${p.battery![h]}%`] : []).join(t(' ・ '))}
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {p.tools}
        {p.save}
        {p.locked && (
          <Pop open={open === 'lock'} onClose={() => setOpen(null)} align="right" wide
            button={
              <span className="chip chip-warn py-1 pr-1.5 pl-3">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>
                <span>{t('ロック中')}</span><span className="max-[900px]:hidden">{t('・キーボードで解除してください')}</span>
                <button aria-label={t('解除のしかた')} onClick={() => toggle('lock')} className="size-5 rounded-full border border-current text-[11px] font-bold">i</button>
              </span>
            }>
            <span className="text-[15px] font-bold">{t('キーボードでロックを解除してください')}</span>
            {p.unlock?.press !== null && p.unlock ? (
              <>
                <span className="text-[13px] leading-[1.8]">
                  {p.unlock.hold.length ? <>{t('黒い枠のキーを押したまま、')}<br />{t('赤いキーを 1 回押すと、設定を変更できます。')}</> : <>{t('赤いキーを 1 回押すと、設定を変更できます。')}</>}
                </span>
                <UnlockMap keys={p.unlock.keys} hold={p.unlock.hold} press={p.unlock.press} />
              </>
            ) : <span className="text-[13px] leading-[1.8]">{t('キーマップの「Studio Unlock」のキーを押すと、設定を変更できます。')}</span>}
            <span className="text-help leading-relaxed text-muted">{t('ほかの人に勝手に変えられないよう、つないだときはロックされています。')}<br />{t('解除すると、この表示は消えます。')}</span>
          </Pop>
        )}
        {p.onHelp && <IconButton label={t('Keeb Studio の使い方（別のタブで開く）')} onClick={p.onHelp} tone="muted"
          icon={<><circle cx="12" cy="12" r="9.5" /><path d="M9.6 9.3a2.5 2.5 0 014.9.7c0 1.7-2.5 2.3-2.5 3.8" /><path d="M12 17.2h.01" /></>} />}
        {/* Always there (a fixed place); the red dot shows when there is something new. */}
        {(
          <Pop open={open === 'bell'} onClose={() => setOpen(null)} align="right"
            button={
              <IconButton label={p.notices.length ? t`お知らせ ${p.notices.length} 件` : t('お知らせ')} onClick={() => toggle('bell')} tone={p.notices.length ? undefined : 'muted'}
                icon={<><path d="M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 003.4 0" /></>}
                badge={p.notices.length ? <span className="absolute top-1 right-1 size-2 rounded-full bg-accent shadow-[0_0_6px_rgba(154,0,0,.6)]" /> : undefined} />
            }>
            {p.notices.length === 0 && <span className="text-[13px] text-muted">{t('お知らせはありません。')}</span>}
            {p.notices.map(n => (
              <div key={n.id} className="flex flex-col gap-1.5 border-line [&:not(:first-of-type)]:mt-1 [&:not(:first-of-type)]:border-t [&:not(:first-of-type)]:pt-3">
                <span className="text-sm font-bold">{n.title}</span>
                <span className="text-[13px] leading-relaxed">{n.body}</span>
                {n.link && <button className="self-start text-[13px] text-accent-text underline" onClick={() => { setOpen(null); n.link!.onClick(); }}>{n.link.label}</button>}
              </div>
            ))}
          </Pop>
        )}
      </div>
    </header>
  );
}

/** An icon on its own: no frame, a light background under the pointer. */
function IconButton({label, onClick, tone, icon, badge}: {label: string; onClick: () => void; tone?: 'link' | 'muted'; icon: ReactNode; badge?: ReactNode}) {
  return (
<Tip label={label}>
    <button aria-label={label} onClick={onClick}
      className={`relative flex h-8 w-[34px] items-center justify-center rounded-md hover:bg-ground ${tone === 'link' ? 'text-[#165A88]' : tone === 'muted' ? 'text-muted' : ''}`}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon}</svg>
      {badge}
    </button></Tip>
  );
}
function SmallButton({onClick, children}: {onClick: () => void; children: ReactNode}) {
  return <button onClick={onClick} className="rounded-md border border-line bg-panel px-3 py-1.5 text-xs hover:border-text">{children}</button>;
}

/**
 * A popover under a header button (Radix UI): placed and kept on screen by Radix, closed by Esc or a click
 * elsewhere. The button keeps its own toggle, so a click on it is not counted as "elsewhere".
 */
function Pop({open, onClose, button, align, wide, children}: {open: boolean; onClose: () => void; button: ReactNode; align: 'left' | 'right'; wide?: boolean; children: ReactNode}) {
  const anchor = useRef<HTMLDivElement>(null);
  return (
    <Popover open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <PopoverAnchor asChild><div ref={anchor} className="relative">{button}</div></PopoverAnchor>
      <PopoverContent align={align === 'right' ? 'end' : 'start'} onOpenAutoFocus={e => e.preventDefault()}
        onInteractOutside={e => { if (anchor.current?.contains(e.target as Node)) e.preventDefault(); }}
        // Never taller than the room under the header: with many notices it scrolls inside.
        className={`flex max-h-[min(70vh,var(--radix-popover-content-available-height))] flex-col gap-2.5 overflow-y-auto ${wide ? 'w-[min(440px,calc(100vw-32px))]' : 'w-[min(320px,calc(100vw-32px))]'}`}>
        {children}
      </PopoverContent>
    </Popover>
  );
}

/** The keyboard drawn small: the keys to hold (black frame) and to press (red, blinking). */
export function UnlockMap({keys, hold, press}: {keys: Key[]; hold: number[]; press: number | null}) {
  const box = bounds(keys, 8);
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`} className="w-full max-w-[400px]" role="img" aria-label={t('ロックを解除するキーの場所')}>
        {keys.map(k => {
          const on = k.position === press, held = hold.includes(k.position);
          return (
            <rect key={k.position} x={k.x + 4} y={k.y + 4} width={k.width - 8} height={k.height - 8} rx={8}
              transform={k.r ? `rotate(${k.r / 100} ${k.rx} ${k.ry})` : undefined}
              className={on ? 'motion-safe:animate-pulse' : ''}
              fill={on ? 'var(--accent)' : 'var(--key-fill)'} stroke={on ? 'var(--accent)' : held ? 'var(--text)' : 'var(--key-stroke)'} strokeWidth={held ? 9 : 4} />
          );
        })}
      </svg>
    </div>
  );
}
