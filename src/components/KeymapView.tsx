import {useEffect, useId, useRef, useState} from 'react';
import type {Snapshot} from '@4mplelab/keebline';
import {createKey, paintKey} from '@4mplelab/keebline-render/key-svg';
import {bounds} from '../lib/bounds';
import {keyStyle} from '../lib/key-style';
import {textOn} from '../lib/appearance';
import type {Key} from '@4mplelab/keebline';
import type {Decoration} from '../lib/modules-view';
import {t} from '../lib/i18n';
import {lessMotion} from '../lib/appearance';

interface Props {
  snapshot: Snapshot; layer: number; hidden?: Set<number>; selected?: number | null;
  /** Modules in the sockets (trackball, encoder), drawn under the keys. */
  decorations?: Decoration[];
  onSelect?: (position: number) => void;
  /** Where the selected key is on screen (for the panel beside it); null when none. */
  onSelectedRect?: (rect: DOMRect | null) => void;
  /** Modules drawn as 1U tiles (top view) in place of their socket keys; clicking one opens its settings. */
  tiles?: Tile[]; selectedTile?: string | null; onTile?: (id: string) => void;
  /** Keys picked for something else (a combo's keys, where a macro is assigned): drawn with an accent frame. */
  marked?: Set<number>;
  /** Case and keycap colours (外見). The case is drawn around each half with an even margin. */
  colors?: {case?: string; caps?: string};
  /** Combos drawn as small labels between their keys (screen design). */
  /** `full`: shown on hover (the keys and the output). */
  combos?: {keys: number[]; label: string; full?: string}[];
  /** Keys that run a macro or a tap dance: a small mark at the top left (the legend under the keymap names them). */
  kinds?: Map<number, 'macro' | 'tapdance'>;
  /** Halves always side by side, however narrow (a small picture, not for tapping keys). */
  sideBySide?: boolean;
  /** One half only (a half's own picture): one case around all its keys, not split at the middle. */
  single?: boolean;
  /** Keys that are not in the case (side touch): drawn outside it, the case drawn around the others only. */
  outside?: Set<number>;
}
export interface Tile {id: string; position: number; label: string; icon: string; /** A free area (a trackpad) instead of the key at `position`. */ box?: {x: number; y: number; width: number; height: number};
  /** Drawn faint and not clickable (its module is not there: no trackpad settings on the keyboard). */ disabled?: boolean}
/** The box the keyboard is drawn in: the same size and place on every page that shows it (keymap, combos, macros). */
/** The frame of keys outside the case (side touch), also used by the legend under the keymap. */
export const OUTSIDE_COLOR = 'var(--outside-text)'; // 設定 → 凡例の色
/** A key whose behavior the firmware does not have: amber (a warning, not an error). */
const UNKNOWN_COLOR = '#D9930D';
export const KEYBOARD_AREA = 'mx-auto w-full max-w-[var(--keyboard-width,1120px)] px-2 py-3'; // size: 外見 → キーボードの大きさ
/**
 * The keyboard on the editing pages (キーマップ, コンボ・マクロ): on wide screens a little lower, leaving room for
 * the editor below in the same window; the same on both pages so the keyboard does not change between them.
 */
/** The title row of キーマップ and コンボ・マクロ: the same height (キーマップ has プリセット in it), so their keyboards line up. */
export const PAGE_TITLE_ROW = 'flex min-h-[38px] flex-wrap items-center gap-3';
export const EDIT_KEYBOARD_AREA = `${KEYBOARD_AREA} lg:[--keyboard-height:var(--keyboard-height-pinned)]`;
/** Extra room between the halves of a split keyboard (in key units: 100 = 1U), so the two cases read apart. */
const HALF_GAP = 90;

