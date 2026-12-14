import {t} from './i18n.ts';

/**
 * This app's release notes, newest first, written by hand for each version (BASE/changelog, ChangelogPage).
 * The first entry is the current version: package.json's `version` must match it (test/changelog.test.ts).
 * The keyboards' FW has its own notes on GitHub (本体 → 変更点).
 */
export type ChangeKind = 'add' | 'change' | 'fix';
export type Release = {version: string; date: string; changes: {kind: ChangeKind; items: string[]}[]};

export const releases: Release[] = [
  {version: '1.0.0', date: '2026-12-14', changes: [
    {kind: 'add', items: [
      t('最初の版です。キーマップ・コンボ・判定時間・モジュール・接続・本体・LED の設定を、ブラウザから変えられます。'),
      t('設定をバックアップに保存して、あとで戻せます。LisM のバックアップは、LisM Pro にも移せます。'),
      t('この「変更点」のページを追加しました。'),
    ]},
  ]},
];

/** The version this site is running, e.g. "v1.0.0". */
export const appVersion = `v${releases[0].version}`;
