import {useCallback, useEffect, useRef, useState} from 'react';
import type {Legend, Snapshot} from '@4mplelab/keebline';
import type {ZmkBehavior, ZmkBinding, ZmkEditor} from '@4mplelab/keebline-zmk';
import {t} from './i18n.ts';
import {history, type Step} from './history.ts';
import {layerNameMaxBytes, nameBytes, tooLong} from './name-limits.ts';

export type RawLayer = {id: number; name: string; bindings: ZmkBinding[]};
export interface Change {layerId: number; position: number; before: ZmkBinding; after: ZmkBinding}

const same = (a?: ZmkBinding, b?: ZmkBinding) => !!a && !!b && a.behaviorId === b.behaviorId && a.param1 === b.param1 && a.param2 === b.param2;
/** Key differences from what the keyboard had when the screen read it (or last saved). */
const keyChanges = (layers: RawLayer[], saved: RawLayer[]): Change[] => layers.flatMap(l => l.bindings.flatMap((after, position) => {
  const before = saved.find(s => s.id === l.id)?.bindings[position];
  return before && !same(before, after) ? [{layerId: l.id, position, before, after}] : [];
}));
/** Layer differences, as text for the diff list. */
const layerDiff = (layers: RawLayer[], saved: RawLayer[]): string[] => [
  ...layers.filter(l => !saved.some(s => s.id === l.id)).map(l => t`レイヤーを追加：${l.name || t`（名前なし・ID ${l.id}）`}`),
  ...saved.filter(s => !layers.some(l => l.id === s.id)).map(s => t`レイヤーを削除：${s.name}`),
  ...layers.flatMap(l => { const s = saved.find(x => x.id === l.id); return s && s.name !== l.name ? [t`名前を変更：${s.name} → ${l.name}`] : []; }),
  ...(saved.filter(s => layers.some(l => l.id === s.id)).map(s => s.id).join() !== layers.filter(l => saved.some(s => s.id === l.id)).map(l => l.id).join() ? [t('レイヤーの順番を変更')] : []),
];

/**
 * Keymap editing for one connection. Every change is written to the keyboard at once (so it can be
 * tried there); save() keeps them over power-off. Each change is a step in the app's undo history (lib/history.ts).
 * `generation` counts snapshots received from the keyboard; local edits do not change it.
 */
