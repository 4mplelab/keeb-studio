/*
 * What Keeb Studio's page and a relay say to each other over one WebSocket (JSON text frames).
 * The same for every relay: the Cloudflare one (mcp/cloudflare), the one on this computer (mcp/local) and,
 * later, the desktop app. The relay knows nothing of the tools: the page sends their list and runs them.
 *
 *   page  -> relay  {type: 'hello', protocol, app, version?, tools}   on connecting, and again when the tools change
 *   relay -> page   {type: 'call', id, name, arguments}                 run a tool
 *   page  -> relay  {type: 'result', id, result}                         its answer
 *   page  -> relay  'ping'  /  relay -> page  'pong'                     keep-alive (plain text, not JSON)
 */
export const PROTOCOL = 1;
export const PING = 'ping', PONG = 'pong';

/** A tool as MCP lists it (tools/list). */
export interface ToolInfo {
  name: string;
  title?: string;
  description: string;
  inputSchema: {type: 'object'; properties?: Record<string, unknown>; required?: string[]; additionalProperties?: boolean};
  annotations?: {title?: string; readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean};
}

/** A tool's answer as MCP returns it (tools/call). */
export interface ToolResult {
  content: {type: 'text'; text: string}[];
  isError?: boolean;
}

export type PageMessage =
  | {type: 'hello'; protocol: number; app: string; version?: string; tools: ToolInfo[]}
  | {type: 'result'; id: string; result: ToolResult};

export type RelayMessage = {type: 'call'; id: string; name: string; arguments: Record<string, unknown>};

export const textResult = (text: string, isError = false): ToolResult => ({content: [{type: 'text', text}], ...(isError ? {isError} : {})});

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A message from the page, or null when it is not one (checked, as it comes from outside). */
export function readPageMessage(text: string): PageMessage | null {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!isObj(v)) return null;
  if (v.type === 'hello' && typeof v.protocol === 'number' && typeof v.app === 'string' && Array.isArray(v.tools) && v.tools.every(isTool)) return v as PageMessage;
  if (v.type === 'result' && typeof v.id === 'string' && isResult(v.result)) return v as PageMessage;
  return null;
}

/** A message from the relay, or null. */
export function readRelayMessage(text: string): RelayMessage | null {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!isObj(v) || v.type !== 'call' || typeof v.id !== 'string' || typeof v.name !== 'string') return null;
  return {type: 'call', id: v.id, name: v.name, arguments: isObj(v.arguments) ? v.arguments : {}};
}

function isTool(v: unknown): v is ToolInfo {
  return isObj(v) && typeof v.name === 'string' && typeof v.description === 'string' && isObj(v.inputSchema) && v.inputSchema.type === 'object';
}
function isResult(v: unknown): v is ToolResult {
  return isObj(v) && Array.isArray(v.content) && v.content.every(c => isObj(c) && c.type === 'text' && typeof c.text === 'string');
}
