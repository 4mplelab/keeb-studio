import {useEffect, useImperativeHandle, useRef, useState, type Ref} from 'react';
import type {StudioSession} from '@4mplelab/keebline-zmk';
import {t, lang} from '../lib/i18n';
import {currentOs} from '../lib/os';

/**
 * The trackpad's settings: the IQS9151 module's own settings UI (built into public/trackpad from the
 * vendor/iqs9151-settings submodule), shown in an iframe and run on this app's Studio connection.
 * ZMK Studio allows one connection, so the page asks us for each request (?embed=parent) and we pass it to the
 * keyboard. Message format: vendor/iqs9151-settings/web/src/parentBridge.ts. In the demo, the page's own
 * read-only demo runs instead.
 *
 * Its unsaved changes are saved with this app's save bar: the page reports them (onChanges), and `handle`
 * saves or reverts them. Keep the panel mounted (hidden) while they are unsaved: the iframe holds them.
 */
export interface TrackpadChanges {count: number; busy: boolean; blocked: boolean}
export interface TrackpadHandle {
  /** Resolves to why it could not save, or undefined when it saved. */
  save: () => Promise<string | undefined>;
  revert: () => void;
}

export function TrackpadPanel({session, demo, side, central, names, onChanges, handle}: {
  session: () => StudioSession | null; demo: boolean;
  /** The half to show first (the one clicked on the keymap), and which half is the central. */
  side?: 'left' | 'right' | null; central: 'left' | 'right';
  /** What the halves are called (右手 / 左手), shown instead of central / peripheral. */
  names: {central: string; peripheral: string};
  onChanges: (c: TrackpadChanges) => void; handle: Ref<TrackpadHandle>;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const motion = document.documentElement.dataset.motion; // reduce / full when chosen here, else the OS's
  const theme = document.documentElement.dataset.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  // The half to show first goes in the address only when the page opens; later ones go as a message, so the
  // page (and its unsaved changes) stays.
  const [first] = useState(side);
  const src = `${import.meta.env.BASE_URL}trackpad/index.html?embed=parent&lang=${lang}&theme=${theme}&os=${currentOs()}&central=${central}&central-label=${encodeURIComponent(names.central)}&peripheral-label=${encodeURIComponent(names.peripheral)}${first ? `&side=${first}` : ''}${demo ? '&demo=1' : ''}${motion ? `&motion=${motion}` : ''}`;
  const post = (data: object) => frame.current?.contentWindow?.postMessage(data, location.origin);
  const shown = useRef(first);
  useEffect(() => {
    if (!side || side === shown.current) return;
    shown.current = side;
    post({kind: 'zmk-bridge:focus', side});
  }, [side]); // eslint-disable-line react-hooks/exhaustive-deps

  // Saving from this app's save bar: one request at a time, answered by zmk-bridge:saved.
  const waiting = useRef(new Map<number, (error: string | undefined) => void>());
  useImperativeHandle(handle, () => ({
    save: () => new Promise(done => {
      const id = Date.now() + Math.random();
      const timer = setTimeout(() => { waiting.current.delete(id); done(t('トラックパッドの設定を保存できませんでした（応答がありません）')); }, 30000);
      waiting.current.set(id, error => { clearTimeout(timer); done(error); });
      post({kind: 'zmk-bridge:save', id});
    }),
    revert: () => post({kind: 'zmk-bridge:revert'}),
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const changes = useRef(onChanges); changes.current = onChanges;
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== location.origin) return;
      const data = event.data as {kind?: string; id?: number; error?: string; count?: number; busy?: boolean; blocked?: boolean};
      if (data?.kind === 'zmk-bridge:changes') changes.current({count: data.count ?? 0, busy: !!data.busy, blocked: !!data.blocked});
      if (data?.kind === 'zmk-bridge:saved') { waiting.current.get(data.id!)?.(data.error); waiting.current.delete(data.id!); }
    };
    addEventListener('message', onMessage);
    return () => { removeEventListener('message', onMessage); changes.current({count: 0, busy: false, blocked: false}); };
  }, []);

  useEffect(() => {
    if (demo) return;
    let offs: (() => void)[] = [];
    const hello = async () => {
      const s = session();
      if (!s) { post({kind: 'zmk-bridge:closed'}); return; }
      offs.forEach(off => off()); offs = [];
      const list = (await s.rpc({custom: {listCustomSubsystems: {}}})).custom?.listCustomSubsystems?.subsystems ?? [];
      const subsystems = list.map((x: {index: number; identifier: string}) => ({index: x.index, identifier: x.identifier}));
      // Notifications of the module (touch signal, settings list) go to the page as they come.
      offs = subsystems.map((x: {index: number; identifier: string}) => s.subscribe(x.identifier, payload => post({kind: 'zmk-bridge:notification', subsystemIndex: x.index, payload})));
      post({kind: 'zmk-bridge:hello', deviceName: s.name ?? '', subsystems});
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== location.origin) return;
      const data = event.data as {kind?: string; id?: number; request?: unknown};
      if (data?.kind === 'zmk-bridge:ready') void hello().catch(() => post({kind: 'zmk-bridge:closed'}));
      if (data?.kind === 'zmk-bridge:request') {
        const s = session();
        if (!s) { post({kind: 'zmk-bridge:response', id: data.id, error: true}); return; }
        s.rpc(data.request).then(response => post({kind: 'zmk-bridge:response', id: data.id, response}), () => post({kind: 'zmk-bridge:response', id: data.id, error: true}));
      }
    };
    addEventListener('message', onMessage);
    return () => { removeEventListener('message', onMessage); offs.forEach(off => off()); };
  }, [session, demo]);

  // One window tall (minus header, title and save bar).
  return <iframe ref={frame} src={src} title={t('トラックパッド')} className="min-h-[480px] w-full flex-1 border-0 bg-transparent" />;
}
