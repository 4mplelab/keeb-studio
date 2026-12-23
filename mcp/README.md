# @4mplelab/keeb-studio-mcp

[4mple Keeb Studio](https://4mple-keeb-studio.pages.dev/) の「AI とつなぐ」の中継です。
使い方は [docs/ai.md](https://github.com/4mplelab/keeb-studio/blob/main/docs/ai.md) にあります。

```sh
claude mcp add keeb-studio -- npx -y @4mplelab/keeb-studio-mcp --stdio
```

```text
AI ──MCP（HTTP）──▶ 中継 ──WebSocket──▶ 開いている Keeb Studio ──USB／BLE──▶ キーボード
```

キーボードにつながっているのはブラウザだけなので、中継は AI の頼みをページに渡し、答えを返すだけです。
道具（何ができるか）はページ側（`src/lib/ai-tools.ts`）にあり、中継は中身を知りません。
道具を足しても、中継は直さなくて済みます。

## 構成

| フォルダ | 中身 |
| --- | --- |
| `core/` | ページと中継のやり取りの決まり（`protocol.ts`）、MCP の受け答え（`mcp-http.ts`）、ページへの取り次ぎ（`page-link.ts`）。どの中継でも同じものを使う |
| `cloudflare/` | インターネット経由の中継（Cloudflare Workers ＋ Durable Objects） |
| `local/` | このパソコンの中継（Node） |

アプリ版（Tauri など）を作るときも、`core/` をそのまま使い、入口だけを足します。

## ページと中継のやり取り

1 本の WebSocket で、JSON の文字のメッセージをやり取りします（`core/protocol.ts`）。

| 向き | メッセージ |
| --- | --- |
| ページ → 中継 | `{type: 'hello', protocol: 1, app, version, tools}`：つないだとき。道具の一覧を渡す |
| 中継 → ページ | `{type: 'call', id, name, arguments}`：道具を実行する |
| ページ → 中継 | `{type: 'result', id, result}`：その答え |
| ページ → 中継 | `ping`（文字だけ）。中継は `pong` を返す |

- 1 つの鍵（ローカルは 1 つの中継）につなげるページは 1 つです。新しいページがつなぐと、前のページは閉じられます（コード 4000）
- MCP は Streamable HTTP で、セッションを持ちません。POST ごとに JSON で答えます

## インターネット経由（Cloudflare）

- AI は `/k/<鍵>/mcp`、ページは `/k/<鍵>/page` につなぎます
- 鍵は Keeb Studio が作る 32 バイトの乱数（base64url で 43 文字）です
- 鍵ごとに Durable Object を 1 つ使います。名前は鍵の SHA-256 で、鍵そのものは残しません
- 残すのは道具の一覧だけです。キーマップは保存しません
- 待っている間は眠ります（WebSocket Hibernation）。`ping` は眠ったまま答えます
- つなげるページは `wrangler.jsonc` の `PAGE_ORIGINS` で決めます

```sh
npm install
npm run dev       # 手元で動かす（http://127.0.0.1:8787）
npm run deploy    # 公開する（先に npx wrangler login）
```

公開したら、URL をアプリの `src/app.config.json` の `mcpRelay` に入れます。
`mcpRelay` がないと、アプリの「つなぎ先」は「このパソコンの中継」だけになります。

## このパソコン（Node）

```sh
npm run local                       # http://127.0.0.1:47322/mcp、ページは ws://127.0.0.1:47322/page
node local/server.ts --port 47400   # ポートを変える（アプリの設定も合わせる）
node local/server.ts --stdio        # 標準入出力で AI とつなぐ（AI が起動する形）
```

- 127.0.0.1 だけで待ち受けます
- つなげるページは、Keeb Studio（プレビューも含む）と、このパソコンの開発サーバー（`http://localhost:*`）です。ほかは `--allow-origin https://example.com` で足します
- `--stdio` で、すでに同じポートで中継が動いているときは、その中継に取り次ぎます。その中継が止まったら、自分で開き直します
- Node 22.18 以降は TypeScript のまま動きます。`npm run build` で `dist/` に JavaScript を作ります

npm への公開（`@4mplelab/keeb-studio-mcp`）：

```sh
npm version patch   # local/server.ts の VERSION も同じ版にする（テストで確かめる）
npm publish         # 型チェック・テスト・ビルドのあと公開される
```

## テスト

```sh
npm test            # ローカルの中継を起動して、ページと AI の流れを確かめる
npm run typecheck   # Node 用と Cloudflare 用の型チェック
```

共通部分と道具のテストは、リポジトリのルートの `test/ai-mcp.test.ts` です（`npm test`）。
