import {useEffect} from 'react';
import {t} from '../lib/i18n';
import {helpPages} from '../help/pages';
import {applyTheme, type Appearance} from '../lib/appearance';
import {ExternalIcon} from './ExternalIcon';
import {SocialLinks} from './SocialLinks';
import {app} from '../lib/app-config';

/** Opens this app's help in a new tab (the ? in the headers), at the page of `topic` (help/pages.tsx's helpTopic). */
export const openHelp = (topic = 'start') => window.open(`${import.meta.env.BASE_URL}help${topic === 'start' ? '' : `/${topic}`}`, '_blank', 'noopener');
const helpPath = () => location.pathname.replace(import.meta.env.BASE_URL, '').replace(/\/$/, '');
/** Whether this page load is the help (BASE/help, BASE/help/<page>): main.tsx shows HelpPage instead of the app. */
export const isHelpPath = () => /^help(\/|$)/.test(helpPath());

/** The ? icon of the headers. */
export function HelpButton({className = '', topic}: {className?: string; topic?: string}) {
  return (
    <button onClick={() => openHelp(topic)} aria-label={t('Keeb Studio の使い方（別のタブで開く）')} title={t('Keeb Studio の使い方（別のタブで開く）')}
      className={`flex h-8 w-[34px] items-center justify-center rounded-md text-muted hover:bg-ground hover:text-text ${className}`}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" /><path d="M9.6 9.3a2.5 2.5 0 014.9.7c0 1.7-2.5 2.3-2.5 3.8" /><path d="M12 17.2h.01" />
      </svg>
    </button>
  );
}

/**
 * How to use this app, a page for each screen (BASE/help/<page>, opened in a new tab): the pages on the left, the
 * sections of the page in view on the right (wide screens), and the previous / next page at the bottom. Each section
 * is a few short paragraphs with screenshots from the demo (public/help, in light and dark). The keyboards' own
 * guides (building and using the hardware) stay links of their own.
 */
export function HelpPage() {
  const pages = helpPages();
  const id = helpPath().replace(/^help\/?/, '') || 'start';
  const i = Math.max(0, pages.findIndex(p => p.id === id)), page = pages[i];
  const prev = pages[i - 1], next = pages[i + 1];
  // The app's theme, as chosen on its other pages (kept in this browser).
  useEffect(() => {
    try { applyTheme((JSON.parse(localStorage.getItem('appearance') || '{}') as Partial<Appearance>).theme ?? 'os'); } catch { applyTheme('os'); }
  }, []);
  useEffect(() => {
    document.title = `${page.title} · ${t('使い方')} · ${app.name}`;
    // A link to a section (help/keymap#roles): the section, once the page is drawn.
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [page]);
  const guide = app.links.find(l => /4mplelab\.github\.io/.test(l.url));
  const href = (p: string) => `${import.meta.env.BASE_URL}help${p === 'start' ? '' : `/${p}`}`;
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-panel/85 px-5 backdrop-blur-md sm:px-8">
        <a href={import.meta.env.BASE_URL} className="flex items-center gap-3">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={28} height={28} className="size-7" />
          <span className="text-[17px] font-bold">{app.name}</span>
        </a>
        <a href={href('start')} className="border-l border-line pl-3 text-[15px] font-bold text-text">{t('使い方')}</a>
        <span className="ml-auto flex items-center gap-4">
          {guide && <a href={guide.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px]">{t(guide.label)}<ExternalIcon /></a>}
          <SocialLinks />
        </span>
      </header>
      <div className="mx-auto flex w-full max-w-[1200px] flex-1 gap-10 px-5 sm:px-8">
        <nav aria-label={t('使い方のページ')} className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-[200px] flex-none flex-col gap-0.5 overflow-y-auto py-8 md:flex">
          {pages.map(p => (
            <a key={p.id} href={href(p.id)} aria-current={p.id === page.id ? 'page' : undefined}
              className={`rounded-md px-3 py-2 text-[13px] ${p.id === page.id ? 'bg-ground font-bold text-text' : 'text-muted hover:bg-ground hover:text-text'}`}>{p.title}</a>
          ))}
        </nav>
        <main className="flex min-w-0 max-w-[760px] flex-1 flex-col gap-14 py-10">
          {/* Narrow screens: the pages as a list to pick from, instead of the menu on the left. */}
          <select aria-label={t('使い方のページ')} value={page.id} onChange={e => { location.href = href(e.target.value); }}
            className="rounded-md border border-line bg-panel px-3 py-2 text-[13px] md:hidden">
            {pages.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
          <div className="flex flex-col gap-3">
            <h1 className="text-[30px] leading-tight font-bold tracking-[-0.01em]">{page.title}</h1>
            <p className="text-[14px] leading-relaxed text-muted">{page.lead}</p>
          </div>
          {page.sections.map((s, n) => (
            <section key={s.id} id={s.id} className="flex scroll-mt-20 flex-col gap-4 text-[14px] leading-[1.85] prose-links [&_a]:hover:text-text">
              {/* As the 4mple Lab site: a numbered label and a rule above the heading. */}
              <div className="flex items-center gap-2.5 text-[11px] font-bold tracking-[0.18em] text-muted" aria-hidden="true">
                <span className="rounded border border-line px-1.5 py-px font-mono tracking-normal text-text">{String(n + 1).padStart(2, '0')}</span>
                {s.id.replace(/-/g, ' ').toUpperCase()}
                <span className="h-px flex-1 bg-line" />
              </div>
              <h2 className="-mt-1 text-[22px] leading-snug font-bold">{s.title}</h2>
              {s.body}
            </section>
          ))}
          <div className="flex gap-3 border-t border-line pt-6 text-[13px]">
            {prev && <a href={href(prev.id)} className="flex flex-col rounded-md border border-line px-4 py-3 hover:border-text"><span className="text-help text-muted">{t('前へ')}</span>{prev.title}</a>}
            {next && <a href={href(next.id)} className="ml-auto flex flex-col items-end rounded-md border border-line px-4 py-3 hover:border-text"><span className="text-help text-muted">{t('次へ')}</span>{next.title}</a>}
          </div>
        </main>
        <nav aria-label={t('このページの内容')} className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-[180px] flex-none flex-col gap-0.5 overflow-y-auto py-10 xl:flex">
          <span className="px-3 pb-1 text-help text-muted">{t('このページの内容')}</span>
          {page.sections.map(s => <a key={s.id} href={`#${s.id}`} className="rounded-md px-3 py-1.5 text-[12px] text-muted hover:bg-ground hover:text-text">{s.title}</a>)}
        </nav>
      </div>
    </div>
  );
}
