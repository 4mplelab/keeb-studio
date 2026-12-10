// The screenshots of the FW update guide (バックアップ page → 「FW を更新するとき」, docs/migration.md, the FW
// READMEs): drives a headless Chrome over CDP against the dev server's demo and writes public/guide/<theme>/*.png.
// Dates in file names are shown as YYYY-MM-DD, so the pictures do not age.
//   npm run dev   (in another terminal)
//   node scripts/guide-shots.mjs            both themes
//   node scripts/guide-shots.mjs light      one theme
import {spawn} from 'node:child_process';
import {mkdirSync, mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const themes = process.argv[2] ? [process.argv[2]] : ['light', 'dark'];
const BASE = process.env.GUIDE_BASE ?? 'http://localhost:5173';
for (const theme of themes) await shoot(theme);

async function shoot(theme) {
const outDir = join('public/guide', theme);
mkdirSync(outDir, {recursive: true});
const profile = mkdtempSync(join(tmpdir(), 'guide-shots-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${profile}`, '--window-size=1280,900', '--hide-scrollbars', 'about:blank',
], {stdio: 'ignore'});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, id = 0; const waiting = new Map();
for (let i = 0; i < 50 && !ws; i++) {
  await sleep(200);
  try { const list = await (await fetch('http://127.0.0.1:9333/json')).json(); const page = list.find(x => x.type === 'page'); if (page) ws = new WebSocket(page.webSocketDebuggerUrl); } catch { /* not up yet */ }
}
await new Promise(r => ws.addEventListener('open', r));
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const n = ++id; waiting.set(n, r); ws.send(JSON.stringify({id: n, method, params})); });
const js = async expr => { const r = await send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true}); if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails)); return r.result?.result?.value; };
const until = async (expr, ms = 60000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await js(expr)) return; await sleep(300); } throw Error('timeout: ' + expr); };
const shot = async (name, selectorExpr, pad = 12) => {
  const box = await js(`(() => { const el = ${selectorExpr}; el.scrollIntoView({block: 'center'}); const r = el.getBoundingClientRect(); return {x: r.x, y: r.y, w: r.width, h: r.height}; })()`);
  await sleep(400);
  const b = await js(`(() => { const el = ${selectorExpr}; const r = el.getBoundingClientRect(); return {x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height}; })()`);
  const r = await send('Page.captureScreenshot', {format: 'png', clip: {x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: b.w + pad * 2, height: b.h + pad * 2, scale: 2}});
  writeFileSync(`${outDir}/${name}.png`, Buffer.from(r.result.data, 'base64'));
  console.log('saved', name, box);
};
const byText = (tag, text) => `[...document.querySelectorAll('${tag}')].find(e => e.textContent.trim().startsWith(${JSON.stringify(text)}))`;
const cardOf = text => `${byText('h2', text)}.closest('section')`;

await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: theme}]});
await send('Page.navigate', {url: `${BASE}/`});
await until(`document.readyState === 'complete'`);
await js(`localStorage.setItem('appearance', JSON.stringify({theme: 'os', layout: 'us', size: 'm', os: 'auto', motion: 'reduce'})); localStorage.removeItem('presets:LisM'); true`);
await send('Page.navigate', {url: `${BASE}/lism/demo/backup`});
await until(`!!${byText('h2', 'ファイルに保存')} && !!${byText('button', '保存する')}`, 90000);
await sleep(800);

// Today's date in the file names becomes YYYY-MM-DD (only in the picture).
const undate = `(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) n.nodeValue = n.nodeValue.replace(/\\d{4}-\\d{2}-\\d{2}/g, 'YYYY-MM-DD'); return true; })()`;

// 1. Save to a file.
await js(undate);
await shot('1-save', cardOf('ファイルに保存'));

await shot('2-restore-drop', cardOf('ファイルから戻す'));

// 2. Restore: a file with the current settings, dropped on "ファイルから戻す", shows the confirmation.
await js(`${byText('button', '＋ いまの設定をプリセットにする')}.click(); true`);
// The name is asked in the app's own dialog.
await until(`!!document.querySelector('[role=dialog] input')`);
await js(`(() => { const input = document.querySelector('[role=dialog] input');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'FW 更新前');
  input.dispatchEvent(new Event('input', {bubbles: true})); input.form.requestSubmit(); return true; })()`);
await until(`(JSON.parse(localStorage.getItem('presets:LisM') || '[]')).length > 0`);
await js(`(() => {
  const backup = JSON.parse(localStorage.getItem('presets:LisM'))[0].backup;
  const file = new File([JSON.stringify(backup)], 'LisM-YYYY-MM-DD.json', {type: 'application/json'});
  const dt = new DataTransfer(); dt.items.add(file);
  const input = document.querySelector('input[type=file][accept=".json"]');
  input.files = dt.files; input.dispatchEvent(new Event('change', {bubbles: true})); return true; })()`);
await until(`!!${byText('h2', 'LisM-YYYY-MM-DD.json から戻す前に')}`);
await shot('3-restore-confirm', `${byText('h2', 'LisM-YYYY-MM-DD.json から戻す前に')}.closest('section')`);

// 3. After restoring, 「保存」 at the top right counts the changes.
await js(`${byText('button', '戻す')}.click(); true`);
await until(`!document.querySelector('header button[title="キーボードに保存"]').disabled`, 30000);
await sleep(800);
await shot('4-save-bar', `document.querySelector('header button[title="キーボードに保存"]').parentElement.parentElement`, 10);

ws.close(); chrome.kill();
await sleep(500);
rmSync(profile, {recursive: true, force: true});
}
