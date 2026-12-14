import type {ReactNode} from 'react';
import {mdiGoogleChrome, mdiMicrosoftEdge, mdiScaleBalance, mdiShieldCheckOutline} from '@mdi/js';
import {t} from '../lib/i18n';
import {app} from '../lib/app-config';
import {appVersion, releases} from '../lib/changelog';
import {changelogUrl} from './ChangelogPage';
import {ExternalIcon} from './ExternalIcon';
import {SocialLinks} from './SocialLinks';
import {gaId, privacyUrl} from './PrivacyPage';

const Icon = ({path, size = 14}: {path: string; size?: number}) =>
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="flex-none text-muted"><path d={path} fill="currentColor" /></svg>;

/** This site's own pages (help, release notes, privacy), each in a new tab so the keyboard stays connected. */
const PageLink = ({href, children}: {href: string; children: ReactNode}) =>
  <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 self-start hover:underline">{children}</a>;

/** The third-party software in this site (made at build time, keebline/scripts/license-notices.mjs). */
export const LicenseLink = () => <PageLink href={`${import.meta.env.BASE_URL}licenses.txt`}><Icon path={mdiScaleBalance} />{t('ライセンス')}</PageLink>;
/** Only on a site built with Google Analytics (PrivacyPage). */
export const PrivacyLink = () => gaId ? <PageLink href={privacyUrl}><Icon path={mdiShieldCheckOutline} />{t('プライバシーポリシー')}</PageLink> : null;
export const ChangelogLink = () => <PageLink href={changelogUrl}>{t('変更点')} <span className="font-mono text-help text-muted">{appVersion}</span></PageLink>;

const Column = ({label, children}: {label: string; children: ReactNode}) => (
  <div className="flex flex-col gap-3 text-[13px]">
    <span className="text-[10px] tracking-[0.14em] text-muted">{label}</span>
    {children}
  </div>
);

/** The start screen's footer: the app and its version, outside links, this app's pages, and the fine print. */
export function SiteFooter() {
  return (
    <footer className="mt-auto grid grid-cols-[1.2fr_1.1fr_1fr_1fr] gap-10 border-t border-line pt-8 max-lg:grid-cols-2 max-lg:gap-8 max-sm:grid-cols-1">
      <div className="flex flex-col gap-3">
        <span className="flex items-center gap-2.5">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={24} height={24} className="size-6" />
          <span className="text-sm font-bold">{app.name}</span>
        </span>
        <span className="text-help text-muted"><span className="font-mono">{appVersion}</span>{t`（${releases[0].date}）`}</span>
        <SocialLinks className="-ml-2" />
      </div>
      <Column label="LINKS">
        {app.links.map(l => <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 self-start hover:underline">{t(l.label)}<ExternalIcon className="text-muted" /></a>)}
      </Column>
      <Column label="APP">
        <ChangelogLink />
        <PageLink href={`${import.meta.env.BASE_URL}help`}>{t('使い方')}</PageLink>
        <span className="inline-flex items-center gap-1.5 text-help text-muted"><Icon path={mdiGoogleChrome} size={13} /><Icon path={mdiMicrosoftEdge} size={13} />{t('Chrome・Edge で動作します')}</span>
      </Column>
      <Column label="ABOUT">
        <LicenseLink />
        <PrivacyLink />
      </Column>
    </footer>
  );
}
