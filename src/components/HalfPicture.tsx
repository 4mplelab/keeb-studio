import {useMemo} from 'react';
import type {Key, Snapshot} from '@4mplelab/keebline';
import {KeymapView, type Tile} from './KeymapView';
import type {Decoration} from '../lib/modules-view';

/** What the keymap screen draws now: its keys, the modules in the sockets and the trackpads. */
export interface KeyboardDrawing {
  keys: Key[];
  /** The first layer's labels. */
  labels?: string[];
  hidden?: Set<number>;
  tiles?: Tile[];
  decorations?: Decoration[];
  /** Side touches: not drawn here (a picture cannot show them apart from the case). */
  outside?: Set<number>;
}

/**
 * One half as the keymap screen draws it, with the modules it has now (trackball, 4-way stick…), so the half to plug in
 * is the one that looks like it. Split at the layout's middle; one case around it.
 */
export function HalfPicture({drawing, side, className}: {drawing: KeyboardDrawing; side: 'left' | 'right'; className?: string}) {
  const view = useMemo(() => {
    const keys = drawing.keys, cx = (k: Key) => k.x + k.width / 2;
    if (!keys.length) return null;
    const xs = keys.map(cx), mid = (Math.min(...xs) + Math.max(...xs)) / 2, mine = (x: number) => (x < mid) === (side === 'left');
    const kept = keys.map((_, i) => i).filter(i => !drawing.outside?.has(i) && mine(cx(keys[i])));
    const index = new Map(kept.map((p, i) => [p, i]));
    const snapshot: Snapshot = {schemaVersion: 1, deviceName: '', layoutName: '', demo: true,
      keys: kept.map((p, i) => ({...keys[p], position: i})), layers: [{id: 0, name: '', labels: kept.map(p => drawing.labels?.[p] ?? '')}]};
    const hidden = new Set([...(drawing.hidden ?? [])].flatMap(p => (index.has(p) ? [index.get(p)!] : [])));
    const tiles = (drawing.tiles ?? []).flatMap(t => t.box ? (mine(t.box.x + t.box.width / 2) ? [{...t, disabled: false}] : [])
      : index.has(t.position) ? [{...t, position: index.get(t.position)!}] : []);
    const decorations = (drawing.decorations ?? []).filter(d => mine(d.cx));
    return {snapshot, hidden, tiles, decorations};
  }, [drawing, side]);
  if (!view) return null;
  return (
    <div className={className ?? 'pointer-events-none mx-auto w-full max-w-[260px] [--keyboard-height:110px]'}>
      <KeymapView snapshot={view.snapshot} layer={0} hidden={view.hidden} tiles={view.tiles} decorations={view.decorations} sideBySide single />
    </div>
  );
}
