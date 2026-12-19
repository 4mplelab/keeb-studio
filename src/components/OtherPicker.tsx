import type {ReactNode} from 'react';
import type {ZmkBinding} from '@4mplelab/keebline-zmk';
import type {OtherItem} from '../lib/roles';
import {t} from '../lib/i18n';
import {currentOs} from '../lib/os';
import {cap} from './keycap';

/*
 * そのほかの動作 and 配列・OS of the key editor (screen design 2026-12-19): each choice a key cap with a picture over
 * its name, in cards by what they are about. The key caps keep the editor's look (a 1px edge and a drop; the chosen
 * one filled).
 */

const svg = (size: number, children: ReactNode, width = 1.7) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const BT = <path d="M7 7l10 10-5 5V2l5 5L7 17" />;

/** The pictures of the buttons (OtherItem.icon). An icon not known here shows the name only. */
function Picture({icon, mark}: {icon?: string; mark?: string}): ReactNode {
  switch (icon) {
    case 'bt': return mark
      ? <span className="flex items-start gap-px text-xl leading-none font-bold">{svg(12, BT, 2.2)}{mark}</span>
      : svg(22, BT, 1.8);
    case 'prev': return svg(22, <><path d="M14 6l-6 6 6 6" /><path d="M20 6l-6 6 6 6" opacity=".45" /></>, 1.8);
    case 'next': return svg(22, <><path d="M10 6l6 6-6 6" /><path d="M4 6l6 6-6 6" opacity=".45" /></>, 1.8);
    case 'bt-clear': return svg(22, <>{BT}<path d="M19 3l3 3" /><path d="M22 3l-3 3" /></>);
    case 'trash': return svg(22, <><path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="M6 7l1 13h10l1-13" /></>);
    case 'out-toggle': return <span className="flex items-center gap-1 text-[10px] font-bold">USB<span className="font-normal text-muted">⇄</span>{svg(14, BT, 2)}</span>;
    case 'usb': return svg(22, <><path d="M12 21V4" /><path d="M9 6l3-3 3 3" /><path d="M12 15l-5-3V9" /><path d="M12 13l5-3V8" /><circle cx="7" cy="8" r="1.4" /><rect x="15.6" y="5.6" width="2.8" height="2.8" /><circle cx="12" cy="20" r="1.6" /></>);
    case 'unlock': return svg(22, <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 017.8-1.2" /></>);
    case 'restart': return svg(22, <><path d="M20 12a8 8 0 11-2.4-5.7" /><path d="M20 4v4h-4" /></>);
    case 'bootloader': return svg(22, <><rect x="6" y="9" width="12" height="12" rx="2" /><path d="M12 2v9" /><path d="M9 8l3 3 3-3" /></>);
    case 'power': return svg(22, <><path d="M12 3v8" /><path d="M6.4 6.6a8 8 0 1011.2 0" /></>);
    case 'caps-word': return <span className="text-[15px] font-bold tracking-[0.3px]">ab<span className="text-xs font-normal opacity-60"> → </span>AB</span>;
    case 'repeat': return svg(22, <><path d="M4 11V9a3 3 0 013-3h12" /><path d="M16 3l3 3-3 3" /><path d="M20 13v2a3 3 0 01-3 3H5" /><path d="M8 21l-3-3 3-3" /></>);
    case 'battery': return mark && mark.length > 2
      ? <span className="flex items-center gap-1 text-[10px] font-bold">{mark}</span>
      : <span className="flex items-center gap-px">
          <span className="flex h-[18px] w-[34px] items-center justify-center rounded border-[1.7px] border-current text-[9.5px] font-bold">{mark}</span>
          <span className="h-2 w-[3px] rounded-r-sm bg-current" />
        </span>;
    case 'led-battery': return <span className="flex items-center gap-1.5"><Dot color="#2E9E5B" />
      <span className="flex items-center gap-px"><span className="box-border h-3 w-[22px] rounded-[3px] border-[1.7px] border-current p-px"><span className="block h-full w-3/5 rounded-[1px] bg-current" /></span><span className="h-1.5 w-0.5 bg-current" /></span></span>;
    case 'led-connection': return <span className="flex items-center gap-1.5"><Dot color="#2F6FD6" />{svg(18, BT, 1.9)}</span>;
    case 'led-both': return <span className="flex items-center gap-1"><Dot color="#2E9E5B" /><Dot color="#2F6FD6" /></span>;
    default: return mark ? <span className="text-sm font-bold">{mark}</span> : null;
  }
}
const Dot = ({color}: {color: string}) => <span className="size-2 rounded-full" style={{background: color}} />;

/** A key cap with a picture over its name. `hold`: a 長押し tag at the top right, in the hold colour. */
export function PictureKey({picture, label, on, onClick, hold, small, wide}: {picture: ReactNode; label: string; on: boolean; onClick: () => void; hold?: boolean; small?: boolean; wide?: boolean}) {
  const look = cap(on);
  return (
    <button aria-pressed={on} onClick={onClick} style={look.style}
      className={`${look.className} relative flex-col gap-1.5 rounded-[11px] px-1 ${wide ? 'h-[112px] w-[200px] justify-between pt-3.5 pb-2.5' : `h-[76px] ${small ? 'w-[68px]' : 'w-[92px] break-keep'}`}`}>
      {hold && <span className="absolute -top-2 -right-1.5 rounded-full border px-1.5 text-[9.5px] leading-[15px] font-semibold"
        style={{borderColor: 'var(--hold-text)', color: 'var(--hold-text)', background: 'color-mix(in srgb, var(--hold-text) 12%, var(--panel))'}}>{t('長押し')}</span>}
      <span className="flex min-h-[22px] items-center justify-center">{picture}</span>
      <span className={`text-center leading-tight ${wide ? 'text-[13px] font-semibold' : 'text-[11.5px]'}`}>{label}</span>
    </button>
  );
}

/** The groups' pictures beside their titles. */
const groupIcon = (title: string) => ({
  [t('接続先（BLE）')]: svg(16, BT, 1.8), [t('出力先')]: svg(16, <><path d="M5 12h11" /><path d="M13 8l4 4-4 4" /><path d="M19 5v14" /></>, 1.8),
  [t('キーボード本体')]: svg(16, <><rect x="5" y="3" width="14" height="18" rx="3" /><path d="M9 21v-3h6v3" /></>, 1.8),
  [t('入力の補助')]: svg(16, <><rect x="2" y="6" width="20" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" /></>, 1.8),
  LED: svg(16, <><circle cx="12" cy="12" r="3" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" /></>, 1.8),
  [t('電池')]: svg(16, <><rect x="2" y="7" width="17" height="10" rx="2" /><path d="M22 11v2" /></>, 1.8),
} as Record<string, ReactNode>)[title];

/** そのほかの動作: the groups as cards (the first, the connections, across), the buttons inside by their `sub`. */
export function OtherGroups({groups, chosen, onPick}: {groups: {title: string; items: OtherItem[]; notes?: string[]}[]; chosen: (b: ZmkBinding) => boolean; onPick: (b: ZmkBinding) => void}) {
  return (
    <div className="@container"><div className="grid grid-cols-1 gap-3.5 @xl:grid-cols-2">
      {groups.map((g, gi) => {
        const subs = [...new Set(g.items.map(i => i.sub ?? ''))];
        return (
          <section key={g.title} className={`flex flex-col gap-3 rounded-[14px] border border-line bg-[var(--key-fill)] px-4 pt-3.5 pb-4 ${gi === 0 && g.items.length > 4 ? '@xl:col-span-2' : ''}`}>
            <h3 className="m-0 flex items-center gap-2 text-[12.5px] font-bold"><span className="text-muted">{groupIcon(g.title)}</span>{g.title}</h3>
            <div className="flex flex-wrap gap-x-5 gap-y-3">
              {subs.map(sub => (
                <div key={sub} className="flex flex-col gap-1.5">
                  {sub && <span className="pl-0.5 text-[10.5px] text-muted">{sub}</span>}
                  <div className="flex flex-wrap gap-2 pt-1 pb-1">
                    {g.items.filter(i => (i.sub ?? '') === sub).map(i => (
                      <PictureKey key={`${i.binding.behaviorId}:${i.binding.param1}:${i.binding.param2}`} picture={<Picture icon={i.icon} mark={i.mark} />} label={i.label}
                        on={chosen(i.binding)} onClick={() => onPick(i.binding)} hold={i.hold} small={i.small} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {g.items.some(i => i.hold) && <p className="m-0 text-help text-muted">{t('長押しのものは 1 秒押し続けたときだけ消えるので、うっかり消しません。')}</p>}
            {g.notes?.map(n => <p key={n} className="m-0 text-help leading-relaxed text-muted">{n}</p>)}
            {g.items.some(i => i.icon === 'caps-word') && <p className="m-0 text-help text-muted">{t('Caps Word：次の単語だけ大文字で打ち、空白で戻ります。')}</p>}
          </section>
        );
      })}
    </div></div>
  );
}

/** A small key cap of the pictures of 配列・OS. */
const Mini = ({top, main, wide}: {top?: string; main: string; wide?: boolean}) => (
  <span className={`box-border flex h-[42px] flex-col rounded-[7px] border border-[var(--key-stroke)] bg-[var(--panel)] text-xs leading-none font-semibold text-text shadow-[0_2px_0_var(--key-stroke)] ${wide
    ? 'w-[58px] items-center justify-center' : 'w-[42px] items-start justify-between px-1.5 py-1'}`}>
    {top && <span className="font-medium text-muted">{top}</span>}{main}
  </span>
);
const Tagged = ({tag, children}: {tag: string; children: ReactNode}) => <span className="flex flex-col items-center gap-0.5">{children}<span className="text-[9.5px] tracking-[0.3px] text-muted">{tag}</span></span>;
/** One line of what a modifier key types: [Ctrl] → ⌘ Cmd. */
const Sends = ({from, to, changed}: {from: string; to: string; changed: boolean}) => (
  <span className="flex items-center gap-1.5 text-[11px]">
    <span className="box-border flex h-[22px] w-[46px] items-center justify-center rounded-[6px] border border-[var(--key-stroke)] bg-[var(--panel)] font-semibold text-text shadow-[0_1.5px_0_var(--key-stroke)]">{from}</span>
    <span className="text-muted">→</span><b style={changed ? {color: 'var(--state-on)'} : undefined}>{to}</b>
  </span>
);

/** The picture of each choice of 配列・OS (LAYOUT_KEYS by name). The GUI key by the OS: ⌘ Cmd, Win, Super. */
export function layoutPicture(name: string): ReactNode {
  const os = currentOs(), gui = os === 'mac' ? '⌘ Cmd' : os === 'windows' ? 'Win' : 'Super', guiKey = os === 'mac' ? '⌘' : gui;
  const us = <Tagged tag="US"><Mini top="@" main="2" /></Tagged>, jis = <Tagged tag="JIS"><Mini top={'"'} main="2" /></Tagged>;
  switch (name) {
    case 'US/JIS': return <span className="flex items-center gap-2">{us}<span className="text-muted">⇄</span>{jis}</span>;
    case 'JIS': return jis;
    case 'US': return us;
    case 'Swap': return <span className="flex items-center gap-2"><Mini main="Ctrl" wide /><span className="text-muted">⇄</span><Mini main={gui} wide /></span>;
    case 'Swap On': return <span className="flex flex-col gap-1"><Sends from="Ctrl" to={gui} changed /><Sends from={guiKey} to="Ctrl" changed /></span>;
    case 'Swap Off': return <span className="flex flex-col gap-1"><Sends from="Ctrl" to="Ctrl" changed={false} /><Sends from={guiKey} to={gui} changed={false} /></span>;
    default: return null;
  }
}
