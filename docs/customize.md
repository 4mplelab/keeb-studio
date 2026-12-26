# 自分のキーボード用に作り変える

このアプリはフォークして、自分の ZMK キーボード用に作り変えて公開できます。
コードをほとんど触らずに、次の 3 つを変えるだけで済むようにしています。

1. アプリの名前とリンク：`src/app.config.json`
2. 色：`src/styles/tokens.css`
   ブラウザのタブと最初の画面のアイコン：`public/favicon.svg`
3. キーボード：`src/keyboards/<id>/`

キーボードの FW は、ZMK Studio に対応している必要があります（`CONFIG_ZMK_STUDIO=y`）。
キーマップの編集より先の機能（コンボ・マクロ・判定時間・接続・省電力など）は、cormoran 氏の ZMK フォークと各モジュールが FW に入っているときだけ使えます。入っていない機能は、画面に「この FW では変えられません」と出ます。

## 1. アプリの名前とリンク

`src/app.config.json` を書き換えます。

```json
{
 "name": "My Keyboard Studio",
 "links": [
  {"label": "製品ページ", "url": "https://example.com/"}
 ]
}
```

- `name`：ヘッダーとブラウザのタブに出る名前
- `catch`・`lead`：キーボードを選ぶ画面の上に出る、アプリのキャッチフレーズと短い説明
- `url`：公開する URL（末尾は `/`）。URL を共有したときのカード（OGP）の画像とリンクに使う。なければ画像なしのカードになる
- `base`：公開する場所のパス。自分のドメインや Cloudflare Pages なら `/`、GitHub Pages のように `https://<ユーザー>.github.io/<リポジトリ>/` に置くなら `/<リポジトリ>/`
- `links`：キーボードを選ぶ画面の下に並ぶリンク
- `sponsor`：寄付のページの URL（GitHub Sponsors など）。GitHub・X のアイコンの左に「寄付」と出る。消すと出ない
- `social`：GitHub・X のアイコンのリンク
- `mcpRelay`：「AI とつなぐ」のインターネット経由の中継の URL。自分の Cloudflare に置く（[mcp/DEVELOPMENT.md](../mcp/DEVELOPMENT.md)）。消すと「このパソコンの中継」だけになる

## 2. 色

`src/styles/tokens.css` の色を書き換えます。
ライトとダークの両方の色があるので、両方とも変えてください。

ブラウザのタブと最初の画面のヘッダーのアイコンは `public/favicon.svg` です。自分のアイコンに置き換えてください。

URL を共有したときのカードの画像は `public/ogp.png`（1200×630）です。
元は `design/ogp.html` で、直したら Chrome で撮り直します。

```sh
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars \\
  --force-device-scale-factor=1 --window-size=1200,630 \\
  --screenshot="$PWD/public/ogp.png" "file://$PWD/design/ogp.html"
```

カードの文字は `app.config.json` の `name`・`catch`・`lead` から作ります。

## 3. キーボード

`src/keyboards/` の下に、キーボードごとのフォルダを作ります。
フォルダを置くとキーボードを選ぶ画面に出て、消すと出なくなります（並びはフォルダ名の順）。
LisM・LisM Pro のフォルダは、要らなければ消してください。

```text
src/keyboards/my-board/
  keyboard.json   キーボードの定義（必須）
  drawer.yaml     キーの表示に使う keymap-drawer の config.yaml（なくてもよい）
  card.svg        キーボードを選ぶ画面の絵（なくてもよい。ないときは layout からキーボードの図を描く。png・jpg・webp も使える）
  demo.json       「キーボードなしで試す」のキーマップ（なくてもよい）
```

`demo.json` は、キーボードの ZMK のキーマップから作ります。デモが実物と同じ配列で始まります。

```sh
node scripts/demo-keymap.mjs path/to/zmk-config/config/<keyboard>.keymap > src/keyboards/<id>/demo.json
```

キーマップを変えたら作り直してください。

### keyboard.json

いちばん小さい例です。

