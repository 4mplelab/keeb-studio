import {app} from '../lib/app-config';
import {t} from '../lib/i18n';

/** The paths of the 4mple Lab site's footer icons (4mplelab.github.io SiteFooter.astro), so both look the same. */
const ICONS: Record<'github' | 'x', string> = {
  github: 'M12 .8a11.2 11.2 0 0 0-3.54 21.83c.56.1.77-.24.77-.54v-2.1c-3.12.68-3.78-1.33-3.78-1.33-.51-1.3-1.25-1.65-1.25-1.65-1.02-.7.08-.69.08-.69 1.13.08 1.73 1.16 1.73 1.16 1 1.72 2.63 1.22 3.27.93.1-.73.39-1.22.71-1.5-2.49-.28-5.1-1.25-5.1-5.54 0-1.22.44-2.22 1.15-3-.12-.28-.5-1.42.11-2.96 0 0 .94-.3 3.08 1.15a10.7 10.7 0 0 1 5.6 0c2.14-1.45 3.08-1.15 3.08-1.15.61 1.54.23 2.68.11 2.96.72.78 1.15 1.78 1.15 3 0 4.3-2.62 5.26-5.12 5.54.4.35.76 1.03.76 2.08v3.1c0 .3.2.65.77.54A11.2 11.2 0 0 0 12 .8Z',
  x: 'M18.9 2H22l-6.8 7.8L23.2 22H17l-4.9-7.4L5.6 22H2.4l8.3-9.5L.8 2h6.4l4.5 6.7L18.9 2Zm-1.1 18h1.7L6.2 3.9H4.4L17.8 20Z',
};

/** A heart, drawn with a line like the other icons. */
const HEART = 'M12 20.3s-7.4-4.5-9.1-9.1C1.8 8 3.7 4.6 7.2 4.6c2 0 3.4 1.1 4.8 2.9 1.4-1.8 2.8-2.9 4.8-2.9 3.5 0 5.4 3.4 4.3 6.6-1.7 4.6-9.1 9.1-9.1 9.1z';

/**
 * 「寄付」 (app.config.json `sponsor`), then GitHub (this app's source) and X as icons, each opening in a new tab
 * (app.config.json `social`). The donation is as quiet as the icons: grey, and only under the pointer the heart lights red.
 */
export function SocialLinks({className = ''}: {className?: string}) {
  const names = {github: t('Keeb Studio のソース（GitHub）'), x: t('4mple Lab の X')};
  return (
    <span className={`flex items-center gap-1 ${className}`}>
      {app.sponsor && (
        <a href={app.sponsor} target="_blank" rel="noopener noreferrer"
          className="group flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-muted hover:bg-ground hover:text-text">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"
            className="transition-[color,filter] group-hover:text-accent-text group-hover:drop-shadow-[0_0_4px_color-mix(in_srgb,var(--accent-text)_55%,transparent)]"><path d={HEART} /></svg>
          {t('寄付')}
        </a>
      )}
      {(app.social ?? []).map(s => (
        <a key={s.kind} href={s.url} target="_blank" rel="noopener noreferrer" aria-label={names[s.kind]} title={names[s.kind]}
          className="flex size-8 items-center justify-center rounded-md text-muted hover:bg-ground hover:text-text">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d={ICONS[s.kind]} /></svg>
        </a>
      ))}
    </span>
  );
}
