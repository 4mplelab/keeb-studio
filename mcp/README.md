# @4mplelab/keeb-studio-mcp

Claude などの AI から、[4mple Keeb Studio](https://4mple-keeb-studio.pages.dev/) でつないだキーボードのキーマップや設定を、読んだり変えたりするための MCP サーバーです。
あなたのパソコンの中だけで動く中継で、4mple Lab のサーバーは通りません。

> インストールなしで使える「インターネット経由」もあります。はじめての方は、[AI とつなぐ（使い方）](https://4mple-keeb-studio.pages.dev/help/ai)を見てください。

## できること

- キーマップを読んで相談に乗る
- キー・レイヤー・コンボ・マクロ・タップダンスを変える
- 判定時間・トラックボール・エンコーダー・接続・省電力・LED などの設定を変える

AI が変えたものは、Keeb Studio で「キーボードに保存」を押すまで保存されません。
AI は保存できません。

## 必要なもの

- Node.js 20 以降
- パソコンの Chrome か Edge
- 4mple Keeb Studio に対応したキーボード（LisM など）

## 使い方

### 1. AI に登録する

Claude Code：

```sh
claude mcp add --scope user keeb-studio -- npx -y @4mplelab/keeb-studio-mcp --stdio
```

Claude Desktop（設定ファイル `claude_desktop_config.json`）：

```json
{
  "mcpServers": {
    "keeb-studio": {
      "command": "npx",
      "args": ["-y", "@4mplelab/keeb-studio-mcp", "--stdio"]
    }
  }
}
```

すでに `mcpServers` があるときは、その中に `"keeb-studio"` の部分だけを足します。

そのほかの AI では、起動のコマンドに次を登録します。

```sh
npx -y @4mplelab/keeb-studio-mcp --stdio
```

中継は、AI が起動するときに一緒に起動します。

### 2. Keeb Studio とつなぐ

1. [4mple Keeb Studio](https://4mple-keeb-studio.pages.dev/) の「設定」→「AI とつなぐ」で、「AI から使う」にチェックを入れる
2. 「つなぎ先」を「このパソコンの中継」にする
3. Chrome が「ローカルネットワークへのアクセス」の許可を求めたら、許可する
4. キーボードをつなぎ、ロックを解除して、AI に頼む

## 知っておくこと

- 中継は `127.0.0.1:47322` で待ち受けます。ほかのパソコンからはつながりません
- AI が読んだキーマップや設定は、お使いの AI のサービスに送られます
- いくつかの AI で同時に使えます

うまくいかないときは、[docs/ai.md の「困ったとき」](https://github.com/4mplelab/keeb-studio/blob/main/docs/ai.md#困ったとき)を見てください。

しくみと開発の説明は [DEVELOPMENT.md](https://github.com/4mplelab/keeb-studio/blob/main/mcp/DEVELOPMENT.md) にあります。
