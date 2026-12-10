import {readFileSync} from 'node:fs';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
// @ts-expect-error: a plain .mjs build script (shared through Keebline)
import {keeblineNotices, licenseNotices} from './keebline/scripts/license-notices.mjs';

const app = JSON.parse(readFileSync(new URL('./src/app.config.json', import.meta.url), 'utf8'));

// Google Analytics, only when the site's host sets VITE_GA_MEASUREMENT_ID (G-…) for the build: the ID is not in the
// repository, so a fork that publishes the app sends nothing to 4mple Lab. The app reads the same variable to show
// its privacy page (/privacy). Page moves (history.pushState) are counted by GA4's enhanced measurement.
const gaId = /^G-[A-Z0-9]+$/.test(process.env.VITE_GA_MEASUREMENT_ID ?? '') ? process.env.VITE_GA_MEASUREMENT_ID! : '';
function analytics(): string {
  if (!gaId) return '';
  return `<script async src="https://www.googletagmanager.com/gtag/js?id=${gaId}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${gaId}');</script>`;
}

// Description and OGP (the card shown when the URL is shared). og:image needs an absolute URL, so it is left out without `url`.
function appMeta(): string {
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const description = [app.catch, app.lead].filter(Boolean).join(' ');
  const tags: [string, string, string][] = [
    ['name', 'description', description],
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', app.name],
    ['property', 'og:title', app.name],
    ['property', 'og:description', description],
    ['property', 'og:locale', 'ja_JP'],
    ['name', 'twitter:card', 'summary_large_image'],
  ];
  if (app.url) {
    tags.push(
      ['property', 'og:url', app.url],
      ['property', 'og:image', new URL('ogp.png', app.url).href],
      ['property', 'og:image:width', '1200'],
      ['property', 'og:image:height', '630'],
      ['property', 'og:image:alt', `${app.name} — ${app.catch ?? ''}`],
    );
  }
  return tags.filter(([, , v]) => v).map(([attr, key, v]) => `<meta ${attr}="${key}" content="${esc(v)}">`).join('\n');
}

export default defineConfig({
  // Where the app is published. Pages have URLs like /lism/keymap, so assets need an absolute base.
  // "/" for a site of its own (Cloudflare Pages); "/<repository>/" for GitHub Pages and the like.
  base: app.base ?? '/',
  plugins: [react(), tailwindcss(), {name: 'app-name', transformIndexHtml: html => html.replace('%APP_NAME%', app.name).replace('%APP_META%', appMeta()).replace('%APP_ANALYTICS%', analytics())},
    // licenses.txt: the npm packages in the bundle, then what Keebline copies in (icons, tables, protocol files).
    // The trackpad settings page is a bundle of its own with its own trackpad/licenses.txt.
    licenseNotices({include: ['tailwindcss'], extra: () => [
      ...keeblineNotices(),
      'The trackpad settings page (trackpad/) lists its own third-party software in trackpad/licenses.txt.',
    ]})],
});
