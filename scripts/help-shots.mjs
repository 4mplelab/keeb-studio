// The screenshots of the help (src/help/pages.tsx): drives a headless Chrome over CDP against the dev server's demo
// and writes public/help/<theme>/<name>.jpg, as the app looks at 1280 px wide, made 972 px wide.
//   npm run dev   (in another terminal)
//   node scripts/help-shots.mjs                  every shot below, both themes
//   node scripts/help-shots.mjs module backup    only these
// HELP_BASE: the dev server (default http://localhost:5173).
import {spawn, execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const BASE = process.env.HELP_BASE ?? 'http://localhost:5173';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const byText = (tag, text) => `[...document.querySelectorAll('${tag}')].find(e => e.textContent.trim().startsWith(${JSON.stringify(text)}))`;
/** A module on the keyboard drawing (its title: 左側のモジュール：…). */
const moduleOn = side => `[...document.querySelectorAll('svg g')].find(g => g.querySelector(':scope > title')?.textContent.startsWith(${JSON.stringify(side + 'のモジュール')}))`;
/** A role in the key editor's list (its icon comes before the name). */
const role = name => `[...document.querySelectorAll('button[aria-pressed]')].find(e => e.textContent.includes(${JSON.stringify(name)}))`;
/** The element whose own text is this (a heading or a label, whatever its tag). */
const leaf = text => `[...document.querySelectorAll('main *')].find(e => !e.children.length && e.textContent.trim() === ${JSON.stringify(text)})`;
const keyCap = label => `[...document.querySelectorAll('svg text')].find(e => e.textContent.trim() === ${JSON.stringify(label)})`;

// Each shot: the demo page to open, and what to do there before taking it.
const SHOTS = {
  start: {path: '/', ready: `!!${byText('button', 'BLE でつなぐ')}`},
  keymap: {path: '/lism/demo/keymap', ready: `!!${keyCap('W')}`},
  'keymap-edit': {path: '/lism/demo/keymap', ready: `!!${keyCap('W')}`, async run(s) {
    await s.click(keyCap('A'));
    await s.until(`!!${role('文字・記号を入力')}`);
    await s.js('scrollTo(0, document.documentElement.scrollHeight); true');
  }},
  'keymap-modtap': {path: '/lism/demo/keymap', ready: `!!${keyCap('W')}`, async run(s) {
    await s.click(keyCap('A'));
    await s.until(`!!${role('長押しで別のキー')}`);
    await s.js(`(${role('長押しで別のキー')}).click(); true`);
    await s.js('scrollTo(0, document.documentElement.scrollHeight); true');
  }},
  'keymap-layout': {path: '/lism/demo/keymap', ready: `!!${keyCap('W')}`, async run(s) {
    await s.click(keyCap('A'));
    await s.until(`!!${role('配列・OS')}`);
    await s.js(`(${role('配列・OS')}).click(); true`);
    await s.js('scrollTo(0, document.documentElement.scrollHeight); true');
  }},
  // The modules' panels under the keymap: the encoder (its turn), the trackball (its direction).
  encoder: {path: '/lism/demo/keymap', ready: `!!${moduleOn('左側')}`, async run(s) {
    await s.click(moduleOn('左側'));
    await s.until(`document.body.innerText.includes('回したときの感度')`);
    await s.js('scrollTo(0, document.documentElement.scrollHeight); true');
  }},
  ball: {path: '/lism/demo/keymap', ready: `!!${moduleOn('右側')}`, async run(s) {
    await s.click(moduleOn('右側'));
    // センサーの向き is folded away: open it.
    await s.until(`!![...document.querySelectorAll('main summary')].find(e => e.textContent.startsWith('センサーの向き'))`);
    await s.js(`(() => { const x = [...document.querySelectorAll('main summary')].find(e => e.textContent.startsWith('センサーの向き')); x.parentElement.open = true; x.scrollIntoView({block: 'center'}); return true; })()`);
  }},
  connection: {path: '/lism/demo/connection', ready: `!!${byText('h2', '電波')}`},
  radio: {path: '/lism/demo/connection', ready: `!!${byText('h2', '電波')}`, async run(s) {
    await s.js(`(${byText('h2', '電波')}).closest('section').scrollIntoView({block: 'start'}); scrollBy(0, -84); true`);
  }},
  // A firmware from before v2.3.0 (?fw=old): 電波 with the version chip, pointed at so its note shows.
  'fw-chip': {path: '/lism/demo/connection?fw=old', ready: `!!${byText('h2', '電波')}`, async run(s) {
    await s.js(`(${byText('h2', '電波')}).closest('section').scrollIntoView({block: 'center'}); true`);
    await s.hover(`(${byText('h2', '電波')}).closest('section').querySelector('button')`);
  }},
  // LisM Pro's own settings (本体), from its demo.
  pro: {path: '/lism-pro/demo/device', ready: `!!${byText('h2', '背面を合わせて切る')}`, async run(s) {
    await s.js(`(${byText('h2', '背面を合わせて切る')}).closest('section').scrollIntoView({block: 'start'}); scrollBy(0, -84); true`);
  }},
  combo: {path: '/lism/demo/combo', ready: `document.body.innerText.includes('コンボを追加')`, async run(s) {
    await s.js(`(${byText('button', 'D')} ?? document.querySelector('main li button'))?.click(); true`);
  }},
  macro: {path: '/lism/demo/combo', ready: `document.body.innerText.includes('コンボを追加')`, async run(s) {
    await s.click(byText('button', 'マクロ'));
    await sleep(500);
    await s.click(`[...document.querySelectorAll('main button, main [role=button]')].find(e => e.textContent.trim().startsWith('署名'))`); // the demo's macro
    await s.until(`document.body.innerText.includes('押して離す')`, 10000);
  }},
  timing: {path: '/lism/demo/timing', ready: `document.body.innerText.includes('同時押し')`},
  module: {path: '/lism/demo/module', ready: `document.body.innerText.includes('付け替えの手順')`},
  led: {path: '/lism/demo/led', ready: `document.body.innerText.includes('電池残量')`},
  backup: {path: '/lism/demo/backup', ready: `!!${byText('h2', 'ファイルに保存')}`, async run(s) {
    // Today's date in the file name becomes YYYY-MM-DD, so the picture does not age.
    await s.js(`(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) n.nodeValue = n.nodeValue.replace(/\\d{4}-\\d{2}-\\d{2}/g, 'YYYY-MM-DD'); return true; })()`);
  }},
  settings: {path: '/lism/demo/appearance', ready: `document.body.innerText.includes('キーボードの色')`},
  // 本体 and the steps of 「最新にする」 (the demo writes nothing; it shows the first-time device choice once).
  device: {path: '/lism/demo/device', ready: `!!${byText('button', '最新にする')}`},
  // A self-update version (the demo's own): the left half through the right, then the right.
  'fw-self': {path: '/lism/demo/device', ready: `!!${byText('button', '最新にする')}`, run: s => fwSelf(s, 'write')},
  'fw-self-done': {path: '/lism/demo/device', ready: `!!${byText('button', '最新にする')}`, run: s => fwSelf(s, 'done')},
  // A write-mode version (?fw=mode): the bootloader, the device list, the cable change.
  'fw-pick': {path: '/lism/demo/device?fw=mode', ready: `!!${byText('button', '最新にする')}`, run: s => fwUpdate(s, 'pick')},
  'fw-write': {path: '/lism/demo/device?fw=mode', ready: `!!${byText('button', '最新にする')}`, run: s => fwUpdate(s, 'write')},
  'fw-plug': {path: '/lism/demo/device?fw=mode', ready: `!!${byText('button', '最新にする')}`, run: s => fwUpdate(s, 'plug')},
  'fw-done': {path: '/lism/demo/device?fw=mode', ready: `!!${byText('button', '最新にする')}`, run: s => fwUpdate(s, 'done')},
};

/** The demo's self-update up to a step: write (the left half through the right, partway), done. */
async function fwSelf(s, until) {
  await s.click(byText('button', '最新にする'));
  if (until === 'write') {
    await s.until(`/無線で送っています/.test(document.querySelector('[role=dialog]')?.innerText ?? '') && /\\b[4-6]\\d%/.test(document.querySelector('[role=dialog]')?.innerText ?? '')`, 30000);
    return;
  }
  await s.until(`!!${byText('button', '閉じる')}`, 30000);
}

/** Runs the demo's 「最新にする」 up to a step: pick (the browser's permission), write (the right half, partway), plug, done. */
async function fwUpdate(s, until) {
  await s.click(byText('button', '最新にする'));
  await s.until(`!!${byText('button', '許可して書き込む')}`, 20000);
  if (until === 'pick') return;
  await s.click(byText('button', '許可して書き込む'));
  if (until === 'write') {
    await s.until(`/\\b[4-6]\\d%/.test(document.querySelector('[role=dialog]')?.innerText ?? '')`, 20000);
    return;
  }
  await s.until(`!!${byText('button', '左手をつないだ')}`, 30000);
  if (until === 'plug') return;
  await s.click(byText('button', '左手をつないだ'));
  await s.until(`!!${byText('button', '閉じる')}`, 30000);
}

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SHOTS);
for (const theme of ['light', 'dark']) await shoot(theme);

