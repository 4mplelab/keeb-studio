import {useEffect, useState} from 'react';
import {t} from '../lib/i18n';
import {applyTheme, type Appearance} from '../lib/appearance';
import {app} from '../lib/app-config';
import {releases, type ChangeKind} from '../lib/changelog';
import {fwReleases} from '../lib/fw-since';

export const changelogUrl = `${import.meta.env.BASE_URL}changelog`;
/** Whether this page load is the release notes (main.tsx shows ChangelogPage instead of the app). */
export const isChangelogPath = () => location.pathname.replace(import.meta.env.BASE_URL, '').replace(/\/$/, '') === 'changelog';

const KINDS: Record<ChangeKind, {label: string; className: string}> = {
  // 追加 blue, 変更 orange, 修正 green (never red: red is for errors).
  add: {label: t('追加'), className: 'bg-state-on/10 text-state-on'},
  change: {label: t('変更'), className: 'bg-[color-mix(in_srgb,var(--legend-orange)_12%,transparent)] text-[var(--legend-orange)]'},
  fix: {label: t('修正'), className: 'bg-[color-mix(in_srgb,var(--legend-green)_12%,transparent)] text-[var(--legend-green)]'},
};

/** The release notes (BASE/changelog), opened in a new tab from the start screen's footer and 設定. */
export function ChangelogPage() {
  // The tab in the address (#fw), so the FW table can be linked to.
  const [tab, setTab] = useState<'app' | 'fw'>(() => (location.hash === '#fw' ? 'fw' : 'app'));
  const pick = (next: 'app' | 'fw') => { setTab(next); history.replaceState(null, '', next === 'fw' ? '#fw' : location.pathname); };
  useEffect(() => {
    try { applyTheme((JSON.parse(localStorage.getItem('appearance') || '{}') as Partial<Appearance>).theme ?? 'os'); } catch { applyTheme('os'); }
    document.title = `${t('変更点')} · ${app.name}`;
  }, []);
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-panel/85 px-5 backdrop-blur-md sm:px-8">
        <a href={import.meta.env.BASE_URL} className="flex items-center gap-3">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={28} height={28} className="size-7" />
          <span className="text-[17px] font-bold">{app.name}</span>
        </a>
        <span className="border-l border-line pl-3 text-[15px] font-bold">{t('変更点')}</span>
      </header>
      <main className="mx-auto flex w-full max-w-[960px] flex-1 flex-col gap-12 px-5 pt-10 pb-24 tabular-nums sm:px-8 sm:pt-14">
        <div className="flex flex-col gap-2">
          <span className="text-[10px] tracking-[0.16em] text-muted">CHANGELOG</span>
          <h1 className="text-[24px] leading-tight font-bold tracking-[-0.01em]">{t('変更点')}</h1>
        </div>
        <div className="-mt-6 flex flex-col gap-4">
          <div role="tablist" className="flex gap-1 border-b border-line">
            {([['app', t('Keeb Studio の変更点')], ['fw', t('FW の版と使える機能')]] as const).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => pick(id)}
                className={`-mb-px border-b-2 px-3 py-2 text-[13px] ${tab === id ? 'border-text font-bold text-text' : 'border-transparent text-muted hover:text-text'}`}>{label}</button>
            ))}
          </div>
          <p className="text-help leading-relaxed text-muted">{tab === 'app'
            ? <>{t('Keeb Studio の更新内容です。')}<br />{t('キーボードの FW の変更点は、「本体」のページの「変更点」から見られます。')}</>
            : <>{t('Keeb Studio の機能のうち、キーボードの FW の版によるものです。')}<br />{t('いまの FW の版は「本体」の画面で見られます。')}</>}</p>
        </div>
        {tab === 'fw' ? <FwTable /> : <div className="flex flex-col">
          {releases.map((r, i) => (
            <section key={r.version} className="grid grid-cols-[160px_minmax(0,1fr)] gap-x-10 max-sm:grid-cols-[88px_minmax(0,1fr)] max-sm:gap-x-5">
              <div className="flex flex-col items-start gap-1 pt-px">
                <h2 className="font-mono text-[15px] font-medium">v{r.version}</h2>
                <span className="text-help text-muted">{r.date}</span>
                {i === 0 && <span className="mt-1 rounded-full border border-state-on px-2 py-1 text-[10px] leading-none text-state-on">{t('最新')}</span>}
              </div>
              <div className="relative flex flex-col gap-[18px] border-l border-line pb-12 pl-10 max-sm:pl-5">
                <span className={`absolute top-1.5 -left-[5px] size-[9px] rounded-full ${i === 0 ? 'bg-accent shadow-[0_0_8px_rgba(154,0,0,0.6)]' : 'bg-line'}`} />
                {r.changes.map(c => (
                  <div key={c.kind} className="flex flex-col gap-2">
                    <span className={`self-start rounded px-2 py-1 text-help leading-none font-medium ${KINDS[c.kind].className}`}>{KINDS[c.kind].label}</span>
                    <ul className="flex list-disc flex-col gap-1.5 pl-[18px] text-[13px] leading-[1.8] text-text/75">
                      {c.items.map(it => <li key={it}>{it}</li>)}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>}
      </main>
    </div>
  );
}

/**
 * FW の版と使える機能: each keyboard's firmware versions, newest first, with what each brought to this app (as a list,
 * laid out like the release notes). With one keyboard its name is a heading; more would be picked above.
 */
function FwTable() {
  const ids = Object.keys(fwReleases);
  const [id, setId] = useState(ids[0]);
  const kb = fwReleases[id];
  return (
    <div className="flex flex-col gap-6">
      {ids.length > 1 ? (
        <div className="flex gap-2">{ids.map(k => (
          <button key={k} aria-pressed={k === id} onClick={() => setId(k)}
            className={`rounded-full px-3 py-1 text-[12px] ${k === id ? 'bg-text text-ground' : 'border border-line text-muted hover:text-text'}`}>{fwReleases[k].name}</button>
        ))}</div>
      ) : <h2 className="text-[15px] font-bold">{kb.name}</h2>}
      <div className="flex flex-col">
        {kb.releases.map((r, i) => (
          <section key={r.version} className="grid grid-cols-[160px_minmax(0,1fr)] gap-x-10 max-sm:grid-cols-[88px_minmax(0,1fr)] max-sm:gap-x-5">
            <div className="flex flex-col items-start gap-1 pt-px">
              <h3 className="font-mono text-[15px] font-medium">{r.version}</h3>
              {r.date && <span className="text-help text-muted">{r.version.endsWith('.x') ? t`〜 ${r.date}` : r.date}</span>}
              {!r.date && <span className="mt-1 rounded-full border border-state-on px-2 py-1 text-[10px] leading-none text-state-on">{t('次の版')}</span>}
            </div>
            <div className={`relative flex flex-col border-l border-line pl-10 max-sm:pl-5 ${i < kb.releases.length - 1 ? 'pb-10' : 'pb-2'}`}>
              <span className="absolute top-1.5 -left-[5px] size-[9px] rounded-full bg-line" />
              <ul className="flex list-disc flex-col gap-1.5 pl-[18px] text-[13px] leading-[1.8] text-text/75">
                {r.items.map(it => <li key={it}>{it}</li>)}
              </ul>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
