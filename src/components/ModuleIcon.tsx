// Module icons of the screen design, drawn from the case STEP files (scratchpad icons2.py).
// iso: seen from above at an angle (module screen); top: from straight above (keymap tile, 1U).
// Faces use class "s" so they hide the lines behind them.
const iso: Record<string, string> = {
 "switch": "<path class=\"s\" d=\"M6 48v6L36 69L66 54V48L36 63Z\"></path><path d=\"M36 63v6\"></path><path class=\"s\" d=\"M6 48L36 33L66 48L36 63Z\"></path><path class=\"s\" d=\"M13 37v7.5L36 56.0L59 44.5V37L36 48.5Z\"></path><path d=\"M36 48.5v7.5\"></path><path class=\"s\" d=\"M13 37L36 25.5L59 37L36 48.5Z\"></path><path class=\"s\" d=\"M13 37L36 25.5Q48 33.5 59 37L36 48.5Q24 41.5 13 37Z\"></path>",
 "encoder-v": "<path class=\"s\" d=\"M8 46v9L36 69L64 55V46L36 60Z\"></path><path d=\"M36 60v9\"></path><path class=\"s\" d=\"M8 46L36 32L64 46L36 60Z\"></path><path class=\"s\" d=\"M15 27V41A21 10.5 0 0 0 57 41V27Z\"></path><path d=\"M19 33l3 9M24 36l2 9M30 37.5l1 9M36 38l0 9M42 37.5l-1 9M48 36l-2 9M53 33l-3 9\"></path><ellipse class=\"s\" cx=\"36\" cy=\"27\" rx=\"21\" ry=\"10.5\" stroke-dasharray=\"2.4 2.2\" stroke-width=\"2.6\"></ellipse><ellipse cx=\"36\" cy=\"27\" rx=\"9\" ry=\"4.5\"></ellipse>",
 "encoder-h": "<path class=\"s\" d=\"M8 40v14L36 68L64 54V40L36 54Z\"></path><path d=\"M36 54v14\"></path><path class=\"s\" d=\"M8 40L36 26L64 40L36 54Z\"></path><path d=\"M17 40L45 26L58 32.5L30 46.5Z\"></path><path class=\"s\" d=\"M20 38Q34 10 48 24L55 27.5Q41 13.5 27 41.5Z\"></path><path d=\"M23.5 31.7L30.5 35.2M27.0 26.6L34.0 30.1M30.5 22.9L37.5 26.4M34.0 20.5L41.0 24.0M37.5 19.4L44.5 22.9M41.0 19.6L48.0 23.1M44.5 21.2L51.5 24.7\"></path>",
 "stick4": "<path class=\"s\" d=\"M8 46v8L36 68L64 54V46L36 60Z\"></path><path d=\"M36 60v8\"></path><path class=\"s\" d=\"M8 46L36 32L64 46L36 60Z\"></path><ellipse class=\"s\" cx=\"36\" cy=\"44\" rx=\"15\" ry=\"7.5\"></ellipse><path class=\"s\" d=\"M25 28V42A11 5.5 0 0 0 47 42V28Z\"></path><path d=\"M28 33v11M32 34.5v11M36 35v11M40 34.5v11M44 33v11\"></path><path class=\"s\" d=\"M25 28q0-4 4-4.5q2-3 7-3q5 0 7 3q4 .5 4 4.5q-2 4-11 5q-9-1-11-5z\"></path><ellipse cx=\"36\" cy=\"27.5\" rx=\"3.5\" ry=\"1.8\"></ellipse>",
 "none": "<path d=\"M8 46L36 32L64 46L36 60Z\" stroke-dasharray=\"4 3\"></path><path d=\"M8 46v9l28 14l28-14v-9\" stroke-dasharray=\"4 3\"></path>",
 "trackball": "<g transform=\"scale(1.5)\"><circle class=\"s\" cx=\"24\" cy=\"21\" r=\"13\"></circle><path d=\"M8 30c2 6 8.5 10 16 10s14-4 16-10\"></path><path d=\"M17 15c2-3 5-4 8-4\"></path></g>"
};
const top: Record<string, string> = {
 "switch": "<rect x=\"5\" y=\"5\" width=\"38\" height=\"38\" rx=\"5\"></rect><rect x=\"11\" y=\"11\" width=\"26\" height=\"26\" rx=\"4\"></rect><path d=\"M11 18q13 4 26 0M11 30q13-4 26 0\"></path>",
 "encoder-v": "<rect x=\"5\" y=\"5\" width=\"38\" height=\"38\" rx=\"5\"></rect><circle cx=\"24\" cy=\"24\" r=\"16.5\" stroke-dasharray=\"2.4 2.2\" stroke-width=\"2.6\"></circle><circle cx=\"24\" cy=\"24\" r=\"6\"></circle>",
 "encoder-h": "<rect x=\"5\" y=\"5\" width=\"38\" height=\"38\" rx=\"5\"></rect><path d=\"M16 13h16v22H16z\"></path><path d=\"M16 17.5h16M16 22h16M16 26.5h16M16 31h16\"></path>",
 "stick4": "<rect x=\"5\" y=\"5\" width=\"38\" height=\"38\" rx=\"5\"></rect><circle cx=\"24\" cy=\"24\" r=\"13\"></circle><circle cx=\"24\" cy=\"24\" r=\"4\"></circle><path d=\"M24 12v8M24 28v8M12 24h8M28 24h8M15.5 15.5l5.6 5.6M26.9 26.9l5.6 5.6M15.5 32.5l5.6-5.6M26.9 21.1l5.6-5.6\"></path>",
 "trackball": "<rect x=\"5\" y=\"5\" width=\"38\" height=\"38\" rx=\"5\"></rect><circle cx=\"24\" cy=\"24\" r=\"15\"></circle><path d=\"M15 19q3-6 10-7\"></path>"
};