export function useEditor(open: (() => ZmkEditor) | null, generation: number, snapshot: Snapshot | null, setSnapshot: (s: Snapshot) => void, reload: () => Promise<void>) {
  const [editor, setEditor] = useState<ZmkEditor | null>(null);
  const [behaviors, setBehaviors] = useState<ZmkBehavior[]>([]);
  const [layers, setLayersState] = useState<RawLayer[]>([]);
  const [saved, setSavedState] = useState<RawLayer[]>([]);
  /** maxLayers: in use + free. ZMK's availableLayers is the free count when read, not the total. */
  const [limits, setLimits] = useState({maxLayers: 0, maxLayerNameBytes: 0});
  const [dirtyAtLoad, setDirtyState] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Queued writes read the latest state through refs, not the render they were queued in.
  const snap = useRef(snapshot); snap.current = snapshot;
  const layersRef = useRef(layers), savedRef = useRef(saved), dirtyRef = useRef(dirtyAtLoad);
  const setLayers = (next: RawLayer[]) => { layersRef.current = next; setLayersState(next); };
  const setSaved = (next: RawLayer[]) => { savedRef.current = next; setSavedState(next); };
  const setDirtyAtLoad = (next: boolean) => { dirtyRef.current = next; setDirtyState(next); };
  const show = (next: Snapshot) => { snap.current = next; setSnapshot(next); };
  const queue = useRef<Promise<void>>(Promise.resolve());
  // The name each layer had before it was renamed here (by layer id), on the keyboard with the serial `renamedOn`.
  // The keyboard keeps no account of a tried name: it does not count it as unsaved, reads it back as the layer's
  // name, and its own discard puts back only the names it once saved — one changed for the first time stays as
  // tried until the keyboard restarts. So these notes say which names still wait for 「キーボードに保存」 when the
  // keymap is read again (after unlocking, or connecting again to a keyboard that kept its power), and 破棄 puts
  // them back itself.
  const renamed = useRef(new Map<number, string>()), renamedOn = useRef<string | undefined>(undefined);
  // The keymap is read here after every snapshot (below), which takes seconds over Bluetooth: until it is, this
  // screen still has the keymap of before. 破棄 waits for the read that follows its reload (`readAgain`).
  const read = useRef({count: 0, waiting: [] as (() => void)[]});
  const wasRead = () => { read.current.count++; for (const done of read.current.waiting.splice(0)) done(); };

  useEffect(() => {
    // Not read (locked, or read again after an unlock, which takes seconds over Bluetooth): no step is left for
    // 元に戻す. One taken back then was written to the keyboard behind that reading, and the screen kept the key of
    // before.
    if (!open || !snapshot || snapshot.demo) { setEditor(null); setLayers([]); setSaved([]); history.clear(); wasRead(); return; }
    let live = true;
    (async () => {
      try {
        const e = open(); // Throws if the connection closed in the meantime.
        const [list, map, unsaved, lim] = await Promise.all([e.listBehaviors(), e.keymap(), e.hasUnsavedChanges(), e.layerLimits()]);
        if (!live) return;
        // (see `renamed`) Another keyboard, or one that does not say which it is, starts without notes. A layer
        // with another name than the noted one has a name that is not saved yet.
        const was = renamed.current;
        if (!snapshot.deviceId || snapshot.deviceId !== renamedOn.current) was.clear();
        renamedOn.current = snapshot.deviceId;
        const before = map.layers.map(l => (was.has(l.id) && was.get(l.id) !== l.name ? {...l, name: was.get(l.id)!} : l));
        setEditor(e); setBehaviors(list); setLayers(map.layers); setSaved(before); setLimits({maxLayers: map.layers.length + lim.availableLayers, maxLayerNameBytes: layerNameMaxBytes(lim.maxLayerNameLength)});
        setDirtyAtLoad(unsaved); setError('');
        history.clear();
      } catch (err) { if (live) { setEditor(null); setError((err as Error).message); } }
      finally { if (live) wasRead(); }
    })();
    return () => { live = false; };
  }, [open, generation]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Resolves once the keymap has been read after `count` reads (or after a while, when no snapshot came to read). */
  const readAgain = (count: number) => new Promise<void>(done => {
    if (read.current.count !== count) { done(); return; }
    const timer = setTimeout(done, 15_000);
    read.current.waiting.push(() => { clearTimeout(timer); done(); });
  });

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
  // Undo and redo go through the same queue as the edits. One whose turn comes after the steps were cleared (保存, 破棄
  // or a reading came first) is not carried out: it was a step of the keymap before — a removed layer taken back
  // after 破棄 had put it back was in the keyboard's keymap twice (ZMK puts a layer in without asking whether it is).
  const record = (step: Step) => {
    const queued = (work: () => Promise<unknown>) => () => { const at = history.cleared; return run(async () => { if (at === history.cleared) await work(); }); };
    history.record({undo: queued(step.undo), redo: queued(step.redo)});
  };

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
  const doRename = async (id: number, name: string) => {
    // Not sent: the keyboard answers an empty name as done and keeps the one it has (also for 元に戻す to no name).
    if (!name) throw Error(t('レイヤーの名前は空にできません（キーボードが、空の名前を受け取りません）'));
    // (see `renamed`) Noted before the request: one with no answer may have arrived.
    if (!renamed.current.has(id)) renamed.current.set(id, layersRef.current.find(l => l.id === id)?.name ?? '');
    await editor!.renameLayer(id, name); named(id, name);
  };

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
    // A longer name is not sent: the keyboard would not answer it at all (lib/name-limits).
    if (limits.maxLayerNameBytes && nameBytes(name) > limits.maxLayerNameBytes) throw Error(tooLong(limits.maxLayerNameBytes));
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
    if (!editor) return;
    await editor.save(); renamed.current.clear(); setDirtyAtLoad(false); setSaved(layersRef.current); history.clear();
  });

  const changes = keyChanges(layers, saved), layerChanges = layerDiff(layers, saved);
  /**
   * `unsaved`, once the changes still on their way are on the keyboard — for 保存 and 破棄, which go by it
   * (lib/unsaved): coming while a key changed on its page was on its way, they left the keymap out. By the refs, so
   * that the keymap saved a step before (with the modules) is not saved again.
   */
  const unsavedNow = async () => {
    await queue.current;
    return dirtyRef.current || keyChanges(layersRef.current, savedRef.current).length > 0 || layerDiff(layersRef.current, savedRef.current).length > 0;
  };

  /** Only the changed keys are put back on screen; a full re-read if layers changed or the keyboard had changes this screen did not make. */
  const discard = () => run(async () => {
    if (!editor) return;
    // (see `renamed`) A layer out of the keymap now is named by its id. One that had no name keeps the new one: the
    // keyboard does not take a name away.
    let put = false;
    for (const [id, name] of renamed.current) {
      if (name && layersRef.current.find(l => l.id === id)?.name !== name) { put = true; await editor.renameLayer(id, name).catch(() => {}); }
    }
    await editor.discard(); renamed.current.clear(); history.clear();
    // What is put back is told by the keymap as it is now (the refs, as every queued write), not as drawn when 破棄
    // was asked: a key changed on its page while this waited kept its new label on the drawing, with the keyboard
    // back at the old key and nothing listed.
    const was = savedRef.current, reverted = keyChanges(layersRef.current, was);
    // (Done only when the keymap read that follows is in: asked right after, the list is the keyboard's again.)
    if (put || dirtyRef.current || layerDiff(layersRef.current, was).length) { const count = read.current.count; await reload(); await readAgain(count); return; }
    const s = snap.current;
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
    setLayers(was); setDirtyAtLoad(false);
  });

  return {
    ready: !!editor, behaviors, layers, busy, error, changes, layerChanges, limits,
    // What differs from the saved keymap, not whether anything was touched: changing a key and changing it back
    // is nothing to save. (Changes the keyboard already had when read are not visible here, so they count.)
    unsaved: dirtyAtLoad || changes.length > 0 || layerChanges.length > 0, unsavedNow,
    /** The keyboard said it had unsaved changes when the keymap was read: changes this screen cannot list. */
    fromKeyboard: dirtyAtLoad,
    apply, applyMany, save, discard, addLayer, removeLayer, moveLayer, renameLayer,
    describe: (b: ZmkBinding) => editor!.describe(b),
    bindingAt: (layerId: number, position: number) => layers.find(l => l.id === layerId)?.bindings[position],
  };
}
