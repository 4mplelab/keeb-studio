import {useEffect, type ReactNode} from 'react';
import {t} from '../lib/i18n';
import {applyTheme, type Appearance} from '../lib/appearance';
import {ExternalIcon} from './ExternalIcon';
import {app} from '../lib/app-config';

/** The Google Analytics ID the site was built with (vite.config.ts). Empty: no analytics, and no privacy page. */
export const gaId: string = /^G-[A-Z0-9]+$/.test(import.meta.env.VITE_GA_MEASUREMENT_ID ?? '') ? import.meta.env.VITE_GA_MEASUREMENT_ID : '';
export const privacyUrl = `${import.meta.env.BASE_URL}privacy`;
/** Whether this page load is the privacy page (main.tsx shows PrivacyPage instead of the app). */
export const isPrivacyPath = () => !!gaId && location.pathname.replace(import.meta.env.BASE_URL, '').replace(/\/$/, '') === 'privacy';

/** The footer link (next to Open source licenses), only on a site with analytics. */
export function PrivacyLink({className = ''}: {className?: string}) {
  if (!gaId) return null;
  return <a href={privacyUrl} target="_blank" rel="noreferrer" className={`hover:text-text hover:underline ${className}`}>{t('プライバシーポリシー')}</a>;
}

const External = ({href, children}: {href: string; children: ReactNode}) =>
  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">{children}<ExternalIcon className="text-muted" /></a>;

/**
 * The privacy policy (BASE/privacy), required by the Google Analytics terms: that the site uses it, its cookies,
 * what it collects and how to opt out. Shown only when the site is built with a GA ID.
 */
export function PrivacyPage() {
  useEffect(() => {
    try { applyTheme((JSON.parse(localStorage.getItem('appearance') || '{}') as Partial<Appearance>).theme ?? 'os'); } catch { applyTheme('os'); }
    document.title = `${t('プライバシーポリシー')} · ${app.name}`;
  }, []);
  const sections: {title: string; body: ReactNode}[] = [
    {title: t('アクセス解析'), body: <>
      <p>{t('このサイトは、使われ方を知って改善するために、Google アナリティクスを使っています。')}<br />{t('Google アナリティクスは Cookie を使い、次の情報を集めます。')}</p>
      <ul className="flex list-disc flex-col gap-1.5 pl-5">
        <li>{t('開いたページと、その順番・時間')}</li>
        <li>{t('おおよその地域（国・都市）')}</li>
        <li>{t('ブラウザ・OS・端末の種類、画面の大きさ')}</li>
        <li>{t('このサイトに来る前に見ていたページ')}</li>
      </ul>
      <p>{t('名前やメールアドレスなど、個人を特定する情報は集めません。')}<br />{t('集めた情報は Google LLC が処理します。')}</p>
      <p><External href="https://policies.google.com/technologies/partner-sites?hl=ja">{t('Google によるデータの使用について')}</External></p>
    </>},
    {title: t('止める方法'), body: <>
      <p>{t('ブラウザで Cookie を無効にするか、Google のアドオンを入れると、Google アナリティクスに送られなくなります。')}</p>
      <p><External href="https://tools.google.com/dlpage/gaoptout?hl=ja">{t('Google アナリティクス オプトアウト アドオン')}</External></p>
    </>},
    {title: t('キーボードの設定'), body: <>
      <p>{t('キーマップや設定は、ブラウザとキーボードの間だけでやり取りします。外部には送りません。')}<br />{t('アプリの設定（テーマなど）は、このブラウザの中だけに保存します。')}</p>
    </>},
    {title: t('お問い合わせ'), body: <>
      <p>{t('このページについてのお問い合わせは、GitHub の Issues へどうぞ。')}</p>
      <p><External href="https://github.com/4mplelab/keeb-studio/issues">GitHub Issues</External></p>
    </>},
  ];
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-panel/85 px-5 backdrop-blur-md sm:px-8">
        <a href={import.meta.env.BASE_URL} className="flex items-center gap-3">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={28} height={28} className="size-7" />
          <span className="text-[17px] font-bold">{app.name}</span>
        </a>
        <span className="border-l border-line pl-3 text-[15px] font-bold">{t('プライバシーポリシー')}</span>
      </header>
      <main className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-12 px-5 py-10 sm:px-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-[24px] leading-tight font-bold tracking-[-0.01em]">{t('プライバシーポリシー')}</h1>
          <p className="text-help leading-relaxed text-muted">{t('2026 年 12 月 11 日 制定')}</p>
        </div>
        {sections.map(s => (
          <section key={s.title} className="flex flex-col gap-3 text-[13px] leading-[1.8]">
            <h2 className="text-[17px] font-bold">{s.title}</h2>
            {s.body}
          </section>
        ))}
      </main>
    </div>
  );
}
