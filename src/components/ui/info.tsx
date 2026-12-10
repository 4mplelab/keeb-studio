import type {ReactNode} from 'react';
import {Popover, PopoverContent, PopoverTrigger} from './popover';
import {t} from '../../lib/i18n';

/**
 * An (i) beside a setting's name: its explanation opens next to it on a click or tap (works on phones too),
 * instead of a block of notes below the card that takes the eye away from the setting.
 */
export function Info({label, children}: {label: string; children: ReactNode}) {
  return (
    <Popover>
      <PopoverTrigger aria-label={t`${label}の説明`}
        className="inline-flex size-5 flex-none items-center justify-center rounded-full text-muted hover:bg-ground hover:text-text data-[state=open]:text-text">
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M8 7.2v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="8" cy="4.9" r="0.9" fill="currentColor" />
        </svg>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(320px,calc(100vw-32px))] px-3.5 py-3 text-xs leading-relaxed">{children}</PopoverContent>
    </Popover>
  );
}

/** A setting's name with its (i), for the name column of a settings grid. */
export function Label({children, info}: {children: ReactNode; info?: ReactNode}) {
  return <span className="flex items-center gap-1.5">{children}{info && <Info label={String(children)}>{info}</Info>}</span>;
}
