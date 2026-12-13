import {app} from '../lib/app-config';
import {t} from '../lib/i18n';

/** The paths of the 4mple Lab site's footer icons (4mplelab.github.io SiteFooter.astro), so both look the same. */
const ICONS: Record<'github' | 'x', string> = {
  github: 'M12 .8a11.2 11.2 0 0 0-3.54 21.83c.56.1.77-.24.77-.54v-2.1c-3.12.68-3.78-1.33-3.78-1.33-.51-1.3-1.25-1.65-1.25-1.65-1.02-.7.08-.69.08-.69 1.13.08 1.73 1.16 1.73 1.16 1 1.72 2.63 1.22 3.27.93.1-.73.39-1.22.71-1.5-2.49-.28-5.1-1.25-5.1-5.54 0-1.22.44-2.22 1.15-3-.12-.28-.5-1.42.11-2.96 0 0 .94-.3 3.08 1.15a10.7 10.7 0 0 1 5.6 0c2.14-1.45 3.08-1.15 3.08-1.15.61 1.54.23 2.68.11 2.96.72.78 1.15 1.78 1.15 3 0 4.3-2.62 5.26-5.12 5.54.4.35.76 1.03.76 2.08v3.1c0 .3.2.65.77.54A11.2 11.2 0 0 0 12 .8Z',
  x: 'M18.9 2H22l-6.8 7.8L23.2 22H17l-4.9-7.4L5.6 22H2.4l8.3-9.5L.8 2h6.4l4.5 6.7L18.9 2Zm-1.1 18h1.7L6.2 3.9H4.4L17.8 20Z',
};

/** GitHub (this app's source) and X, as icons that open in a new tab (app.config.json `social`). */
export function SocialLinks({className = ''}: {className?: string}) {
  const names = {github: t('Keeb Studio のソース（GitHub）'), x: t('4mple Lab の X')};
  return (
    <span className={`flex items-center gap-1 ${className}`}>
      {(app.social ?? []).map(s => (
        <a key={s.kind} href={s.url} target="_blank" rel="noopener noreferrer" aria-label={names[s.kind]} title={names[s.kind]}
          className="flex size-8 items-center justify-center rounded-md text-muted hover:bg-ground hover:text-text">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d={ICONS[s.kind]} /></svg>
        </a>
      ))}
    </span>
  );
}
