import {readPageMessage, textResult, type ToolInfo, type ToolResult} from './protocol.ts';

/** What the MCP side needs from the page: the tools it offers, and running one. */
export interface Backend {
  /** The tools; the last list the page sent, also while it is closed (empty when it never connected). */
  tools(): Promise<ToolInfo[]> | ToolInfo[];
  call(name: string, args: Record<string, unknown>): Promise<ToolResult>;
}

export const NOT_OPEN = 'Keeb Studio is not open, or 「AI とつなぐ」 (Connect to AI) is off. Ask the user to open 4mple Keeb Studio in the browser and turn on 「AI とつなぐ」 (Connect to AI) in 設定 (Settings), then try again.';
// The page may still be working on it: an answer that comes later has nowhere to go.
const TIMEOUT = 'Keeb Studio did not answer in time. The keyboard may be busy or disconnected. A change that was asked for may still have been made: read the state again before asking for it again.';

/**
 * The relay's side of one page connection: sends calls, matches the answers to them, and keeps the page's tool list.
 * send() goes to the page's current socket (null when none); the relay feeds every text frame to receive().
 */
export class PageLink implements Backend {
  private pending = new Map<string, {resolve: (r: ToolResult) => void; timer: ReturnType<typeof setTimeout>}>();
  private list: ToolInfo[];
  private count = 0;
  private send: () => ((text: string) => void) | null;
  private timeoutMs: number;
  private onTools?: (tools: ToolInfo[]) => void;

  constructor(send: () => ((text: string) => void) | null, opts: {tools?: ToolInfo[]; timeoutMs?: number; onTools?: (tools: ToolInfo[]) => void} = {}) {
    this.send = send;
    this.list = opts.tools ?? [];
    this.timeoutMs = opts.timeoutMs ?? 30_000;
    this.onTools = opts.onTools;
  }

  tools() { return this.list; }

  call(name: string, args: Record<string, unknown>): Promise<ToolResult> {
    const send = this.send();
    if (!send) return Promise.resolve(textResult(NOT_OPEN, true));
    if (!this.list.some(t => t.name === name)) return Promise.resolve(textResult(`No such tool: ${name}`, true));
    const id = `${Date.now().toString(36)}-${++this.count}`;
    return new Promise(resolve => {
      const timer = setTimeout(() => { this.pending.delete(id); resolve(textResult(TIMEOUT, true)); }, this.timeoutMs);
      this.pending.set(id, {resolve, timer});
      try { send(JSON.stringify({type: 'call', id, name, arguments: args})); } catch { clearTimeout(timer); this.pending.delete(id); resolve(textResult(NOT_OPEN, true)); }
    });
  }

  /** A text frame from the page. Returns the hello's tools when it was one. */
  receive(text: string): ToolInfo[] | null {
    const m = readPageMessage(text);
    if (!m) return null;
    if (m.type === 'hello') { this.list = m.tools; this.onTools?.(m.tools); return m.tools; }
    const p = this.pending.get(m.id);
    if (p) { clearTimeout(p.timer); this.pending.delete(m.id); p.resolve(m.result); }
    return null;
  }

  /** The page went away: what is waiting gets an error. */
  closed() {
    for (const [id, p] of this.pending) { clearTimeout(p.timer); p.resolve(textResult(NOT_OPEN, true)); this.pending.delete(id); }
  }
}
