import {createContext, useCallback, useContext, useRef, useState, type ReactNode} from 'react';
import {t} from '../lib/i18n';
import {Dialog, DialogContent, DialogTitle} from './ui/dialog';

/*
 * The app's own confirm / prompt dialogs (instead of the browser's window.confirm / window.prompt, which look
 * foreign and block the page). Both return a promise:
 *   const ok = await ask.confirm({title, body, ok: '削除', danger: true});
 *   const name = await ask.prompt({title, value: 'プリセット 1'});   // null when cancelled
 *   const what = await ask.choose({title, options: [{value: 'save', label: '保存する', tone: 'primary'}, …]});  // null when cancelled
 */
/** warning: what follows cannot be undone from the app (a warning sign before the title, the text in full colour). */
type Confirm = {title: string; body?: ReactNode; ok?: string; danger?: boolean; warning?: boolean};
type Prompt = {title: string; body?: ReactNode; value?: string; ok?: string; maxLength?: number};
/** More than yes / no: one button per option, the last one first in reading order on the right. */
type Choose = {title: string; body?: ReactNode; options: {value: string; label: string; tone?: 'primary' | 'danger'}[]};
type Open = ({kind: 'confirm'} & Confirm) | ({kind: 'prompt'} & Prompt) | ({kind: 'choose'} & Choose);
type Ask = {confirm: (o: Confirm) => Promise<boolean>; prompt: (o: Prompt) => Promise<string | null>; choose: (o: Choose) => Promise<string | null>};

const Context = createContext<Ask>({confirm: async () => false, prompt: async () => null, choose: async () => null});
export const useAsk = () => useContext(Context);

export function DialogProvider({children}: {children: ReactNode}) {
  const [open, setOpen] = useState<(Open & {done: (v: unknown) => void}) | null>(null);
  const show = useCallback(<T,>(o: Open) => new Promise<T>(done => setOpen({...o, done: v => done(v as T)})), []);
  const ask = useRef<Ask>({confirm: o => show<boolean>({kind: 'confirm', ...o}), prompt: o => show<string | null>({kind: 'prompt', ...o}), choose: o => show<string | null>({kind: 'choose', ...o})});
  return (
    <Context.Provider value={ask.current}>
      {children}
      {open && <Box o={open} close={v => { open.done(v); setOpen(null); }} />}
    </Context.Provider>
  );
}

function Box({o, close}: {o: Open; close: (v: unknown) => void}) {
  const [value, setValue] = useState(o.kind === 'prompt' ? o.value ?? '' : '');
  const input = useRef<HTMLInputElement>(null), okButton = useRef<HTMLButtonElement>(null);
  const cancel = () => close(o.kind === 'confirm' ? false : null);
  const accept = () => { if (o.kind === 'prompt') { if (value.trim()) close(value.trim()); } else if (o.kind === 'confirm') close(true); };
  return (
    // Esc and a click outside cancel; the focus starts on the text box (prompt) or the OK button (confirm).
    <Dialog open onOpenChange={open => { if (!open) cancel(); }}>
      <DialogContent aria-describedby={undefined} className={o.kind === 'confirm' && o.warning ? 'glow-frame max-w-lg' : undefined}
        onOpenAutoFocus={e => { e.preventDefault(); (o.kind === 'prompt' ? input.current : okButton.current)?.focus(); input.current?.select(); }}>
        <form onSubmit={e => { e.preventDefault(); accept(); }} className="flex flex-col gap-4">
          {o.kind === 'confirm' && o.warning ? (
            <DialogTitle className="flex items-center gap-2 text-accent-text">
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" className="flex-none"><path d="M10 2.5l8 14H2z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /><path d="M10 8v4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /><circle cx="10" cy="14.4" r="1" fill="currentColor" /></svg>
              {o.title}
            </DialogTitle>
          ) : <DialogTitle>{o.title}</DialogTitle>}
          {o.body && <div className={`text-[13px] leading-relaxed whitespace-pre-line ${o.kind === 'confirm' && o.warning ? 'text-text' : 'text-muted'}`}>{o.body}</div>}
          {o.kind === 'prompt' && (
            <input ref={input} value={value} maxLength={o.maxLength} onChange={e => setValue(e.target.value)} aria-label={o.title}
              className="rounded-md border border-line bg-ground px-3 py-2 text-sm" />
          )}
          {o.kind === 'choose' ? (
            <div className="flex flex-wrap justify-end gap-2.5">
              {o.options.map((x, i) => (
                <button key={x.value} type="button" ref={i === o.options.length - 1 ? okButton : undefined} onClick={() => close(x.value)}
                  className={`rounded-md px-4 py-2 text-[13px] ${x.tone === 'primary' ? 'bg-text font-bold text-ground' : x.tone === 'danger' ? 'border border-line text-accent-text hover:border-text' : 'border border-line hover:border-text'}`}>{x.label}</button>
              ))}
            </div>
          ) : (
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={cancel} className="rounded-md border border-line px-4 py-2 text-[13px] hover:border-text">{t('やめる')}</button>
            <button ref={okButton} type="submit" disabled={o.kind === 'prompt' && !value.trim()}
              className={`rounded-md px-4 py-2 text-[13px] font-bold disabled:opacity-40 ${o.kind === 'confirm' && o.danger ? 'bg-accent text-white' : 'bg-text text-ground'}`}>
              {o.ok ?? 'OK'}
            </button>
          </div>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
