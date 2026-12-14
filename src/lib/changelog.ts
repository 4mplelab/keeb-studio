import {t} from './i18n.ts';

/**
 * This app's release notes, newest first, written by hand for each version (BASE/changelog, ChangelogPage).
 * The first entry is the current version: package.json's `version` must match it (test/changelog.test.ts).
 * The keyboards' FW has its own notes on GitHub (本体 → 変更点).
 */
export type ChangeKind = 'add' | 'change' | 'fix';
export type Release = {version: string; date: string; changes: {kind: ChangeKind; items: string[]}[]};

export const releases: Release[] = [
  {version: '1.4.1', date: '2026-12-14', changes: [
    {kind: 'add', items: [
      t('マクロで「押したまま」のあとに「離す」がないとき、注意を出すようにしました。'),
      t('ヘッダーの US/JIS にマウスを乗せると、いまの接続先と色の意味が出るようにしました。'),
    ]},
    {kind: 'change', items: [
      t('コンボ・マクロ・タップダンスの画面を整理しました。名前の変更と削除を上にまとめ、項目ごとに区切りました。'),
      t('タップダンスは、行を押して変え、回数ごとに削除できるようにしました。次の回数は下から追加します。'),
      t('追加のボタンとリンクの見た目を揃えました。'),
    ]},
  ]},
  {version: '1.4.0', date: '2026-12-14', changes: [
    {kind: 'add', items: [
      t('LisM のバックアップを、LisM Pro に移せるようになりました。変えたキーだけ移すか、すべて LisM のとおりにするかを選べます。'),
      t('バックアップに、判定時間・モジュール・接続・省電力・LED の設定も入るようになりました。'),
      t('この「変更点」のページを追加しました。'),
    ]},
    {kind: 'change', items: [
      t('はじめの画面の下の部分を、見やすく整理しました。'),
    ]},
    {kind: 'fix', items: [
      t('マクロ・タップダンスを削除すると、割り当てていたキーからも外れるようにしました。'),
      t('マクロ・タップダンスを追加・削除したとき、一覧や残りの数がずれることがあるのを直しました。'),
      t('レイヤーの移動が、すぐ画面に出るようにしました。'),
    ]},
  ]},
  {version: '1.3.0', date: '2026-12-13', changes: [
    {kind: 'add', items: [
      t('マクロ・タップダンスを編集できるようになりました。'),
      t('ロックを解除するキーへ行けなくなるキーマップは、保存の前に確認するようにしました。'),
      t('GitHub・X へのリンクを追加しました。'),
    ]},
    {kind: 'fix', items: [
      t('Bluetooth で、読み込みが遅い・表示が誤ることがあるのを直しました。'),
      t('読めないタップダンスが 1 つあっても、ほかのタップダンスを読めるようにしました。'),
    ]},
  ]},
  {version: '1.2.0', date: '2026-12-12', changes: [
    {kind: 'add', items: [
      t('JIS 設定の PC で使えるようになりました（接続先ごとの US/JIS と、Ctrl の入れ替え）。'),
      t('PC の配列とキーボードの US/JIS が合っていないとき、注意を出すようにしました。'),
      t('使い方を、画面ごとのページに分けました。? で、いま開いている画面のページが開きます。'),
    ]},
    {kind: 'change', items: [
      t('接続の設定・省電力・接続先の名前、マクロ・タップダンスの削除も、「キーボードに保存」でまとめて保存するようにしました。'),
      t('FW にない動作のキーを、Unknown と表示して目立たせるようにしました。'),
    ]},
    {kind: 'fix', items: [
      t('公式の ZMK につなぐと、時間切れになることがあるのを直しました。'),
      t('消したコンボが、つなぎ直すと戻ったように見えるのを直しました。'),
    ]},
  ]},
  {version: '1.1.0', date: '2026-12-11', changes: [
    {kind: 'add', items: [
      t('プライバシーポリシーのページを追加しました。'),
    ]},
    {kind: 'change', items: [
      t('キーを割り当てたあと、次のキーへ移らないのを既定にしました。'),
    ]},
  ]},
  {version: '1.0.0', date: '2026-12-10', changes: [
    {kind: 'add', items: [
      t('公開しました。キーマップ・コンボ・判定時間・モジュール・接続・本体・LED の設定を、ブラウザから変えられます。'),
    ]},
  ]},
];

/** The version this site is running, e.g. "v1.0.0". */
export const appVersion = `v${releases[0].version}`;
