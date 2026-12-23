import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import WebSocket from 'ws';
import {pageOriginAllowed, startRelay} from '../local/server.ts';
import {readRelayMessage} from '../core/protocol.ts';
import {readFileSync} from 'node:fs';

const tools = [{name: 'get_keyboard', description: 'd', inputSchema: {type: 'object'}}];
const rpc = async (port: number, body: unknown) => (await fetch(`http://127.0.0.1:${port}/mcp`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)})).json();

/** A page that answers every call with the tool's name. */
function page(port: number, origin = 'http://localhost:5173'): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/page`, {headers: {origin}});
    ws.on('open', () => { ws.send(JSON.stringify({type: 'hello', protocol: 1, app: 'test', tools})); resolve(ws); });
    ws.on('message', d => { const m = readRelayMessage(d.toString()); if (m) ws.send(JSON.stringify({type: 'result', id: m.id, result: {content: [{type: 'text', text: `page ran ${m.name}`}]}})); });
    ws.on('error', reject);
  });
}

test('local relay: the AI calls a tool, the page runs it', async () => {
  const relay = await startRelay({port: 0, log: () => {}});
  try {
    assert.equal((await rpc(relay.port, {jsonrpc: '2.0', id: 1, method: 'tools/call', params: {name: 'get_keyboard'}})).result.isError, true); // no page yet
    const ws = await page(relay.port);
    await new Promise(r => setTimeout(r, 50));
    assert.deepEqual((await rpc(relay.port, {jsonrpc: '2.0', id: 2, method: 'tools/list'})).result.tools, tools);
    assert.equal((await rpc(relay.port, {jsonrpc: '2.0', id: 3, method: 'tools/call', params: {name: 'get_keyboard', arguments: {}}})).result.content[0].text, 'page ran get_keyboard');
    ws.close();
  } finally { await relay.close(); }
});

test('local relay: a page from another site is refused', async () => {
  const relay = await startRelay({port: 0, log: () => {}});
  try {
    await assert.rejects(page(relay.port, 'https://evil.example'));
  } finally { await relay.close(); }
});

test('local relay: a second page takes over', async () => {
  const relay = await startRelay({port: 0, log: () => {}});
  try {
    const first = await page(relay.port);
    const closed = new Promise<number>(r => first.on('close', code => r(code)));
    await page(relay.port);
    assert.equal(await closed, 4000);
  } finally { await relay.close(); }
});

test('page origins: Keeb Studio, its previews and a dev server only', () => {
  assert.equal(pageOriginAllowed('https://4mple-keeb-studio.pages.dev'), true);
  assert.equal(pageOriginAllowed('https://abc123.4mple-keeb-studio.pages.dev'), true);
  assert.equal(pageOriginAllowed('http://localhost:5173'), true);
  assert.equal(pageOriginAllowed('https://4mple-keeb-studio.pages.dev.evil.example'), false);
  assert.equal(pageOriginAllowed('https://evil.example'), false);
  assert.equal(pageOriginAllowed('https://my-fork.example', ['https://my-fork.example']), true);
});

test('stdio: passes the AI\'s messages to the relay (here, one it started itself)', async () => {
  const server = fileURLToPath(new URL('../local/server.ts', import.meta.url));
  const child = spawn(process.execPath, [server, '--stdio', '--port', '47399'], {stdio: ['pipe', 'pipe', 'ignore']});
  try {
    const line = await new Promise<string>((resolve, reject) => {
      child.stdout.on('data', d => resolve(String(d).trim()));
      child.on('error', reject);
      setTimeout(() => child.stdin.write(`${JSON.stringify({jsonrpc: '2.0', id: 7, method: 'initialize', params: {protocolVersion: '2025-06-18'}})}\n`), 500);
    });
    const r = JSON.parse(line);
    assert.equal(r.id, 7);
    assert.equal(r.result.serverInfo.name, 'keeb-studio');
  } finally { child.kill(); }
});

test('stdio: when the relay it passed to is gone, it opens one itself', async () => {
  const other = await startRelay({port: 47397, log: () => {}});
  const server = fileURLToPath(new URL('../local/server.ts', import.meta.url));
  const child = spawn(process.execPath, [server, '--stdio', '--port', '47397'], {stdio: ['pipe', 'pipe', 'ignore']});
  try {
    const lines: string[] = [];
    child.stdout.on('data', d => lines.push(...String(d).trim().split('\n')));
    await new Promise(r => setTimeout(r, 500));
    await other.close();
    child.stdin.write(`${JSON.stringify({jsonrpc: '2.0', id: 8, method: 'ping'})}\n`);
    await new Promise(r => setTimeout(r, 800));
    assert.deepEqual(JSON.parse(lines[0]), {jsonrpc: '2.0', id: 8, result: {}});
  } finally { child.kill(); }
});

test('the version the relay reports is the package\'s', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.match(readFileSync(new URL('../local/server.ts', import.meta.url), 'utf8'), new RegExp(`const VERSION = '${pkg.version}'`));
});