/** The keymap of one layer, drawn with Keebline's key SVG. */
export function KeymapView({snapshot, layer, hidden, selected, decorations, onSelect, onSelectedRect, tiles, selectedTile, onTile, marked, colors, combos, kinds, outside, sideBySide, single}: Props) {
  const svg = useRef<SVGSVGElement>(null);
  // Ids of this drawing's gradients and filter (several drawings can be on a page).
  const uid = useId().replace(/:/g, '');
  const shownLayer = useRef<number | null>(null);
  // On narrow screens (phones) the halves are drawn one above the other, so the keys stay large enough to tap.
  const [stacked, setStacked] = useState(false);
  useEffect(() => {
    const box = svg.current?.parentElement;
    if (!box) return;
    const fit = () => setStacked(!sideBySide && box.clientWidth < STACK_BELOW);
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    return () => watch.disconnect();
  }, [sideBySide]);
  const markedKey = marked ? [...marked].sort((a, b) => a - b).join() : '', colorsKey = JSON.stringify(colors ?? {}), combosKey = JSON.stringify(combos ?? []), kindsKey = JSON.stringify([...(kinds ?? [])]);
  const report = useRef(onSelectedRect); report.current = onSelectedRect;
  useEffect(() => {
    const root = svg.current;
    if (!root) return;
    let chosen: SVGGElement | null = null;
    const place = () => report.current?.(chosen ? chosen.getBoundingClientRect() : null);
    const draw = () => {
      const style = keyStyle(), current = snapshot.layers[layer] ?? snapshot.layers[0];
      if (colors?.caps) { style.keyFill = colors.caps; style.tap = {...style.tap, color: textOn(colors.caps)}; }
      // Free areas (trackpads) move with their half like the keys do, so they go through spread() too.
      const areas = (tiles ?? []).filter(t => t.box).map((t, i) => ({position: -1 - i, ...t.box!, r: 0, rx: 0, ry: 0}));
      const all = single ? [...snapshot.keys, ...areas] : spread([...snapshot.keys, ...areas], stacked), layout = all.slice(0, snapshot.keys.length), moved = all.slice(snapshot.keys.length);
      const keys = layout.filter(k => !hidden?.has(k.position));
      let a = 0;
      const tileBoxes = (tiles ?? []).flatMap(t => {
        if (t.box) { const m = moved[a++]; return [{t, x: m.x, y: m.y, w: m.width, h: m.height}]; }
        const k = layout[t.position]; return k ? [{t, x: k.x + k.width / 2 - 50, y: k.y + k.height / 2 - 50, w: 100, h: 100}] : [];
      });
      const box = bounds([...keys, ...tileBoxes.map(b => ({position: -1, x: b.x, y: b.y, width: b.w, height: b.h, r: 0, rx: 0, ry: 0})),
        ...(decorations ?? []).map(d => ({position: -1, x: d.cx - d.w / 2, y: d.cy - d.h / 2, width: d.w, height: d.h, r: 0, rx: 0, ry: 0}))], CASE_MARGIN + 6);
      root.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
      root.replaceChildren(texture(uid));
      const inCase = keys.filter(k => !outside?.has(k.position));
      const caseBoxes = single ? [bounds([...inCase, ...tileBoxes.map(b => ({position: -1, x: b.x, y: b.y, width: b.w, height: b.h, r: 0, rx: 0, ry: 0}))], CASE_MARGIN)] : cases(inCase, tileBoxes, stacked);
      for (const c of caseBoxes) root.append(...caseRect(c, colors?.case, uid));
      // Another layer: the drawing fades in (not on every redraw).
      if (shownLayer.current !== null && shownLayer.current !== layer && !lessMotion())
        root.animate([{opacity: 0.15}, {opacity: 1}], {duration: 300, easing: 'ease-out'});
      shownLayer.current = layer;
      for (const d of decorations ?? []) root.append(decoration(d, style.keyStroke, style.tap.color));
      chosen = null;
      for (const key of keys) {
        const node = createKey(key);
        const legend = current.legends?.[key.position] ?? {tap: current.labels[key.position] ?? '', hold: '', shifted: '', kind: 'normal' as const};
        // Keys outside the case (side touch) are narrow: smaller letters.
        paintKey(node, legend, outside?.has(key.position) ? {...style, tap: {...style.tap, size: 18}, hold: {...style.hold, size: 11}} : style);
        // A little depth: a darker edge under each key, as if seen slightly from the front.
        const edge = node.rect.cloneNode() as SVGRectElement;
        edge.setAttribute('y', String(Number(node.rect.getAttribute('y')) + 3));
        Object.entries({fill: '#000', 'fill-opacity': 0.3, stroke: 'none', filter: `url(#${uid}-soft)`}).forEach(([k, v]) => edge.setAttribute(k, String(v)));
        node.group.insertBefore(edge, node.rect);
        // A soft sheen over the keycap: lighter at the top, a touch darker at the bottom, as if lit from above.
        const sheen = node.rect.cloneNode() as SVGRectElement;
        Object.entries({fill: `url(#${uid}-sheen)`, stroke: 'none', 'fill-opacity': 1}).forEach(([k, v]) => sheen.setAttribute(k, String(v)));
        sheen.style.pointerEvents = 'none';
        node.rect.after(sheen);
        // The hold label (押す間 3) a little lower, closer to the tap label.
        const parts = node as unknown as {label: SVGTextElement; hold: SVGTextElement; icons: {tap: {svg: SVGSVGElement}; hold: {svg: SVGSVGElement}}}; // not in Keebline's types
        if (legend.hold) for (const el of [parts.hold, parts.icons.hold.svg]) el.setAttribute('y', String(Number(el.getAttribute('y')) + 4));
        // The edge below makes the key look taller, and capitals sit above the text's middle: the main label a
        // little lower so it looks centred.
        const down = (el: Element, by: number) => el.setAttribute('y', String(Number(el.getAttribute('y')) + by));
        down(parts.label, 3); down(parts.icons.tap.svg, 1.5);
        // A saved binding whose behavior this firmware does not have: dashed amber, so it stands out from every
        // ordinary key (and from the ? key).
        if (legend.kind === 'unknown') {
          Object.entries({stroke: UNKNOWN_COLOR, 'stroke-width': '4', 'stroke-dasharray': '10 7'}).forEach(([k, v]) => node.rect.setAttribute(k, v));
          sheen.remove();
          parts.label.setAttribute('fill', UNKNOWN_COLOR);
          parts.label.setAttribute('font-weight', '700');
        }
        if (outside?.has(key.position)) {
          node.rect.setAttribute('stroke', OUTSIDE_COLOR);
          node.rect.setAttribute('stroke-width', '3');
        }
        if (marked?.has(key.position)) {
          node.rect.setAttribute('stroke', 'var(--accent)');
          node.rect.setAttribute('stroke-width', '6');
        }
        if (key.position === selected) {
          node.rect.setAttribute('stroke', getComputedStyle(root).getPropertyValue('--text'));
          node.rect.setAttribute('stroke-width', '5');
          node.rect.classList.add('sel-ring');
          chosen = node.group;
        }
        node.group.style.cursor = onSelect ? 'pointer' : '';
        node.group.addEventListener('click', () => onSelect?.(key.position));
        root.append(node.group);
      }
      // Keys next to each other: one label between them. Keys apart: a small tag on each key, so the drawing keeps
      // its size and nothing lands on unrelated keys (a layer with many such combos looks like one with none).
      for (const [position, kind] of kinds ?? []) { const k = layout[position]; if (k && !hidden?.has(position)) root.append(kindMark(k, kind, style.padding)); }
      const tags = new Map<number, number>();
      (combos ?? []).forEach((c, id) => {
        const ks = c.keys.map(p => layout[p]).filter(k => k && !hidden?.has(k.position));
        if (ks.length !== c.keys.length || !ks.length) return;
        // A ring on each key, shown while the combo's label or one of its tags is under the pointer.
        for (const k of ks) root.append(comboRing(k, style.padding, id));
        if (together(ks)) { const m = comboMark(ks, c.label, style.keyFill, id); if (c.full) m.setAttribute('data-tip', c.full); root.append(m); return; }
        // Apart: a tag inside each key.
        for (const k of ks) { const n = tags.get(k.position) ?? 0; tags.set(k.position, n + 1); const m = comboTag(k, n, c.label, style.padding, id); if (c.full) m.setAttribute('data-tip', c.full); root.append(m); }
      });
      // Tags let clicks through to the keys, so the one under the pointer is found by place.
      let hot = -1;
      root.onpointermove = e => {
        const tag = [...root.querySelectorAll<SVGGElement>('[data-combo-tag]')].find(g => { const r = g.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; });
        const id = tag ? Number(tag.dataset.comboTag) : -1;
        if (id === hot) return;
        hot = id;
        for (const el of root.querySelectorAll<SVGElement>('[data-combo-tag], [data-combo-ring]')) el.classList.toggle('combo-hot', Number(el.dataset.comboTag ?? el.dataset.comboRing) === id);
      };
      root.onpointerleave = () => { hot = -1; for (const el of root.querySelectorAll('.combo-hot')) el.classList.remove('combo-hot'); };
      for (const {t, x, y, w, h} of tileBoxes) root.append(t.box ? area(t, x, y, w, h, t.id === selectedTile, style, onTile && (() => onTile(t.id))) : tile(t, x, y, t.id === selectedTile, style, onTile && (() => onTile(t.id))));
      place();
    };
    draw();
    const dark = matchMedia('(prefers-color-scheme: dark)');
    dark.addEventListener('change', draw);
    window.addEventListener('theme-change', draw);
    const resize = new ResizeObserver(place);
    resize.observe(root);
    window.addEventListener('scroll', place, true);
    return () => { dark.removeEventListener('change', draw); window.removeEventListener('theme-change', draw); resize.disconnect(); window.removeEventListener('scroll', place, true); };
    // combos / marked / colors are compared by content: callers build them on each render, and redrawing
    // reports the selected key's place, which re-renders the caller (an endless loop otherwise).
  }, [snapshot, layer, hidden, selected, decorations, onSelect, tiles, selectedTile, onTile, markedKey, colorsKey, combosKey, kindsKey, stacked, outside, single]); // eslint-disable-line react-hooks/exhaustive-deps
  // The width sets the size (it follows the window); the height follows the drawing, up to a limit (none when stacked).
  // overflow visible: the case's soft shadow reaches a little past the drawing's box.
  return <svg ref={svg} className={`block h-auto w-full overflow-visible ${stacked ? '' : 'max-h-[var(--keyboard-height,min(44vh,400px))]'}`} role="img" aria-label={t('キーマップ')} data-layer={layer} />;
}

