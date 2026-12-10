import {useEffect, useRef, useState, type ReactNode} from 'react';
import {t} from '../lib/i18n';
import {Dialog, DialogContent, DialogTitle} from './ui/dialog';

/*
 * The key editor away from the page: a floating window that can be dragged anywhere and resized from its
 * corner (both remembered in this browser), or a dialog in the middle of the screen (the whole screen on a
 * phone). The page stays usable behind the floating window; the dialog dims it, and Esc or a click outside
 * closes it.
 */
const POSITION = 'panel-position', SIZE = 'panel-size';
const MIN = {w: 360, h: 240}, DEFAULT_W = 480;
type Pos = {x: number; y: number};
type Size = {w: number; h: number | null}; // h null: as tall as the content (up to the window)

const read = <T,>(key: string, ok: (v: T) => boolean): T | null => {
  try { const v = JSON.parse(localStorage.getItem(key) ?? 'null'); return v && ok(v) ? v : null; } catch { return null; }
};
const keep = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* per-viewer convenience */ } };
const fitSize = (s: Size): Size => ({w: Math.min(Math.max(MIN.w, s.w), innerWidth - 16), h: s.h === null ? null : Math.min(Math.max(MIN.h, s.h), innerHeight - 16)});
const clamp = (p: Pos, w: number, h: number): Pos => ({
  x: Math.min(Math.max(8, p.x), Math.max(8, innerWidth - w - 8)),
  y: Math.min(Math.max(8, p.y), Math.max(8, innerHeight - Math.min(h, 120))),
});

/** children: the content, or a function of the window's width (to lay it out narrow or wide). */
export function FloatingPanel({mode, onClose, children}: {mode: 'float' | 'dialog'; onClose: () => void; children: ReactNode | ((width: number) => ReactNode)}) {
  const [size, setSize] = useState<Size>(() => fitSize(read<Size>(SIZE, v => typeof v.w === 'number') ?? {w: DEFAULT_W, h: null}));
  const [pos, setPos] = useState<Pos>(() => read<Pos>(POSITION, v => typeof v.x === 'number') ?? {x: innerWidth - size.w - 32, y: 96});
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{dx: number; dy: number} | null>(null);
  const resize = useRef<{x: number; y: number; w: number; h: number} | null>(null);
  useEffect(() => {
    // Keep it on screen when the window gets smaller.
    const fit = () => { setSize(fitSize); setPos(p => clamp(p, box.current?.offsetWidth ?? DEFAULT_W, box.current?.offsetHeight ?? 400)); };
    fit(); addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, []);

  if (mode === 'dialog') return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent aria-label={t('キーの役割')} aria-describedby={undefined} onOpenAutoFocus={e => e.preventDefault()}
        className="max-h-[90dvh] max-w-[760px] overflow-y-auto px-6 py-5 max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:translate-0 max-sm:rounded-none max-sm:border-0 max-sm:px-4 max-sm:py-4">
        <DialogTitle className="sr-only">{t('キーの役割')}</DialogTitle>
        {typeof children === 'function' ? children(Math.min(innerWidth, 760)) : children}
      </DialogContent>
    </Dialog>
  );
  const move = (e: React.PointerEvent) => {
    if (!drag.current) return;
    setPos(clamp({x: e.clientX - drag.current.dx, y: e.clientY - drag.current.dy}, box.current?.offsetWidth ?? DEFAULT_W, box.current?.offsetHeight ?? 400));
  };
  const end = () => { if (!drag.current) return; drag.current = null; keep(POSITION, pos); };
  const sizing = (e: React.PointerEvent) => {
    const r = resize.current;
    if (!r) return;
    // Up to the window's edges from where it is.
    setSize(fitSize({w: Math.min(r.w + e.clientX - r.x, innerWidth - pos.x - 8), h: Math.min(r.h + e.clientY - r.y, innerHeight - pos.y - 8)}));
  };
  const sized = () => { if (!resize.current) return; resize.current = null; keep(SIZE, size); };
  return (
    <div ref={box} role="dialog" aria-label={t('キーの役割')} style={{left: pos.x, top: pos.y, width: size.w, height: size.h ?? undefined}}
      className="fixed z-30 flex max-h-[calc(100dvh-16px)] animate-pop-in max-w-[calc(100vw-16px)] flex-col rounded-xl border border-line bg-panel shadow-[0_12px_32px_rgba(0,0,0,.18)]">
      {/* The handle: drag here to move the window. */}
      <div className="flex cursor-grab touch-none items-center justify-center rounded-t-xl border-b border-line py-1.5 text-muted active:cursor-grabbing"
        onPointerDown={e => { drag.current = {dx: e.clientX - pos.x, dy: e.clientY - pos.y}; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={move} onPointerUp={end} onPointerCancel={end} title={t('ドラッグして動かす')}>
        <svg width="28" height="6" viewBox="0 0 28 6" aria-hidden="true"><path d="M2 1h24M2 5h24" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{typeof children === 'function' ? children(size.w) : children}</div>
      {/* The corner: drag to change the size. */}
      <div className="absolute right-0 bottom-0 flex size-5 cursor-nwse-resize touch-none items-end justify-end p-1 text-muted" title={t('ドラッグして大きさを変える')}
        onPointerDown={e => { resize.current = {x: e.clientX, y: e.clientY, w: box.current?.offsetWidth ?? size.w, h: box.current?.offsetHeight ?? 400}; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={sizing} onPointerUp={sized} onPointerCancel={sized}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M9 3L3 9M9 6.5L6.5 9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
      </div>
    </div>
  );
}
