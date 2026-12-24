import {useSyncExternalStore} from 'react';
import {PING, PROTOCOL, readRelayMessage} from '../../mcp/core/protocol.ts';
import {runTool, toolList, type ToolContext} from './ai-tools.ts';
import {app} from './app-config.ts';
import {appVersion} from './changelog.ts';

/*
 * AI とつなぐ: this page holds a WebSocket to a relay, which gives an AI (MCP) the tools in lib/ai-tools.
 * リモート: the relay on Cloudflare (app.config.json mcpRelay), found by a pairing key made here.
 * このパソコン: the relay on this computer (mcp/local, npx keeb-studio-mcp), ws://127.0.0.1:PORT.
 * Off until turned on in 設定. Kept in this browser.
 */
export type AiTarget = 'remote' | 'local';
export interface AiSettings {on: boolean; target: AiTarget; key: string; port: number}
export type AiStatus =
  | {state: 'off'}
  | {state: 'connecting'}
  | {state: 'connected'}
  /** The relay could not be reached; trying again. */
  | {state: 'retrying'}
  /** Another tab or browser took over the same key / relay. */
  | {state: 'replaced'};

const STORE = 'aiLink', PING_MS = 90_000;
/** The port of the relay on this computer, unless told otherwise (mcp/local/server.ts). */
export const LOCAL_PORT = 47322;
const BACKOFF = [1, 2, 5, 10, 30, 60];
export const remoteAvailable = !!app.mcpRelay;

export function newKey(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function load(): AiSettings {
  let s: Partial<AiSettings> = {};
  try { s = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { /* defaults */ }
  return {on: s.on === true, target: s.target === 'local' || !remoteAvailable ? 'local' : 'remote', key: typeof s.key === 'string' && /^[A-Za-z0-9_-]{43}$/.test(s.key) ? s.key : newKey(), port: Number.isInteger(s.port) && s.port! > 0 && s.port! < 65536 ? s.port! : LOCAL_PORT};
}

let settings: AiSettings | null = null;
let status: AiStatus = {state: 'off'};
export const noAiContext: ToolContext = {snapshot: null, state: null, transport: null, sources: null, layout: 'us'};
let context: ToolContext = noAiContext;
const listeners = new Set<() => void>();
const changed = () => { for (const l of listeners) l(); };

export const aiSettings = (): AiSettings => {
  if (settings) return settings;
  settings = load();
  // A new key is kept at once: the URL may be copied before anything is changed, and must stay the same after a reload.
  try { if (JSON.parse(localStorage.getItem(STORE) || '{}').key !== settings.key) localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* per-viewer convenience */ }
  return settings;
};

/** The address the AI is given (MCP over Streamable HTTP). */
export function mcpUrl(s: AiSettings = aiSettings()): string {
  return s.target === 'local' ? `http://127.0.0.1:${s.port}/mcp` : `${app.mcpRelay!.replace(/\/$/, '')}/k/${s.key}/mcp`;
}
function pageUrl(s: AiSettings): string {
  return s.target === 'local' ? `ws://127.0.0.1:${s.port}/page` : `${app.mcpRelay!.replace(/\/$/, '').replace(/^http/, 'ws')}/k/${s.key}/page`;
}

export function updateAiSettings(next: Partial<AiSettings>) {
  settings = {...aiSettings(), ...next};
  try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* per-viewer convenience */ }
  restart();
  changed();
}

/** What the tools read; App sets it on every render. */
export function setAiContext(c: ToolContext) { context = c; }

let socket: WebSocket | null = null, timer: ReturnType<typeof setTimeout> | undefined, ping: ReturnType<typeof setInterval> | undefined, tries = 0;

function setStatus(s: AiStatus) { status = s; changed(); }

function stop() {
  clearTimeout(timer); clearInterval(ping);
  const ws = socket; socket = null;
  if (ws) { ws.onclose = null; ws.onerror = null; ws.onmessage = null; ws.close(); }
}

function restart() {
  stop(); tries = 0;
  const s = aiSettings();
  if (!s.on || (s.target === 'remote' && !remoteAvailable)) { setStatus({state: 'off'}); return; }
  open(s);
}

function open(s: AiSettings) {
  setStatus(status.state === 'retrying' ? status : {state: 'connecting'});
  let ws: WebSocket;
  try { ws = new WebSocket(pageUrl(s)); } catch { retry(s); return; }
  socket = ws;
  ws.onopen = () => {
    tries = 0;
    ws.send(JSON.stringify({type: 'hello', protocol: PROTOCOL, app: 'keeb-studio', version: appVersion, tools: toolList()}));
    ping = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send(PING); }, PING_MS);
    setStatus({state: 'connected'});
  };
  ws.onmessage = e => {
    if (typeof e.data !== 'string') return;
    const m = readRelayMessage(e.data);
    if (!m) return;
    // The context as it is when the call's turn comes (calls run one at a time: lib/ai-tools). A call still waiting
    // when this connection has gone (「AI とつなぐ」 turned off, another URL, taken over by another tab) is not run.
    const now = () => { if (socket !== ws) throw Error('Keeb Studio\'s connection to the relay was closed before this call\'s turn.'); return context; };
    void runTool(m.name, m.arguments, now).then(result => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({type: 'result', id: m.id, result})); });
  };
  ws.onclose = e => {
    clearInterval(ping);
    if (socket !== ws) return;
    socket = null;
    if (e.code === 4000) { setStatus({state: 'replaced'}); return; }
    retry(s);
  };
}

function retry(s: AiSettings) {
  setStatus({state: 'retrying'});
  timer = setTimeout(() => open(s), BACKOFF[Math.min(tries++, BACKOFF.length - 1)] * 1000);
}

// While developing (Vite's hot reload): this module holds the connection to the relay and the tools' context, and a
// replaced copy left the page with two of them (the old one kept answering the AI with old tools and an old
// screen). So a change to it, or to the tools it imports, loads the page again.
import.meta.hot?.dispose(stop);
import.meta.hot?.accept(() => location.reload());

/** Start with the saved settings (once, from App). */
export function startAiLink() { if (!socket && status.state === 'off') restart(); }
/** Connect again now (after 「別のタブ」 took over, or to stop waiting). */
export function reconnectAiLink() { restart(); }

export function useAiLink(): {settings: AiSettings; status: AiStatus} {
  const s = useSyncExternalStore(subscribe, () => settings ?? aiSettings());
  const st = useSyncExternalStore(subscribe, () => status);
  return {settings: s, status: st};
}
function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
