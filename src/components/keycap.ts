import type {CSSProperties} from 'react';

/*
 * The looks of the key editor (screen design, 2026-12-19): each tier looks different, so the panel does not read as
 * rows of the same chips.
 *   - keys you pick: key caps (a 1px edge and a 2px drop below; the chosen key filled, its drop too)
 *   - values in the summary that you press to choose what to change: flat frames (no drop), the chosen one filled
 *   - kinds: tiles with a picture, no background or frame until hovered; the chosen one framed
 * Colour: only hold (設定 → 長押しの文字, --hold-text) and macros / tap dances (--kind-text). The rest stays monotone.
 */
export type Tone = 'text' | 'hold' | 'macro';

/** The tone's colour, and a faint tint of it on the panel (the chosen value's ground). */
export const toneColor = (tone: Tone) => tone === 'hold' ? 'var(--hold-text)' : tone === 'macro' ? 'var(--kind-text)' : 'var(--text)';
export const toneTint = (tone: Tone) => `color-mix(in srgb, ${toneColor(tone)} 12%, var(--panel))`;

/** A key cap button's look: `on` fills it (with the text colour, or a tint of the hold colour for a modifier on hold). */
export function cap(on: boolean, tone: Tone = 'text'): {className: string; style?: CSSProperties} {
  const base = 'flex items-center justify-center rounded-lg border transition-colors';
  if (!on) return {className: `${base} border-[var(--key-stroke)] bg-[var(--key-fill)] shadow-[0_2px_0_var(--key-stroke)] hover:border-muted`};
  if (tone === 'text') return {className: `${base} border-text bg-text text-ground shadow-[0_2px_0_var(--text)]`};
  const c = toneColor(tone);
  return {className: `${base} font-semibold`, style: {borderColor: c, background: toneTint(tone), color: c, boxShadow: `0 2px 0 ${c}`}};
}

/** A flat value in the summary (no drop): pressed to choose which part is changed below. */
export function flat(on: boolean, tone: Tone): {className: string; style?: CSSProperties} {
  const base = 'inline-flex h-9 min-w-10 items-center justify-center whitespace-nowrap rounded-lg border px-3 text-[15px] font-bold';
  if (!on) return {className: `${base} border-[var(--key-stroke)] bg-[var(--key-fill)] hover:border-muted`, style: {color: toneColor(tone)}};
  if (tone === 'text') return {className: `${base} border-text bg-text text-ground`};
  const c = toneColor(tone);
  return {className: base, style: {borderColor: c, background: toneTint(tone), color: c}};
}

/** A kind tile (文字, 数字…, クリック, スクロール…): no frame until hovered, the chosen one framed. */
export const tile = (on: boolean) => `flex flex-col items-center justify-center gap-1 rounded-xl ${on
  ? 'border-2 border-text text-text' : 'border border-transparent text-muted hover:border-[var(--key-stroke)] hover:text-text'}`;