const NS = 'http://www.w3.org/2000/svg';
const CASE_MARGIN = 22;

/** A combo's output as a small label (in the combo colour) at the middle of its keys. */
function comboMark(keys: Key[], label: string, fill: string, id: number): SVGGElement {
  const cx = keys.reduce((s, k) => s + k.x + k.width / 2, 0) / keys.length, cy = keys.reduce((s, k) => s + k.y + k.height / 2, 0) / keys.length;
  const w = Math.max(30, 12 + label.length * 13), g = document.createElementNS(NS, 'g');
  const r = document.createElementNS(NS, 'rect');
  Object.entries({x: cx - w / 2, y: cy - 15, width: w, height: 30, rx: 7, fill, stroke: 'var(--combo-text)', 'stroke-width': 2.5}).forEach(([k, v]) => r.setAttribute(k, String(v)));
  const text = document.createElementNS(NS, 'text');
  Object.entries({x: cx, y: cy + 6, 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 700, fill: 'var(--combo-text)'}).forEach(([k, v]) => text.setAttribute(k, String(v)));
  text.textContent = label;
  g.append(r, text); g.style.pointerEvents = 'none';
  g.dataset.comboTag = String(id); g.classList.add('combo-mark');
  return g;
}

/** The marks of keys that run a macro or a tap dance, also used by the legend under the keymap. */
export const KIND_MARK = {macro: '▶', tapdance: '⋯'} as const;
/** Their colours (設定 → 凡例の色). */
export const KIND_COLOR = {macro: 'var(--macro-text)', tapdance: 'var(--tapdance-text)'} as const;

