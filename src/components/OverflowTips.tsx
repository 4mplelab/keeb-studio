import {useEffect, useState} from 'react';

type Tip = {text: string; x: number; y: number};

/** The text an element cuts short (… or a clipped line), if it does. */
function cutText(target: Element | null): string {
  // HTML: the element or a parent a few levels up that clips its own text.
  for (let el: Element | null = target, i = 0; el && i < 4 && !(el instanceof SVGElement); el = el.parentElement, i++) {
    const h = el as HTMLElement;
    if (h.scrollWidth > h.clientWidth + 1 && getComputedStyle(h).overflowX !== 'visible' && h.textContent?.trim()) return h.textContent.trim();
  }
  return '';
}

/** In a drawing: a key whose label ends with … (its <title> has the whole), or a combo tag (data-tip). */
function svgText(target: Element | null, x: number, y: number): string {
  const svg = target?.closest('svg');
  if (!svg) return '';
  // Combo labels let clicks through to the keys, so they are found by place.
  for (const el of svg.querySelectorAll('[data-tip]')) {
    const r = el.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return el.getAttribute('data-tip') ?? '';
  }
  const key = target?.closest('g');
  if (key && [...key.querySelectorAll(':scope > text')].some(t => t.textContent?.endsWith('…'))) return key.querySelector(':scope > title')?.textContent ?? '';
  return '';
}

/**
 * Text cut short anywhere in the app shows whole in a tooltip, quickly (0.1 s), in the look of the other tooltips.
 */
export function OverflowTips() {
  const [tip, setTip] = useState<Tip | null>(null);
  useEffect(() => {
    let timer = 0, shown = '';
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const target = e.target as Element | null;
      const text = cutText(target) || svgText(target, e.clientX, e.clientY);
      if (text === shown) return;
      shown = text; clearTimeout(timer); setTip(null);
      if (text) timer = window.setTimeout(() => setTip({text, x: e.clientX, y: e.clientY}), 100);
    };
    const hide = () => { shown = ''; clearTimeout(timer); setTip(null); };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerdown', hide);
    window.addEventListener('scroll', hide, true);
    return () => { clearTimeout(timer); document.removeEventListener('pointermove', move); document.removeEventListener('pointerdown', hide); window.removeEventListener('scroll', hide, true); };
  }, []);
  if (!tip) return null;
  const left = Math.max(8, Math.min(tip.x + 12, window.innerWidth - 288));
  return (
    <div role="tooltip" style={{left, top: tip.y + 18}}
      className="pointer-events-none fixed z-[60] w-max max-w-[280px] animate-pop-in rounded-md bg-text px-2.5 py-1.5 text-xs break-words text-ground shadow-md">{tip.text}</div>
  );
}
