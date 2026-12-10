import type {ReactNode} from 'react';
import {useHistory} from '../lib/history';
import type {Os} from '../lib/os';
import {redoKeys, undoKeys} from '../lib/os';
import {t} from '../lib/i18n';
import {Popover, PopoverContent, PopoverTrigger} from './ui/popover';
import {Switch} from './ui/switch';
import {Tip} from './ui/tooltip';

/**
 * In the header, the same on every page: 元に戻す・やり直す (any change waiting for 「キーボードに保存」) and 「表示」,
 * how keys are written on every page — in ZMK's own code or not, and which OS's names the modifiers take.
 */
export function HeaderTools({zmk, onZmk, os, onOs}: {zmk: boolean; onZmk: (on: boolean) => void; os: Os | 'auto'; onOs: (os: Os | 'auto') => void}) {
  const h = useHistory();
  return (
    <div className="flex items-center gap-0.5">
      <Icon label={t`元に戻す（${undoKeys()}）`} disabled={!h.canUndo} onClick={() => void h.undo()}><path d="M9 14L4 9l5-5" /><path d="M4 9h11a5 5 0 010 10h-3" /></Icon>
      <Icon label={t`やり直す（${redoKeys()}）`} disabled={!h.canRedo} onClick={() => void h.redo()}><path d="M15 14l5-5-5-5" /><path d="M20 9H9a5 5 0 000 10h3" /></Icon>
      <Popover>
        <PopoverTrigger className="ml-1 flex h-8 items-center gap-1 rounded-md px-2.5 text-[13px] text-muted hover:bg-ground hover:text-text data-[state=open]:bg-ground data-[state=open]:text-text">
          {t('表示')}
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </PopoverTrigger>
        <PopoverContent className="flex w-[min(340px,calc(100vw-32px))] flex-col gap-4">
          <label className="flex items-start justify-between gap-4">
            <span className="flex flex-col gap-0.5">
              <span className="text-[13px]">{t('キーの役割を ZMK のコードで表示')}</span>
              <span className="text-help leading-relaxed text-muted">{t('&mt LSHIFT A のような、ZMK の設定ファイルの書き方で表示します。')}</span>
            </span>
            <Switch checked={zmk} onCheckedChange={onZmk} className="mt-0.5" />
          </label>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px]">{t('使用する OS')}</span>
            {/* Four short choices: buttons side by side (the whole set shows at once), not a list. */}
            <div className="flex overflow-hidden rounded-md border border-line text-xs" role="radiogroup" aria-label={t('使用する OS')}>
              {([['auto', t('自動')], ['mac', 'Mac'], ['windows', 'Windows'], ['linux', 'Linux']] as const).map(([value, name]) => (
                <button key={value} role="radio" aria-checked={os === value} onClick={() => onOs(value)}
                  className={`flex-1 px-2 py-[7px] ${os === value ? 'bg-text text-ground' : 'bg-panel hover:bg-ground'}`}>{name}</button>
              ))}
            </div>
            <span className="text-help leading-relaxed text-muted">{t('修飾キーの名前（⌘ / Win など）と、トラックパッドの OS ごとの操作に使います。自動は、つないでいる接続先の OS に合わせます。')}</span>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

function Icon({label, disabled, onClick, children}: {label: string; disabled: boolean; onClick: () => void; children: ReactNode}) {
  return (
    <Tip label={label}>
      <span className="inline-flex">
        <button aria-label={label} disabled={disabled} onClick={onClick}
          className="flex h-8 w-[34px] items-center justify-center rounded-md text-muted hover:bg-ground hover:text-text disabled:opacity-35 disabled:hover:bg-transparent">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">{children}</svg>
        </button>
      </span>
    </Tip>
  );
}