function kindMark(key: Key, kind: 'macro' | 'tapdance', padding: number): SVGTextElement {
  const t = document.createElementNS(NS, 'text');
  Object.entries({x: key.x + padding + 9, y: key.y + padding + 19, 'font-size': kind === 'macro' ? 16 : 24, 'font-weight': 700, fill: KIND_COLOR[kind],
    transform: `rotate(${key.r / 100} ${key.rx} ${key.ry})`}).forEach(([k, v]) => t.setAttribute(k, String(v)));
  t.textContent = KIND_MARK[kind]; t.style.pointerEvents = 'none';
  return t;
}

/** Whether the keys touch one another (side by side, above or below, or corner to corner), as one group. */
function together(keys: Key[]): boolean {
  const size = (k: Key) => Math.max(k.width, k.height);
  const near = (a: Key, b: Key) => Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2) <= (size(a) + size(b)) / 2 * 1.5;
  const reached = new Set([keys[0]]);
  for (let grew = true; grew;) { grew = false; for (const k of keys) if (!reached.has(k) && [...reached].some(r => near(r, k))) { reached.add(k); grew = true; } }
  return reached.size === keys.length;
}

/**
 * A combo of keys apart: a small tag inside the key at its bottom (stacked upwards when it has several), tinted
 * and with a dashed edge so it does not read as a combo with the key next to it. Cut to the key's width (the
 * tooltip has the whole). `.combo-hot` (all tags of the combo, while one is pointed at): filled.
 */
