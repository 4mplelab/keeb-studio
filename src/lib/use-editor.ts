import {useCallback, useEffect, useRef, useState} from 'react';
import type {Legend, Snapshot} from '@4mplelab/keebline';
import type {ZmkBehavior, ZmkBinding, ZmkEditor} from '@4mplelab/keebline-zmk';
import {t} from './i18n.ts';
import {history, type Step} from './history.ts';

export type RawLayer = {id: number; name: string; bindings: ZmkBinding[]};
export interface Change {layerId: number; position: number; before: ZmkBinding; after: ZmkBinding}

const same = (a?: ZmkBinding, b?: ZmkBinding) => !!a && !!b && a.behaviorId === b.behaviorId && a.param1 === b.param1 && a.param2 === b.param2;

/**
 * Keymap editing for one connection. Every change is written to the keyboard at once (so it can be
 * tried there); save() keeps them over power-off. Each change is a step in the app's undo history (lib/history.ts).
 * `generation` counts snapshots received from the keyboard; local edits do not change it.
 */
export function useEditor(open: (() => ZmkEditor) | null, generation: number, snapshot: Snapshot | null, setSnapshot: (s: Snapshot) => void, reload: () => Promise<void>) {
  const [editor, setEditor] = useState<ZmkEditor | null>(null);
  const [behaviors, setBehaviors] = useState<ZmkBehavior[]>([]);
  const [layers, setLayersState] = useState<RawLayer[]>([]);
  const [saved, setSaved] = useState<RawLayer[]>([]);
  /** maxLayers: in use + free. ZMK's availableLayers is the free count when read, not the total. */
  const [limits, setLimits] = useState({maxLayers: 0, maxLayerNameLength: 0});
  const [dirtyAtLoad, setDirtyAtLoad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Queued writes read the latest state through refs, not the render they were queued in.
  const snap = useRef(snapshot); snap.current = snapshot;
  const layersRef = useRef(layers);
  const setLayers = (next: RawLayer[]) => { layersRef.current = next; setLayersState(next); };
  const show = (next: Snapshot) => { snap.current = next; setSnapshot(next); };
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (!open || !snapshot || snapshot.demo) { setEditor(null); setLayers([]); setSaved([]); return; }
    let live = true;
    (async () => {
      try {
        const e = open(); // Throws if the connection closed in the meantime.
        const [list, map, unsaved, lim] = await Promise.all([e.listBehaviors(), e.keymap(), e.hasUnsavedChanges(), e.layerLimits()]);
        if (!live) return;
        setEditor(e); setBehaviors(list); setLayers(map.layers); setSaved(map.layers); setLimits({maxLayers: map.layers.length + lim.availableLayers, maxLayerNameLength: lim.maxLayerNameLength});
        setDirtyAtLoad(unsaved); setError('');
        history.clear();
      } catch (err) { if (live) { setEditor(null); setError((err as Error).message); } }
    })();
    return () => { live = false; };
  }, [open, generation]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Writes run one at a time, in order (quick key presses queue up). */
  /** Resolves true when the task succeeded (its error is shown otherwise). */
  const run = useCallback((task: () => Promise<void>) => {
    const next = queue.current.then(async () => {
      setBusy(true); setError('');
      try { await task(); return true; } catch (err) { setError((err as Error).message); return false; } finally { setBusy(false); }
    });
    queue.current = next.then(() => undefined);
    return next;
  }, []);
  // Undo and redo go through the same queue as the edits.
  const record = (step: Step) => history.record({undo: () => run(step.undo as () => Promise<void>), redo: () => run(step.redo as () => Promise<void>)});

  const shownLayer = async (l: RawLayer) => {
    const described = await Promise.all(l.bindings.map(b => editor!.describe(b)));
    return {id: l.id, name: l.name, labels: described.map(d => d.label), legends: described.map(d => d.legend as Legend)};
  };

  const write = async (layerId: number, position: number, binding: ZmkBinding) => {
    if (!editor || !snap.current) return;
    await editor.setBinding(layerId, position, binding);
    const {label, legend} = await editor.describe(binding);
    setLayers(layersRef.current.map(l => l.id === layerId ? {...l, bindings: l.bindings.map((b, i) => i === position ? binding : b)} : l));
    const now = snap.current;
    show({...now, layers: now.layers.map(l => l.id !== layerId ? l : {
      ...l, labels: l.labels.map((t, p) => p === position ? label : t),
      ...(l.legends ? {legends: l.legends.map((g, p) => p === position ? legend : g)} : {}),
    })});
  };

  // -- layers: the keyboard answers each operation; the screen follows without re-reading everything.
  const insertLayer = async (index: number, raw: RawLayer) => {
    const l = await shownLayer(raw), s = snap.current!;
    const ls = [...layersRef.current]; ls.splice(index, 0, raw); setLayers(ls);
    const shownLayers = [...s.layers]; shownLayers.splice(index, 0, l); show({...s, layers: shownLayers});
  };
  const dropLayer = (index: number) => {
    const s = snap.current!;
    setLayers(layersRef.current.filter((_, i) => i !== index));
    show({...s, layers: s.layers.filter((_, i) => i !== index)});
  };
  const reorder = (ids: number[]) => {
    const s = snap.current!;
    setLayers(ids.map(id => layersRef.current.find(l => l.id === id)!).filter(Boolean));
    show({...s, layers: ids.map(id => s.layers.find(l => l.id === id)!).filter(Boolean)});
  };
  const named = (id: number, name: string) => {
    const s = snap.current!;
    setLayers(layersRef.current.map(l => l.id === id ? {...l, name} : l));
    show({...s, layers: s.layers.map(l => l.id === id ? {...l, name} : l)});
  };
  const doRemove = async (index: number) => { await editor!.removeLayer(index); dropLayer(index); };
  const doRestore = async (id: number, index: number) => { await insertLayer(index, await editor!.restoreLayer(id, index)); };
  const doMove = async (from: number, to: number) => { reorder(await editor!.moveLayer(from, to)); };
  const doRename = async (id: number, name: string) => { await editor!.renameLayer(id, name); named(id, name); };

  /** Resolves to the new layer (null when it could not be added: no room, or an error shown). */
  const addLayer = () => {
    let made: RawLayer | null = null;
    return run(async () => {
      if (!editor) return;
      const {index, layer} = await editor.addLayer();
      await insertLayer(index, layer);
      made = layer;
      record({undo: () => doRemove(index), redo: () => doRestore(layer.id, index)});
    }).then(() => made as RawLayer | null);
  };
  const removeLayer = (index: number) => run(async () => {
    const id = layersRef.current[index]?.id;
    if (id === undefined) return;
    await doRemove(index);
    record({undo: () => doRestore(id, index), redo: () => doRemove(index)});
  });
  const moveLayer = (from: number, to: number) => {
    // On the screen at once: the keyboard answers a move with the whole keymap, which takes seconds over Bluetooth.
    // Its answer then sets the order; if it fails, the order goes back.
    const before = layersRef.current.map(l => l.id), ids = [...before], [moved] = ids.splice(from, 1);
    if (moved === undefined) return run(async () => {});
    ids.splice(to, 0, moved); reorder(ids);
    return run(async () => {
      try { await doMove(from, to); } catch (e) { reorder(before); throw e; }
      record({undo: () => doMove(to, from), redo: () => doMove(from, to)});
    });
  };
  const renameLayer = (id: number, name: string) => run(async () => {
    const before = layersRef.current.find(l => l.id === id)?.name ?? '';
    if (before === name) return;
    await doRename(id, name);
    record({undo: () => doRename(id, before), redo: () => doRename(id, name)});
  });

  const apply = (layerId: number, position: number, binding: ZmkBinding) => run(async () => {
    const before = layersRef.current.find(l => l.id === layerId)?.bindings[position];
    if (!before || same(before, binding)) return;
    await write(layerId, position, binding);
    record({undo: () => write(layerId, position, before), redo: () => write(layerId, position, binding)});
  });
  /** Several keys as one step (one undo), e.g. the socket keys after a module change. */
  const applyMany = (writes: {layerId: number; position: number; binding: ZmkBinding}[]) => run(async () => {
    const befores = writes.map(w => layersRef.current.find(l => l.id === w.layerId)?.bindings[w.position]);
    const todo = writes.filter((w, i) => befores[i] && !same(befores[i], w.binding));
    if (!todo.length) return;
    const back = todo.map(w => ({...w, binding: layersRef.current.find(l => l.id === w.layerId)!.bindings[w.position]}));
    for (const w of todo) await write(w.layerId, w.position, w.binding);
    record({undo: async () => { for (const w of back) await write(w.layerId, w.position, w.binding); }, redo: async () => { for (const w of todo) await write(w.layerId, w.position, w.binding); }});
  });
  const save = () => run(async () => {
    await editor?.save(); setDirtyAtLoad(false); setSaved(layersRef.current); history.clear();
  });

  /** Key differences from what the keyboard had when this screen read it (or last saved). */
  const changes: Change[] = layers.flatMap(l => l.bindings.flatMap((after, position) => {
    const before = saved.find(s => s.id === l.id)?.bindings[position];
    return before && !same(before, after) ? [{layerId: l.id, position, before, after}] : [];
  }));
  /** Layer differences, as text for the diff list. */
  const layerChanges: string[] = [
    ...layers.filter(l => !saved.some(s => s.id === l.id)).map(l => t`レイヤーを追加：${l.name || t`（名前なし・ID ${l.id}）`}`),
    ...saved.filter(s => !layers.some(l => l.id === s.id)).map(s => t`レイヤーを削除：${s.name}`),
    ...layers.flatMap(l => { const s = saved.find(x => x.id === l.id); return s && s.name !== l.name ? [t`名前を変更：${s.name} → ${l.name}`] : []; }),
    ...(saved.filter(s => layers.some(l => l.id === s.id)).map(s => s.id).join() !== layers.filter(l => saved.some(s => s.id === l.id)).map(l => l.id).join() ? [t('レイヤーの順番を変更')] : []),
  ];

  /** Only the changed keys are put back on screen; a full re-read if layers changed or the keyboard had changes this screen did not make. */
  const discard = () => run(async () => {
    if (!editor) return;
    await editor.discard(); history.clear();
    if (dirtyAtLoad || layerChanges.length) { await reload(); return; }
    const reverted = changes, s = snap.current;
    if (s) {
      const legends = await Promise.all(reverted.map(c => editor.describe(c.before)));
      show({...s, layers: s.layers.map(l => {
        const mine = reverted.map((c, i) => [c, legends[i]] as const).filter(([c]) => c.layerId === l.id);
        if (!mine.length) return l;
        const labels = [...l.labels], g = l.legends ? [...l.legends] : undefined;
        for (const [c, d] of mine) { labels[c.position] = d.label; if (g) g[c.position] = d.legend; }
        return {...l, labels, ...(g ? {legends: g} : {})};
      })});
    }
    setLayers(saved); setDirtyAtLoad(false);
  });

  return {
    ready: !!editor, behaviors, layers, busy, error, changes, layerChanges, limits,
    // What differs from the saved keymap, not whether anything was touched: changing a key and changing it back
    // is nothing to save. (Changes the keyboard already had when read are not visible here, so they count.)
    unsaved: dirtyAtLoad || changes.length > 0 || layerChanges.length > 0,
    /** The keyboard said it had unsaved changes when the keymap was read: changes this screen cannot list. */
    fromKeyboard: dirtyAtLoad,
    apply, applyMany, save, discard, addLayer, removeLayer, moveLayer, renameLayer,
    describe: (b: ZmkBinding) => editor!.describe(b),
    bindingAt: (layerId: number, position: number) => layers.find(l => l.id === layerId)?.bindings[position],
  };
}
