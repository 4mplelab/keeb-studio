import {DurableObject} from 'cloudflare:workers';
import {handleMcp, INSTRUCTIONS, type ServerInfo} from '../core/mcp-http.ts';
import {PageLink} from '../core/page-link.ts';
import {PING, PONG, type ToolInfo} from '../core/protocol.ts';

/*
 * The relay on Cloudflare. Each pairing key (made in Keeb Studio's settings, 32 random bytes) has a room: a Durable
 * Object named by the key's SHA-256, so the key itself is not kept. The AI posts to /k/KEY/mcp, the page holds
 * a WebSocket on /k/KEY/page. The room sleeps between calls (WebSocket Hibernation) and keeps only the tool list.
 */
interface Env {ROOM: DurableObjectNamespace<Room>; PAGE_ORIGINS?: string}

const INFO: ServerInfo = {name: 'keeb-studio', title: '4mple Keeb Studio', version: '0.1.0', instructions: INSTRUCTIONS};
const KEY = /^\/k\/([A-Za-z0-9_-]{43})\/(mcp|page)$/;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/') return new Response('4mple Keeb Studio MCP relay\n', {headers: {'content-type': 'text/plain'}});
    const m = KEY.exec(url.pathname);
    if (!m) return new Response('Not found\n', {status: 404});
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(m[1])));
    const name = [...digest].map(b => b.toString(16).padStart(2, '0')).join('');
    return env.ROOM.get(env.ROOM.idFromName(name)).fetch(req);
  },
} satisfies ExportedHandler<Env>;

export function pageOriginAllowed(origin: string, list: string): boolean {
  return list.split(',').map(s => s.trim()).filter(Boolean).some(p => p === origin || (p.startsWith('https://*.') && origin.startsWith('https://') && origin.endsWith(p.slice('https://*'.length))));
}

export class Room extends DurableObject<Env> {
  private link: PageLink;
  private loaded: Promise<void>;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answered by the runtime without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    this.link = new PageLink(() => { const ws = this.open(); return ws ? (t: string) => ws.send(t) : null; }, {
      onTools: tools => { void ctx.storage.put('tools', tools); },
    });
    this.loaded = ctx.storage.get<ToolInfo[]>('tools').then(t => { if (t && !this.link.tools().length) this.link.receive(JSON.stringify({type: 'hello', protocol: 1, app: 'stored', tools: t})); });
  }

  /** The page's socket: the newest one still open. */
  private open(): WebSocket | undefined { return this.ctx.getWebSockets().filter(w => w.readyState === WebSocket.OPEN).at(-1); }

  async fetch(req: Request): Promise<Response> {
    await this.loaded;
    if (new URL(req.url).pathname.endsWith('/page')) return this.page(req);
    return handleMcp(req, this.link, INFO);
  }

  private page(req: Request): Response {
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket\n', {status: 426});
    if (!pageOriginAllowed(req.headers.get('origin') ?? '', this.env.PAGE_ORIGINS ?? '')) return new Response('Origin not allowed\n', {status: 403});
    // One page per key: the newest takes over.
    for (const old of this.ctx.getWebSockets()) old.close(4000, 'replaced');
    this.link.closed();
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, {status: 101, webSocket: client});
  }

  async webSocketMessage(_ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== 'string') return;
    await this.loaded;
    this.link.receive(message);
  }

  async webSocketClose(ws: WebSocket, code: number) {
    if (code !== 4000 && !this.ctx.getWebSockets().some(w => w !== ws && w.readyState === WebSocket.OPEN)) this.link.closed();
  }
}