async function shoot(theme) {
  const outDir = join('public/help', theme);
  mkdirSync(outDir, {recursive: true});
  const profile = mkdtempSync(join(tmpdir(), 'help-shots-'));
  const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
    '--headless=new', '--remote-debugging-port=9335', `--user-data-dir=${profile}`, '--window-size=1280,1006', '--hide-scrollbars', 'about:blank',
  ], {stdio: 'ignore'});
  let ws, id = 0; const waiting = new Map();
  for (let i = 0; i < 50 && !ws; i++) {
    await sleep(200);
    try { const list = await (await fetch('http://127.0.0.1:9335/json')).json(); const page = list.find(x => x.type === 'page'); if (page) ws = new WebSocket(page.webSocketDebuggerUrl); } catch { /* not up yet */ }
  }
  await new Promise(r => ws.addEventListener('open', r));
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
  const send = (method, params = {}) => new Promise(r => { const n = ++id; waiting.set(n, r); ws.send(JSON.stringify({id: n, method, params})); });
  const js = async expr => { const r = await send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true}); if (r.result?.exceptionDetails) throw Error(expr + '\n' + JSON.stringify(r.result.exceptionDetails)); return r.result?.result?.value; };
  const until = async (expr, ms = 60000) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (await js(expr)) return; } catch { /* not yet */ } await sleep(300); } throw Error('timeout: ' + expr); };
  // A real click (pointer events), as some controls do not answer element.click().
  const click = async expr => {
    await js(`(() => { (${expr}).scrollIntoView({block: 'center'}); return true; })()`); await sleep(200);
    const b = await js(`(() => { const r = (${expr}).getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', {type, x: b.x, y: b.y, button: 'left', clickCount: 1, pointerType: 'mouse'});
    await sleep(300);
  };
  // The pointer over an element (a tooltip shows).
  const hover = async expr => {
    const b = await js(`(() => { const r = (${expr}).getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; })()`);
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: b.x, y: b.y, pointerType: 'mouse'}); await sleep(900);
  };
  const s = {js, until, click, hover};

  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 1006, deviceScaleFactor: 1, mobile: false});
  await send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: theme}]});
  await send('Page.navigate', {url: `${BASE}/`});
  await until(`document.readyState === 'complete'`);
  await js(`localStorage.setItem('appearance', JSON.stringify({theme: 'os', layout: 'us', size: 'm', os: 'auto', motion: 'reduce'})); true`);

  for (const name of names) {
    const shot = SHOTS[name];
    if (!shot) { console.log('unknown', name); continue; }
    await send('Page.navigate', {url: `${BASE}${shot.path}`});
    await until(shot.ready, 90000);
    await sleep(800);
    if (shot.run) await shot.run(s);
    await sleep(700);
    const r = await send('Page.captureScreenshot', {format: 'jpeg', quality: 85});
    const file = `${outDir}/${name}.jpg`;
    writeFileSync(file, Buffer.from(r.result.data, 'base64'));
    execFileSync('sips', ['-Z', '972', file], {stdio: 'ignore'}); // macOS: 1280 → 972 px wide
    console.log('saved', theme, name);
  }
  ws.close(); chrome.kill();
  await sleep(500);
  rmSync(profile, {recursive: true, force: true});
}
