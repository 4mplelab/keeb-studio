/*
 * ボールの動きを測って合わせる: from strokes rolled up/down and sideways, the turn (回す角度) that makes them level, and
 * how strongly near-vertical movements should be straightened (縦の動きをまっすぐにする).
 * Screen coordinates: x to the right, y down; a positive turn is clockwise, as in the firmware.
 */
/** One mouse movement: when (ms), and how far. */
export type Move = [t: number, x: number, y: number];
export type Axis = 'v' | 'h';
type Point = [number, number];

export const LEVELS = [0, 40, 60, 80];
/** Times to roll there and back (two strokes) on each axis. */
export const ROUNDS: Record<Axis, number> = {v: 8, h: 6};

const median = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b), m = s.length >> 1;
  return !s.length ? 0 : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const path = (d: Move[]) => { const p: Point[] = [[0, 0]]; for (const [, x, y] of d) { const [a, b] = p[p.length - 1]; p.push([a + x, b + y]); } return p; };

/** The strokes (from, to in the path), cut where the ball turns back; the ones that go mostly the other way are left out. */
export function strokesOf(d: Move[], axis: Axis): [number, number][] {
  if (d.length < 5) return [];
  const p = path(d), k = axis === 'v' ? 1 : 0, v = p.map(q => q[k]);
  const spans = v.map((x, i) => Math.abs(x - v[Math.max(0, i - 40)])).sort((a, b) => a - b);
  const least = Math.max(60, 0.25 * median(spans.slice(-Math.max(1, spans.length >> 2))));
  const turns = [0];
  let hi = 0, lo = 0, way = 0;
  for (let i = 0; i < v.length; i++) {
    if (v[i] > v[hi]) hi = i;
    if (v[i] < v[lo]) lo = i;
    if (way >= 0 && v[hi] - v[i] > least) { turns.push(hi); way = -1; lo = i; }
    else if (way <= 0 && v[i] - v[lo] > least) { turns.push(lo); way = 1; hi = i; }
  }
  turns.push(v.length - 1);
  return turns.slice(1).map((b, i): [number, number] => [turns[i], b])
    .filter(([a, b]) => Math.abs(v[b] - v[a]) > least && Math.abs(v[b] - v[a]) > Math.abs(p[b][1 - k] - p[a][1 - k]));
}

/** How many times the ball went there and back; one counts once the ball turns for the next (the last stroke is still being rolled). */
export const roundsOf = (d: Move[], axis: Axis) => Math.max(0, strokesOf(d, axis).length - 1) >> 1;

/** Each stroke's slant against the axis (degrees) and how far it bows from its straight line (% of its length). */
function shape(d: Move[], strokes: [number, number][], axis: Axis) {
  const p = path(d), k = axis === 'v' ? 1 : 0;
  return strokes.map(([a, b]) => {
    const [x0, y0] = p[a], X = p[b][0] - x0, Y = p[b][1] - y0, length = Math.hypot(X, Y) || 1, main = k ? Y : X, cross = k ? X : Y;
    let far = 0;
    for (let i = a; i <= b; i++) far = Math.max(far, Math.abs((p[i][0] - x0) * Y - (p[i][1] - y0) * X) / length);
    return {tilt: Math.atan2(cross * Math.sign(main), Math.abs(main)) * 180 / Math.PI, bow: far / length * 100};
  });
}

export const turned = (d: Move[], degrees: number): Move[] => {
  const c = Math.cos(degrees * Math.PI / 180), s = Math.sin(degrees * Math.PI / 180);
  return d.map(([t, x, y]) => [t, x * c - y * s, x * s + y * c]);
};

/** What zmk-input-processor-straighten makes of the movement (src/straighten.h, with its devicetree defaults). */
export function straightened(d: Move[], strength: number): Move[] {
  const FULL = 33, END = 58, WINDOW = 40, RESET = 200;
  let sx = 0, sy = 0, last = -Infinity;
  return d.map(([t, x, y]) => {
    const dt = t - last; last = t;
    if (dt >= RESET) sx = sy = 0; else if (dt > 0) { sx *= WINDOW / (WINDOW + dt); sy *= WINDOW / (WINDOW + dt); }
    sx += x; sy += y;
    const slope = sy ? Math.abs(sx / sy) * 100 : Infinity;
    const take = slope <= FULL ? strength : slope < END ? strength * (END - slope) / (END - FULL) : 0;
    return [t, x * (100 - take) / 100, y];
  });
}

/** How far the up/down and sideways strokes bow, in % of their length (the middle one). */
export const bowOf = (d: Move[], axis: Axis, strokes = strokesOf(d, axis)) => median(shape(d, strokes, axis).map(s => s.bow));

/** The ball goes sideways while it is rolled up and down: the sensor is turned too far for this to work out. */
export const wrongWay = (d: Move[]) => {
  const x = d.reduce((n, m) => n + Math.abs(m[1]), 0), y = d.reduce((n, m) => n + Math.abs(m[2]), 0);
  return x > 2000 && x > 1.5 * y;
};

export interface Tuned {
  /** Clockwise on the screen, to add to what the movement was measured with. */
  turn: number;
  strength: number;
  /** The up/down bow (%), as measured and as worked out with both. */
  before: number; after: number;
}

/**
 * `v` and `h` measured with the straightening off. `canStraighten` false: only the turn (the firmware has no more).
 * null: too few strokes, or too uneven to go by.
 */
export function tune(v: Move[], h: Move[], canStraighten = true): Tuned | null {
  const sv = strokesOf(v, 'v'), sh = strokesOf(h, 'h');
  if (sv.length < 6 || sh.length < 6) return null;
  const tv = shape(v, sv, 'v').map(s => s.tilt), th = shape(h, sh, 'h').map(s => s.tilt);
  const uneven = (list: number[]) => { const m = median(list); return median(list.map(x => Math.abs(x - m))) > 10; };
  if (uneven(tv) || uneven(th)) return null;
  // Anticlockwise by a: down goes to the right (+a), right goes up (−a).
  const turn = Math.round((median(tv) - median(th)) / 2) || 0;
  if (Math.abs(turn) > 30) return null;
  const level = turned(v, turn), bow = (s: number) => bowOf(straightened(level, s), 'v', sv);
  // The weakest one that brings up/down near what sideways has: the stronger, the harder a slight slant is.
  const aim = Math.min(5, Math.max(3, bowOf(h, 'h', sh) + 2.5));
  const strength = canStraighten ? LEVELS.find(s => bow(s) <= aim) ?? LEVELS[LEVELS.length - 1] : 0;
  return {turn, strength, before: bowOf(v, 'v', sv), after: bow(strength)};
}

/** The 回す角度 to set: the firmware turns first and mirrors after it, so a mirrored axis turns the other way. */
export const angleWith = (now: number, turn: number, mirrored: boolean) => {
  const a = now + (mirrored ? -turn : turn);
  return a > 180 ? a - 360 : a < -180 ? a + 360 : a;
};

/** The strokes laid over each other around the middle (0, 0), to draw. */
export const drawn = (d: Move[], axis: Axis, strokes = strokesOf(d, axis)): Point[][] => {
  const p = path(d);
  return strokes.map(([a, b]) => { const x = (p[a][0] + p[b][0]) / 2, y = (p[a][1] + p[b][1]) / 2; return p.slice(a, b + 1).map(q => [q[0] - x, q[1] - y]); });
};