/** The top view's SVG body, for drawing inside another SVG (the keymap tile). */
export const topIcon = (type: string | null, ballMm?: number, half?: string) => (type === 'trackball' && ballMm ? ballTop(ballMm, half) : top[type ?? 'none'] ?? '');

/**
 * The trackball seen from above at its real size: the keymap tile draws the 48-unit view over 92 of the
 * 100 units of a 1U key (19.05 mm), so 1 mm is about 2.74 units. A 19 mm ball spills over the module, as it does.
 */
const ballTop = (mm: number, half?: string) => {
  const r = Math.round(mm * (100 / 19.05) * (48 / 92) / 2 * 10) / 10, f = (v: number) => Math.round(v * 10) / 10;
  // A ball larger than the module (19 mm) hides it, so no module outline; it also sits a little lower and to the
  // outer side, as on the case (towards the key it covers): lower right on the right hand, lower left on the left.
  const big = mm > 16, cy = big ? 26.5 : 24, cx = big ? (half === 'left' ? 21.5 : 26.5) : 24; // 14 mm (r ≈ 19.2) just fills the 38-unit outline and stays as it is
  return `${big ? '' : '<rect x="5" y="5" width="38" height="38" rx="5"></rect>'}<circle cx="${cx}" cy="${cy}" r="${r}"></circle><path d="M${f(cx - .6 * r)} ${f(cy - .33 * r)}q${f(.2 * r)} ${f(-.4 * r)} ${f(.67 * r)} ${f(-.47 * r)}"></path>`;
};

export function ModuleIcon({type, view = 'iso', size}: {type: string | null; view?: 'iso' | 'top'; size?: number}) {
  const body = (view === 'iso' ? iso : top)[type ?? 'none'] ?? (view === 'iso' ? iso.none : '');
  return (
    <svg width={size} height={size} viewBox={view === 'iso' ? '0 0 72 72' : '0 0 48 48'} fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinejoin="round" strokeLinecap="round" aria-hidden="true" className="[&_.s]:fill-[var(--icon-face,var(--panel))]" dangerouslySetInnerHTML={{__html: body}} />
  );
}
