#!/usr/bin/env node
import {createServer, type IncomingMessage, type ServerResponse} from 'node:http';
import {createInterface} from 'node:readline';
import {realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {WebSocketServer, type WebSocket} from 'ws';
import {handleMcp, INSTRUCTIONS, type ServerInfo} from '../core/mcp-http.ts';
import {PageLink} from '../core/page-link.ts';
import {PING, PONG} from '../core/protocol.ts';

/*
 * The relay on this computer: an MCP endpoint for the AI (http://127.0.0.1:PORT/mcp, or stdio with --stdio) and a
 * WebSocket for the Keeb Studio page (ws://127.0.0.1:PORT/page). Listens on 127.0.0.1 only.
 * With --stdio and the port already taken (another copy is running), it passes the AI's messages to that copy.
 */
const VERSION = '0.1.0';
export const DEFAULT_PORT = 47322;
const INFO: ServerInfo = {name: 'keeb-studio', title: '4mple Keeb Studio', version: VERSION, instructions: INSTRUCTIONS};

/** The pages that may connect: Keeb Studio, its previews, and a dev server on this computer. */
export function pageOriginAllowed(origin: string, extra: string[] = []): boolean {
  if (extra.includes(origin)) return true;
  if (origin === 'https://4mple-keeb-studio.pages.dev' || /^https:\/\/[a-z0-9-]+\.4mple-keeb-studio\.pages\.dev$/.test(origin)) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

export interface Relay {port: number; close(): Promise<void>}

export function startRelay(opts: {port?: number; allowOrigins?: string[]; log?: (s: string) => void} = {}): Promise<Relay> {
  const log = opts.log ?? (s => console.error(s));
  let page: WebSocket | null = null;
  const link = new PageLink(() => (page && page.readyState === page.OPEN ? (t: string) => page!.send(t) : null));
  const http = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname !== '/mcp') { res.writeHead(url.pathname === '/' ? 200 : 404, {'content-type': 'text/plain'}).end('4mple Keeb Studio MCP relay\n'); return; }
    void toRequest(req).then(r => handleMcp(r, link, INFO)).then(r => send(res, r)).catch(e => { res.writeHead(500).end(String(e)); });
  });
  const wss = new WebSocketServer({noServer: true, maxPayload: 4 * 1024 * 1024});
  http.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const origin = req.headers.origin ?? '';
    if (url.pathname !== '/page' || !pageOriginAllowed(origin, opts.allowOrigins)) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
    wss.handleUpgrade(req, socket, head, ws => {
      if (page) { page.close(4000, 'replaced'); link.closed(); }
      page = ws;
      log(`Keeb Studio connected (${origin})`);
      ws.on('message', (data, binary) => {
        if (binary) return;
        const text = data.toString();
        if (text === PING) { ws.send(PONG); return; }
        link.receive(text);
      });
      ws.on('close', () => { if (page === ws) { page = null; link.closed(); log('Keeb Studio disconnected'); } });
    });
  });
  return new Promise((resolve, reject) => {
    http.once('error', reject);
    http.listen(opts.port ?? DEFAULT_PORT, '127.0.0.1', () => {
      const address = http.address();
      const port = typeof address === 'object' && address ? address.port : (opts.port ?? DEFAULT_PORT);
      resolve({port, close: () => new Promise(done => { page?.close(); wss.close(); http.close(() => done()); http.closeAllConnections(); })});
    });
  });
}

async function toRequest(req: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  return new Request(`http://127.0.0.1${req.url ?? '/'}`, {method: req.method, headers, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks)});
}

async function send(res: ServerResponse, r: Response) {
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(r.body ? Buffer.from(await r.arrayBuffer()) : undefined);
}

/**
 * stdio: one JSON-RPC message per line in, one response per line out (to the relay at port). When the relay is
 * gone (the copy that opened it was closed), this copy opens it and tries again.
 */
async function stdio(port: number, allowOrigins: string[]) {
  const url = `http://127.0.0.1:${port}/mcp`;
  const post = (body: string) => fetch(url, {method: 'POST', headers: {'content-type': 'application/json', accept: 'application/json, text/event-stream'}, body});
  const lines = createInterface({input: process.stdin});
  for await (const line of lines) {
    if (!line.trim()) continue;
    try {
      let r: Response;
      try { r = await post(line); } catch {
        await startRelay({port, allowOrigins});
        console.error(`The relay on port ${port} was gone: opened it here.`);
        r = await post(line);
      }
      if (r.status !== 202) process.stdout.write(`${(await r.text()).trim()}\n`);
    } catch (e) {
      let id: unknown = null;
      try { id = JSON.parse(line).id ?? null; } catch { /* not JSON */ }
      process.stdout.write(`${JSON.stringify({jsonrpc: '2.0', id, error: {code: -32603, message: `Keeb Studio relay unreachable: ${e}`}})}\n`);
    }
  }
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  if (i >= 0) return process.argv[i + 1];
  return process.argv.find(a => a.startsWith(`${name}=`))?.slice(name.length + 1);
}

async function main() {
  const port = Number(arg('--port') ?? process.env.KEEB_STUDIO_MCP_PORT ?? DEFAULT_PORT);
  const allowOrigins = (arg('--allow-origin') ?? '').split(',').filter(Boolean);
  const useStdio = process.argv.includes('--stdio');
  try {
    await startRelay({port, allowOrigins});
    console.error(`4mple Keeb Studio MCP relay ${VERSION}: http://127.0.0.1:${port}/mcp (page: ws://127.0.0.1:${port}/page)`);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE' || !useStdio) { console.error(String(e)); process.exit(1); }
    console.error(`Port ${port} is in use: passing messages to the relay running there.`);
  }
  if (useStdio) { await stdio(port, allowOrigins); process.exit(0); }
}

const isMain = () => { try { return !!process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; } };
if (isMain()) void main();