function comboTag(key: Key, index: number, label: string, padding: number, id: number): SVGGElement {
  const h = 25, room = key.width - 2 * padding - 6, width = (s: string) => 12 + [...s].reduce((n, c) => n + (c.charCodeAt(0) > 0xff ? 16 : 9.8), 0);
  let text = label;
  while (text.length > 1 && width(text) > room) text = `${[...text].slice(0, -2).join('')}…`;
  const w = Math.min(room, Math.max(20, width(text)));
  const x = key.x + key.width / 2 - w / 2, y = key.y + key.height - padding - h - 2 - index * (h + 2);
  const g = document.createElementNS(NS, 'g');
  g.dataset.comboTag = String(id); g.classList.add('combo-tag');
  const r = document.createElementNS(NS, 'rect');
  Object.entries({x, y, width: w, height: h, rx: 6}).forEach(([k, v]) => r.setAttribute(k, String(v)));
  const t = document.createElementNS(NS, 'text');
  Object.entries({x: x + w / 2, y: y + h / 2 + 6, 'text-anchor': 'middle', 'font-size': 16.5, 'font-weight': 700}).forEach(([k, v]) => t.setAttribute(k, String(v)));
  t.textContent = text;
  g.append(r, t); g.style.pointerEvents = 'none';
  return g;
}

/** The frame around a key of a combo apart, shown with `.combo-hot`. */
function comboRing(key: Key, padding: number, id: number): SVGRectElement {
  const r = document.createElementNS(NS, 'rect');
  Object.entries({x: key.x + padding - 3, y: key.y + padding - 3, width: key.width - 2 * padding + 6, height: key.height - 2 * padding + 9, rx: 9,
    transform: `rotate(${key.r / 100} ${key.rx} ${key.ry})`}).forEach(([k, v]) => r.setAttribute(k, String(v)));
  r.dataset.comboRing = String(id); r.classList.add('combo-ring'); r.style.pointerEvents = 'none';
  return r;
}

/** Box width (px) below which a split keyboard's halves are drawn stacked rather than side by side. */
const STACK_BELOW = 560;

/**
 * The keys with the halves (split at the layout's middle) moved apart: the right half HALF_GAP further right,
 * or when stacked, under the left half with the same left edge.
 */
function spread(keys: Key[], stacked = false): Key[] {
  if (!keys.length) return keys;
  const mid = (Math.min(...keys.map(k => k.x)) + Math.max(...keys.map(k => k.x + k.width))) / 2;
  const right = (k: Key) => k.x + k.width / 2 >= mid;
  if (!stacked) return keys.map(k => (right(k) ? {...k, x: k.x + HALF_GAP, rx: k.rx + HALF_GAP} : k));
  const left = keys.filter(k => !right(k)), rights = keys.filter(right);
  if (!left.length || !rights.length) return keys;
  const dx = Math.min(...left.map(k => k.x)) - Math.min(...rights.map(k => k.x));
  const dy = Math.max(...left.map(k => k.y + k.height)) - Math.min(...rights.map(k => k.y)) + HALF_GAP;
  return keys.map(k => (right(k) ? {...k, x: k.x + dx, y: k.y + dy, rx: k.rx + dx, ry: k.ry + dy} : k));
}

