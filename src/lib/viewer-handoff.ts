import {t} from './i18n.ts';

/**
 * Hand-off with Chirakey (no browser extension): before this app opens the keyboard it asks a running Viewer
 * to let go of it, over a WebSocket on this computer (keymap-viewer src-tauri/src/studio_ws.rs), and keeps the
 * socket open while connected; closing it (disconnecting, closing the tab) gives the keyboard back to the Viewer.
 * Off unless turned on in 設定: the first use makes Chrome ask whether this site may reach the local network.
 */
const URL = 'ws://127.0.0.1:47321/', KEY = 'viewerHandoff';
const OPEN_MS = 800, ANSWER_MS = 20000; // the Viewer waits up to 18 s for its connection to close

export function handoffEnabled(): boolean { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } }
export function setHandoffEnabled(on: boolean) { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* per-viewer convenience */ } }

export interface Handoff {release(): void}

/**
 * Ask the Viewer for the keyboard. null when the hand-off is off, the Viewer is not running or the browser did not
 * allow the local connection (then the keyboard is opened as before). Throws when the Viewer refuses.
 */
export async function acquireFromViewer(): Promise<Handoff | null> {
  if (!handoffEnabled() || typeof WebSocket === 'undefined') return null;
  const socket = await new Promise<WebSocket | null>(resolve => {
    let ws: WebSocket;
    try { ws = new WebSocket(URL); } catch { resolve(null); return; }
    const timer = setTimeout(() => { ws.close(); resolve(null); }, OPEN_MS);
    ws.onopen = () => { clearTimeout(timer); resolve(ws); };
    ws.onerror = () => { clearTimeout(timer); resolve(null); };
  });
  if (!socket) return null;
  const lease = crypto.randomUUID();
  const send = (action: 'acquire' | 'release') => { const id = crypto.randomUUID(); socket.send(JSON.stringify({version: 1, id, action, lease})); return id; };
  const id = send('acquire');
  const answer = await new Promise<{ok: boolean; error?: string} | null>(resolve => {
    const timer = setTimeout(() => resolve(null), ANSWER_MS);
    socket.onmessage = e => { try { const r = JSON.parse(String(e.data)); if (r.id === id) { clearTimeout(timer); resolve(r); } } catch { /* not ours */ } };
    socket.onclose = () => { clearTimeout(timer); resolve(null); };
  });
  if (!answer?.ok) {
    socket.close();
    throw Error(answer?.error ? t`Chirakey が接続を譲れませんでした：${answer.error}` : t('Chirakey から返事がありませんでした。Chirakey を切断してから、もう一度つないでください。'));
  }
  let released = false;
  return {release() { if (released) return; released = true; try { send('release'); } catch { /* closing anyway */ } socket.close(); }};
}