```json
{
 "schemaVersion": 1,
 "id": "my-board",
 "name": "My Board",
 "card": {"note": "40% の分割キーボード", "image": "card.svg"},
 "match": {"studioDeviceName": ["My Board"]},
 "halves": [
  {"id": "right", "role": "central", "label": "右手"},
  {"id": "left", "role": "peripheral", "label": "左手"}
 ],
 "slots": [],
 "links": {}
}
```

- `id`：フォルダ名と同じにします
- `path`（なくてもよい）：URL に出す名前（`/lism/keymap` の `lism`）。なければ `id`
- `name`：キーボードを選ぶ画面とヘッダーに出る名前
- `card`：キーボードを選ぶ画面のキャッチコピー（`catch`、なくてもよい）と説明文（`note`）と絵（絵のファイルは同じフォルダに置く）。絵を指定しなければ、`layout` からキーマップの画面と同じ図を描く（キーの文字は既定レイヤーから。タップダンスなど読み取れないキーは `card.labels` で指定：`{"0": "Q"}`）
- `match.studioDeviceName`：FW の `ZMK_KEYBOARD_NAME`。つないだキーボードを、この名前で判定します
- `halves`：左右の名前と、どちらが親機（central）か
- `layout`（なくてもよい）：キーの位置。「キーボードなしで試す」の見本に使います。つないだときは FW から読むので要りません

`keyboard.json` に合わないキーボードをつないでも、キーマップの編集はできます。
その場合、モジュールの画面などキーボード固有の機能は出ません。

### そのほかの項目（なくてもよい）