/** One box per half (left / right of the layout's middle), around its keys and module tiles. */
function cases(keys: Key[], tiles: {x: number; y: number}[], stacked = false) {
  // Side by side: split at the middle across; stacked: at the middle down.
  const at = (x: number, y: number) => (stacked ? y : x);
  const lo = Math.min(...keys.map(k => at(k.x, k.y))), hi = Math.max(...keys.map(k => at(k.x + k.width, k.y + k.height)));
  const mid = keys.length ? (lo + hi) / 2 : 0;
  const all = keys.map(k => ({k, first: at(k.x + k.width / 2, k.y + k.height / 2) < mid}));
  return [true, false].flatMap(first => {
    const box = [...all.filter(a => a.first === first).map(a => a.k), ...tiles.filter(t => (at(t.x, t.y) + 50 < mid) === first).map(t => ({position: -1, x: t.x, y: t.y, width: 100, height: 100, r: 0, rx: 0, ry: 0}))];
    return box.length ? [bounds(box, CASE_MARGIN)] : [];
  });
}
/** The case: its colour, a faint gradient over it (a little light at the top) and a thin inner highlight. */
function caseRect(b: {x: number; y: number; width: number; height: number}, fill: string | undefined, uid: string): SVGRectElement[] {
  const rect = (attrs: Record<string, string | number>) => {
    const r = document.createElementNS(NS, 'rect');
    Object.entries(attrs).forEach(([k, v]) => r.setAttribute(k, String(v)));
    r.style.pointerEvents = 'none';
    return r;
  };
  return [
    rect({x: b.x, y: b.y, width: b.width, height: b.height, rx: 28, fill: fill ?? 'var(--panel)', stroke: 'var(--key-stroke)', 'stroke-width': 3, filter: `url(#${uid}-case-shadow)`}),
    rect({x: b.x, y: b.y, width: b.width, height: b.height, rx: 28, fill: `url(#${uid}-case)`}),
    rect({x: b.x + 3, y: b.y + 3, width: b.width - 6, height: b.height - 6, rx: 25, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.07, 'stroke-width': 1.5}),
  ];
}

/** The drawing's shared paint: the keycap sheen, the case gradient, and soft shadows. */
function texture(uid: string): SVGDefsElement {
  const defs = document.createElementNS(NS, 'defs');
  defs.innerHTML = `
    <linearGradient id="${uid}-sheen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.13"/><stop offset="0.45" stop-color="#fff" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.08"/>
    </linearGradient>
    <linearGradient id="${uid}-case" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.05"/><stop offset="1" stop-color="#000" stop-opacity="0.07"/>
    </linearGradient>
    <filter id="${uid}-soft" x="-10%" y="-10%" width="120%" height="130%"><feGaussianBlur stdDeviation="1.6"/></filter>
    <filter id="${uid}-case-shadow" x="-5%" y="-5%" width="110%" height="115%">
      <feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#000" flood-opacity="0.18"/>
    </filter>`;
  return defs;
}

/**
 * A tile or pad as a button that opens its settings — only where the page can (onClick): elsewhere (コンボ・マクロ,
 * the colour sample) it is just drawn, named without 「押すと設定」.
 */
function clickable(g: SVGGElement, t: Tile, title: SVGTitleElement, onClick?: () => void): SVGGElement {
  if (!onClick) {
    const name = t.label.replace(/[。：]?押すと設定$/, '').replace(/[.:]?\s*click (to set up|for (its )?settings)$/i, '');
    title.textContent = name; g.setAttribute('aria-label', name);
    return g;
  }
  title.textContent = t.label;
  g.setAttribute('role', 'button');
  g.setAttribute('aria-label', t.label);
  g.setAttribute('tabindex', '0');
  g.style.cursor = 'pointer';
  g.addEventListener('click', onClick);
  g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } });
  return g;
}
/**
 * A module tile: the module seen from above, over its 1U place with no key frame of its own (the icon has the
 * module's outline); glows in the accent color while its settings are open. A clear rect takes the clicks.
 */
