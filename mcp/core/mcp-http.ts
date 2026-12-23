import type {Backend} from './page-link.ts';
import {textResult} from './protocol.ts';

/*
 * MCP over Streamable HTTP, without sessions: every POST is answered on its own with JSON (no SSE stream),
 * so the same code runs on Cloudflare Workers, Node and a desktop app. Only the tools capability.
 * https://modelcontextprotocol.io/specification (2025-03-26 and later)
 */
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];

export interface ServerInfo {name: string; title?: string; version: string; instructions?: string}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const reply = (id: unknown, result: unknown) => ({jsonrpc: '2.0', id, result});
const fail = (id: unknown, code: number, message: string) => ({jsonrpc: '2.0', id: id ?? null, error: {code, message}});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});

/**
 * Answer one HTTP request to the MCP endpoint. allowOrigin: browsers send an Origin; a request from a page that
 * is not allowed is refused (DNS rebinding, a page on another site reaching a server on this computer).
 */
export async function handleMcp(req: Request, backend: Backend, info: ServerInfo, allowOrigin: (origin: string) => boolean = () => false): Promise<Response> {
  const origin = req.headers.get('origin');
  if (origin && !allowOrigin(origin)) return json(fail(null, -32000, 'Origin not allowed'), 403);
  if (req.method !== 'POST') return new Response(null, {status: 405, headers: {allow: 'POST'}});
  let body: unknown;
  try { body = await req.json(); } catch { return json(fail(null, -32700, 'Parse error'), 400); }
  const list = Array.isArray(body) ? body : [body];
  if (!list.length) return json(fail(null, -32600, 'Invalid Request'), 400);
  const out = (await Promise.all(list.map(m => answer(m, backend, info)))).filter(x => x !== null);
  if (!out.length) return new Response(null, {status: 202});
  return json(Array.isArray(body) ? out : out[0]);
}

/** One JSON-RPC message: its response, or null for a notification or a response sent to us. */
async function answer(m: unknown, backend: Backend, info: ServerInfo): Promise<Json | null> {
  if (!isObj(m) || m.jsonrpc !== '2.0') return fail(isObj(m) ? m.id : null, -32600, 'Invalid Request');
  if (!('id' in m) || m.id === null) return null; // notification
  if (typeof m.method !== 'string') return null; // a response from the client
  const params = isObj(m.params) ? m.params : {};
  switch (m.method) {
    case 'initialize': {
      const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
      return reply(m.id, {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: {tools: {listChanged: false}},
        serverInfo: {name: info.name, ...(info.title ? {title: info.title} : {}), version: info.version},
        ...(info.instructions ? {instructions: info.instructions} : {}),
      });
    }
    case 'ping': return reply(m.id, {});
    case 'tools/list': return reply(m.id, {tools: await backend.tools()});
    case 'tools/call': {
      if (typeof params.name !== 'string') return fail(m.id, -32602, 'Invalid params: name');
      const args = isObj(params.arguments) ? params.arguments : {};
      try { return reply(m.id, await backend.call(params.name, args)); } catch (e) { return reply(m.id, textResult(String(e instanceof Error ? e.message : e), true)); }
    }
    default: return fail(m.id, -32601, `Method not found: ${m.method}`);
  }
}

/** The instructions an AI gets on connecting (initialize). */
export const INSTRUCTIONS = [
  'Tools for a keyboard connected to 4mple Keeb Studio, a web app open in the user\'s browser.',
  'The tools work only while that page is open with 「AI とつなぐ」 (Connect to AI, in its settings) turned on, and the keyboard is connected to it.',
  'Reading and changing the keymap and settings needs the keyboard unlocked (ZMK Studio unlock key); if a tool says so, ask the user to unlock it.',
  'Start with get_keyboard to see what is connected. Before changing keys, read list_behaviors (how to write a binding) and get_key_positions (which key is where).',
  'Changes are tried on the keyboard at once but not saved: only the user saves them, with 「キーボードに保存」 in Keeb Studio. Tell the user what you changed and that it needs saving.',
  'Some things are left to the user (saving, firmware updates, Bluetooth pairing, removing macros…): get_keyboard lists them with the reason and where the user does it; say that when asked for one.',
].join(' ');
