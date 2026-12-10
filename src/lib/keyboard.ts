import {createZmkSource} from '@4mplelab/keebline-zmk';
import {openBrowserSession, selectTarget, type Target} from '@4mplelab/keebline-zmk/browser';
import type {SourceEvent} from '@4mplelab/keebline';
import type {SettingsKind} from '@4mplelab/keebline-zmk';
import type {KeyboardDefinition} from './definitions';
import {t} from './i18n.ts';
import {acquireFromViewer} from './viewer-handoff';

export type Transport = 'usb' | 'ble';

export const support = {
  usb: typeof navigator !== 'undefined' && 'serial' in navigator,
  ble: typeof navigator !== 'undefined' && 'bluetooth' in navigator,
};

/** One ZMK keyboard over Web Serial or Web Bluetooth. Key press display is off: this app does not show it. */
/**
 * Keymap data from the last connection (fast-keymap reuses it while its fingerprints match).
 * Browser storage only: losing it just means a full read on the next connection.
 */
const browserCache = {
  get(key: string) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : undefined; } catch { return undefined; } },
  set(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full or blocked */ } },
};

export type Diagnostic = {phase: string; message: string; request?: string; elapsedMs?: number; [key: string]: unknown};

export function createKeyboard(listener: (event: SourceEvent) => void, diagnostics?: (event: Diagnostic) => void) {
  // Chirakey lets go of the keyboard first (when the hand-off is on) and gets it back when this session closes.
  const open = async (target: unknown) => {
    const handoff = await acquireFromViewer();
    try {
      const session = await openBrowserSession(target as Target, {diagnostics: diagnostics as never});
      if (handoff) {
        const close = session.close.bind(session);
        session.close = async () => { try { await close(); } finally { handoff.release(); } };
        session.onClose(() => handoff.release());
      }
      return session;
    } catch (e) { handoff?.release(); throw e; }
  };
  const real = createZmkSource({open, diagnostics, cache: browserCache, progressive: true, input: false});
  let source = real;
  const off = real.subscribe(listener);
  let offMock = () => {};
  const swap = (next: typeof real) => { if (source !== real && source !== next) void source.disconnect(); source = next; };
  return {
    /** Must run from a user gesture: the browser shows its device picker. 'mock' is the demo keyboard of a definition. */
    async connect(kind: Transport | 'mock', demo?: KeyboardDefinition) {
      if (kind === 'mock') {
        if (!demo) throw Error('demo: no keyboard definition');
        const {mockSession} = await import('./mock-session');
        const mock = createZmkSource({open: async () => mockSession(demo), input: false});
        offMock(); offMock = mock.subscribe(listener); swap(mock); return mock.connect('mock');
      }
      const target = await selectTarget(kind as Transport);
      diagnostics?.({phase: 'app', message: t('機器を選択')});
      swap(real);
      await source.connect(target);
    },
    /** Keymap changes. Only while connected; writing needs Studio unlocked. */
    editor: () => source.editor(),
    /** ZeroShift (module switching), or null when the firmware has none. */
    zeroshift: () => source.zeroshift(),
    /** A runtime settings module (combo, pointer, encoder…), or null when the firmware has none. */
    settings: (kind: SettingsKind) => source.settings(kind),
    /** The Studio session as it is (a module's embedded settings UI talks to the keyboard through it); null in the demo. */
    studio: () => (source === real ? source.studio() : null),
    reload: () => source.reload(),
    disconnect: () => source.disconnect(),
    dispose() { off(); offMock(); void real.disconnect(); return source.disconnect(); },
  };
}