- `behaviors`：キーボード独自の動作（ZMK にない、自分で作った behavior）の名前。「そのほかの動作」のボタンとキーの表示に使う。キーはキーマップでの別名（`&bat_type` なら `bat_type`）。`name` は FW が伝える名前（別名が届かないときの照合用）、`group` はボタンを並べるまとまり（なければ「キーボード本体」）、`note` はボタンの下に出す説明（使えない条件など）、`values` は引数の値ごとの表示名（`label`。キーの上に短く出すときは `key`、`constant` はキーマップの定数名で、デモで使う。`icon` はボタンの絵（`battery`・`power`・`bt` など、アプリが描くものの名前）、`mark` は絵に添える文字（`AL` など））。編集パネルのボタンの名前は `key` があればそれ、なければ `label`。LisM Pro の `bat_type` が見本です
- `links`：キーボードのページへのリンク。`guide`（使い方。メニューのいちばん下に出る）、`moduleSwap`（モジュールの付け替え方。モジュールの画面に出る）、`product`（製品ページ）
- `firmware`：FW の更新の案内。`repo`（GitHub の `owner/name`）、`tags`（対象にするリリースのタグの正規表現。別のブランチのリリースを外すときに使う。例：`^v[0-9.]+$`）、`steps`（書き込みの手順）。本体の画面とお知らせのベルで、最新のリリースと比べます。`tags` がなければ、すべてのリリースが対象です
  - キーボードの FW に [zmk-feature-web-firmware-updater](https://github.com/4mplelab/zmk-feature-web-firmware-updater) を入れると、本体の画面の「最新にする」で、USB でつないで左右の FW を更新できます。最新の版は、FW に設定された公開先（GitHub Pages）から取ります。入れていない FW は、今までどおり `steps` の手順を出します。`appEnd`（設定の保存場所の先頭のアドレス）を書くと、そこまで届く FW は書き込みません
- `migrateFrom`：バックアップを移せる別の機種の `id`。キー番号はそのまま移します（例：LisM Pro の `["lism"]`）。前の機種の初期のままのキーは、こちらの初期の割り当てを残すか、すべて前の機種のとおりにするかを選べます（前の機種の初期は、その `demo.json` と比べます）
- `colors`：外見の画面で選べる色。`{"case": [["ホワイト", "#F4F4F2"]], "caps": [...]}`
- 文字は日本語で書きます。英語は `src/i18n/en.json` に同じ日本語を鍵にして足します（`python3 scripts/i18n-keys.py` で訳のない文字を確かめられます）

### モジュール（ZeroShift）

[ZeroShift](https://github.com/te9no/zmk-feature-zeroshift) でモジュールを付け替えるキーボードは、`slots` と `modules` を書きます。
LisM の `src/keyboards/lism/keyboard.json` が見本です。

`modules`：付けられるモジュールの種類

```json
{"type": "trackball", "name": "トラックボール", "zeroshiftMode": 5, "ballSizes": [10, 12, 14, 19], "defaultBallSize": 14}
```

- `type`：アプリでの描き方と説明を決めます。`none`・`switch`・`encoder-v`・`encoder-h`・`stick4`・`trackball` のどれか
- `name`：画面に出る名前
- `zeroshiftMode`：FW の ZeroShift のモード番号
- `ballSizes`・`defaultBallSize`：トラックボールだけ。選べるボールの大きさ（mm）

`slots`：モジュールを付ける場所（ソケット）

- `half`：`left` か `right`
- `label`：画面に出る名前（例：左側のモジュール）
- `positions`：そのソケットにあるキーの番号
- `zeroshift.slot`：FW の ZeroShift のスロット番号
- `uses`：モジュールの種類ごとに使うキーと、その役割（例：`{"33": "押す"}`）。ここにないキーは、キーマップの図から隠します
- `ballRemoves`（なくてもよい）：大きいボールで使えなくなるキー（例：`{"19": 32}` は 19 mm のとき 32 番のキーを隠す）
- `sensor`（なくてもよい）：エンコーダーを付けたときの、FW のセンサーの番号（runtime-sensor-rotate）。回したときの動作をレイヤーごとに変えるのに使います
- `pointer`（なくてもよい）：トラックボールを付けたときの、runtime-input-processor の `processor-label`。`processor` はポインター、`scroll` はスクロール用、`scrollDivisor` は出荷時のスクロールの `scale-divisor`（100% の基準）。「縦の動きをまっすぐにする」（zmk-input-processor-straighten）を入れるときは、その `setting-key` を `processor` と同じ名前にします
- `defaults`：モジュールを付け替えたときに戻す、FW の初期の割り当て。手で書かずに、次のコマンドで .keymap から作ります

```sh
npm run socket-defaults -- path/to/my_board.keymap src/keyboards/my-board/keyboard.json
```

## 公開する

[Cloudflare Pages](https://developers.cloudflare.com/pages/get-started/git-integration/) にリポジトリをつなぎます。
静的なサイトなので、無料の枠で公開できます。

1. Cloudflare のダッシュボードで Workers & Pages → 作成 → Pages → Git に接続、からリポジトリを選ぶ
2. ビルドの設定を次のようにする
   - ビルドコマンド：`npm run build`
   - 出力先：`dist`
3. 保存すると、ビルドして公開されます。以降は main に push するたびに公開し直します

Node.js の版は `.node-version` で指定しています。

Google アナリティクスを使うときは、Cloudflare Pages の環境変数に `VITE_GA_MEASUREMENT_ID`（`G-` で始まる測定 ID）を入れます。
入れたときだけ計測タグが入り、プライバシーポリシーのページ（`/privacy`）とフッターのリンクが出ます。
共通ライブラリの `keebline/` はサブモジュールなので、`.gitmodules` の URL が公開リポジトリを指している必要があります。

ページの URL は `/<キーボード>/<ページ>`（例：`/lism/keymap`、デモは `/lism/demo/keymap`）です。
`<キーボード>` は keyboard.json の `path`（なければ `id`）です。
どの URL を開いても `index.html` を返す置き場所が必要です。

- Cloudflare Pages：`404.html` を置かなければ、そうなります（そのままで動きます）
- GitHub Pages：`app.config.json` の `base` を `/<リポジトリ>/` にし、ビルドのあとで `dist/index.html` を `dist/404.html` にコピーします
- そのほか：すべてのパスを `index.html` に向ける設定（SPA のフォールバック）をします

手元で確かめるときは次のとおりです。

```sh
npm install
npm run dev     # 開発用（http://localhost:5173/）
npm run build   # 公開用のファイルを dist/ に作る
```

## 元のリポジトリの変更を取り込む

キーボードの情報と見た目は、上の 3 か所にまとめています。
それ以外を変えなければ、元のリポジトリの変更を取り込むときに衝突しにくくなります。
