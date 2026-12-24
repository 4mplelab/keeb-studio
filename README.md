# 4mple Keeb Studio

[![CI](https://github.com/4mplelab/keeb-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/4mplelab/keeb-studio/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Web](https://img.shields.io/badge/web-4mple--keeb--studio.pages.dev-black)](https://4mple-keeb-studio.pages.dev/)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/help/dark/keymap-edit.jpg">
  <img alt="4mple Keeb Studio：キーマップの画面でキーの役割を選んでいるところ" src="public/help/light/keymap-edit.jpg">
</picture>

**4mple Lab のキーボードの設定を、ブラウザから変えるアプリです。**
FW を書き換えずに、キーマップや判定時間などを変えられます。

🌐 **ブラウザ版**：https://4mple-keeb-studio.pages.dev/

---

## ✨ できること

| 機能 | 内容 |
| --- | --- |
| ⌨️ キーマップ | キーの役割を画面で選んで割り当て。レイヤーの切り替えにも対応 |
| 🔗 コンボ | 複数のキーを同時に押したときの動作を登録 |
| ⏱️ 判定時間 | キーの反応時間（判定の時間）を調整 |
| 💡 LED | 光り方や色を設定 |
| 🖱️ トラックパッド | IQS9151 の感度などを設定（[詳細](#トラックパッド)） |
| 💾 バックアップ | 設定を保存し、FW 更新後に引き継ぎ |
| 🤖 AI とつなぐ | AI（Claude など）が、キーマップや設定を読んだり変えたりできる。保存は自分で押したときだけ（[使い方](docs/ai.md)） |
| 🎮 デモ | キーボードがなくても、すべての画面を試せる |

<table>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="public/help/dark/keymap.jpg">
        <img alt="キーマップの画面" src="public/help/light/keymap.jpg">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="public/help/dark/combo.jpg">
        <img alt="コンボの画面" src="public/help/light/combo.jpg">
      </picture>
    </td>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="public/help/dark/timing.jpg">
        <img alt="判定時間の画面" src="public/help/light/timing.jpg">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="public/help/dark/led.jpg">
        <img alt="LEDの画面" src="public/help/light/led.jpg">
      </picture>
    </td>
  </tr>
</table>

---

## 🚀 はじめかた

1. **Chrome か Edge** でブラウザ版を開く
2. キーボードを **USB** か **BLE** でつなぐ
   - BLE のときは、先にキーボードでロックを解除します
3. 変えたい画面を選んで、保存する

キーボードがなくても、見本のキーボード（デモ）ですべての画面を試せます。デモで保存しても何も書き込まれません。

画面ごとの使い方は、アプリ右上の **?**（[/help](https://4mple-keeb-studio.pages.dev/help)）で見られます。

---

## 🔧 カスタマイズ・移行

- 🍴 **フォークして作り変える**：自分の ZMK キーボード用に作り変えて公開できます。
  → [docs/customize.md](docs/customize.md)
- 📦 **FW 更新で設定を引き継ぐ**：
  → [docs/migration.md](docs/migration.md)（アプリの「バックアップ」ページにも同じ手順があります）

---

## 🛠️ 開発

キーボードとのやり取りと描画は、サブモジュール `keebline/`（[4mplelab/keebline](https://github.com/4mplelab/keebline)、Chirakey と共有）を使います。
共通部分は keebline 側で直し、このリポジトリではサブモジュールの参照先を更新します。

```sh
git clone --recurse-submodules https://github.com/4mplelab/keeb-studio.git
npm install
npm run dev     # 開発サーバー
npm run build   # 本番ビルド
```

> ⚠️ 接続には **Web Serial / Web Bluetooth** を使うため、**Chrome か Edge** で開きます。

### トラックパッド

IQS9151 の設定画面は、モジュールのリポジトリ [4mplelab/zmk-feature-iqs9151-settings](https://github.com/4mplelab/zmk-feature-iqs9151-settings) の画面を、サブモジュール `vendor/iqs9151-settings` からそのままビルドして埋め込みます。

- `npm run trackpad-ui` → `public/trackpad` に出力（`npm run build` でも作成）
- 画面のコードはこのリポジトリに置かず、キーボードとの通信だけ `src/components/TrackpadPanel.tsx` でこのアプリの接続を通します
- 開発中に初めて開くときは、先に `npm run trackpad-ui` を実行してください

---

## 📁 構成

```text
src/
├── app.config.json   アプリ名とキーボードを選ぶ画面のリンク
├── keyboards/        キーボードごとのフォルダ（定義・keymap-drawer の設定・選択画面の絵）
├── lib/              接続・機種の判定・キーの見た目・デモ
├── components/       キーマップの図など
└── styles/           色・フォント（tokens.css）
mcp/                  「AI とつなぐ」の中継（Cloudflare 用・このパソコン用）→ mcp/DEVELOPMENT.md
```

## 🌏 言語

日本語の文字をそのまま鍵にして、英語は `src/i18n/en.json` に書きます。

- 画面の文字を足したり変えたりしたら、`python3 scripts/i18n-keys.py` で訳のない文字を確かめます
- `--write` を付けると、en.json に空の項目を足します

## 🚢 公開

Cloudflare Pages をリポジトリにつないで公開しています。

- `main` に push すると、Cloudflare Pages がビルドして公開します（設定は [docs/customize.md](docs/customize.md) の「公開する」）
- GitHub Actions（`.github/workflows/ci.yml`）は、push のたびにテストとビルドを確かめるだけです

## 📄 ライセンス

**MIT**

ビルドすると、サイトに入っているほかのソフトウェア（npm のパッケージと Keebline が取り込んだもの）のライセンスを `licenses.txt` に書き出します（Keebline の `scripts/license-notices.mjs`）。

- アプリの「設定」ページのいちばん下と、最初の画面の下からリンクしています
- トラックパッドの画面は別のビルドなので、`trackpad/licenses.txt` に自分の分を書き出します