function tile(t: Tile, x: number, y: number, on: boolean, style: ReturnType<typeof keyStyle>, onClick?: () => void): SVGGElement {
  const g = document.createElementNS(NS, 'g');
  const rect = document.createElementNS(NS, 'rect');
  Object.entries({x, y, width: 100, height: 100, fill: 'transparent'}).forEach(([k, v]) => rect.setAttribute(k, String(v)));
  const icon = document.createElementNS(NS, 'svg');
  // Drawn lighter than the keys (thin, faded lines) so the module reads as part of the case, not as a key.
  Object.entries({x: x + 4, y: y + 4, width: 92, height: 92, viewBox: '0 0 48 48', overflow: 'visible', fill: on ? 'var(--accent)' : style.keyFill, 'fill-opacity': on ? 0.12 : 1, stroke: on ? 'var(--accent)' : style.tap.color, 'stroke-opacity': on ? 1 : 0.45, 'stroke-width': 1.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round'}).forEach(([k, v]) => icon.setAttribute(k, String(v)));
  if (on) icon.setAttribute('filter', 'drop-shadow(0 0 6px rgba(154,0,0,.55))');
  icon.innerHTML = t.icon;
  const title = document.createElementNS(NS, 'title');
  g.append(title, rect, icon);
  return clickable(g, t, title, onClick);
}
/** A trackpad: a rounded pad over its area with a small label; glows in the accent color while its settings are open. */
function area(t: Tile, x: number, y: number, w: number, h: number, on: boolean, style: ReturnType<typeof keyStyle>, onClick?: () => void): SVGGElement {
  const g = document.createElementNS(NS, 'g');
  const pad = document.createElementNS(NS, 'rect');
  Object.entries({x: x + 6, y: y + 6, width: w - 12, height: h - 12, rx: 10, fill: on ? 'var(--accent)' : style.keyFill, 'fill-opacity': on ? 0.12 : t.disabled ? 0.4 : 1,
    stroke: on ? 'var(--accent)' : style.tap.color, 'stroke-opacity': on ? 1 : t.disabled ? 0.25 : 0.45, 'stroke-width': 1.5, ...(t.disabled ? {'stroke-dasharray': '4 4'} : {})}).forEach(([k, v]) => pad.setAttribute(k, String(v)));
  if (on) pad.setAttribute('filter', 'drop-shadow(0 0 6px rgba(154,0,0,.55))');
  const label = document.createElementNS(NS, 'text');
  Object.entries({x: x + w / 2, y: y + h / 2, 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': 13, fill: on ? 'var(--accent)' : style.tap.color, opacity: 0.7,
    // A tall pad: the name written vertically (Japanese upright, top to bottom).
    ...(h > w ? {'writing-mode': 'vertical-rl', 'text-orientation': 'upright', 'letter-spacing': 2} : {})}).forEach(([k, v]) => label.setAttribute(k, String(v)));
  label.textContent = t.label.split('：')[0];
  if (t.disabled) label.setAttribute('opacity', '0.35');
  const title = document.createElementNS(NS, 'title');
  g.append(title, pad, label);
  if (t.disabled) { title.textContent = t.label; g.setAttribute('aria-label', t.label); return g; }
  return clickable(g, t, title, onClick);
}
function decoration(d: Decoration, stroke: string, text: string): SVGGElement {
  const g = document.createElementNS(NS, 'g');
  const shape = document.createElementNS(NS, d.kind === 'encoder-h' ? 'rect' : 'ellipse');
  if (d.kind === 'encoder-h') Object.entries({x: d.cx - d.w / 2, y: d.cy - d.h / 2, width: d.w, height: d.h, rx: d.w / 2}).forEach(([k, v]) => shape.setAttribute(k, String(v)));
  else Object.entries({cx: d.cx, cy: d.cy, rx: d.w / 2, ry: d.h / 2}).forEach(([k, v]) => shape.setAttribute(k, String(v)));
  shape.setAttribute('fill', d.kind === 'ball' ? 'var(--accent)' : 'none');
  shape.setAttribute('fill-opacity', '0.18');
  shape.setAttribute('stroke', stroke);
  shape.setAttribute('stroke-width', '2');
  shape.setAttribute('stroke-dasharray', d.kind === 'ball' ? '' : '6 4');
  const label = document.createElementNS(NS, 'text');
  Object.entries({x: d.cx, y: d.cy + d.h / 2 + 14, 'text-anchor': 'middle', 'font-size': 12, fill: text, opacity: 0.7}).forEach(([k, v]) => label.setAttribute(k, String(v)));
  label.textContent = d.label;
  g.append(shape, label);
  g.style.pointerEvents = 'none';
  return g;
}
