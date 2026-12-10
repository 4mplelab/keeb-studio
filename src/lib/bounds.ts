import type {Key} from '@4mplelab/keebline';

/** Box around the keys, including rotation, with a margin. */
export function bounds(keys: Key[], margin = 15) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const key of keys) {
    const a = key.r / 100 * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    for (const [x, y] of [[key.x, key.y], [key.x + key.width, key.y], [key.x, key.y + key.height], [key.x + key.width, key.y + key.height]]) {
      const xx = key.rx + (x - key.rx) * c - (y - key.ry) * s, yy = key.ry + (x - key.rx) * s + (y - key.ry) * c;
      left = Math.min(left, xx); top = Math.min(top, yy); right = Math.max(right, xx); bottom = Math.max(bottom, yy);
    }
  }
  return {x: left - margin, y: top - margin, width: right - left + 2 * margin, height: bottom - top + 2 * margin};
}
