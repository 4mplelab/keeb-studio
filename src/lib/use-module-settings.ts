import {useCallback, useEffect, useRef, useState} from 'react';
import type {SettingsClient, ZmkBinding} from '@4mplelab/keebline-zmk';
import {readClicks, readRotations, writeClicks, writeRotation, type Rotation} from './encoder';
import {listProcessors, type Processor} from './pointer';
import {history} from './history.ts';
import {t} from './i18n';

/** WRITE_MODE_MEMORY: the live value and the saved value in RAM; saveAllSettings writes them to flash. */
const MEMORY = 1;

export type Turn = ZmkBinding & {tapMs: number};
type Pending = {sensor: number; layer: number; direction: 'cw' | 'ccw'; before: Turn; after: Turn};

const sameTurn = (a: Turn, b: Turn) => a.behaviorId === b.behaviorId && a.param1 === b.param1 && a.param2 === b.param2 && a.tapMs === b.tapMs;
/** The fields this app changes, to compare with what was saved. */
const pointerKey = (list: Processor[]) => JSON.stringify(list.map(p => [p.scaleMultiplier, p.scaleDivisor, p.activeLayers, p.xInvert, p.yInvert,
  p.axisSnapMode, p.tempLayerEnabled, p.tempLayerLayer, p.tempLayerActivationDelayMs, p.tempLayerDeactivationDelayMs, p.rotationDegrees ?? 0, !!p.xySwapEnabled]));

/** Requests that set every field this app changes back to `p` (an undo). */
const restore = (p: Processor) => [
  {setScaleMultiplier: {id: p.id, value: p.scaleMultiplier}}, {setScaleDivisor: {id: p.id, value: p.scaleDivisor}},
  {setActiveLayers: {id: p.id, layers: p.activeLayers}}, {setXInvert: {id: p.id, invert: p.xInvert}}, {setYInvert: {id: p.id, invert: p.yInvert}},
  {setAxisSnapMode: {id: p.id, mode: p.axisSnapMode}}, {setTempLayerEnabled: {id: p.id, enabled: p.tempLayerEnabled}},
  {setTempLayerLayer: {id: p.id, layer: p.tempLayerLayer}}, {setTempLayerActivationDelay: {id: p.id, activationDelayMs: p.tempLayerActivationDelayMs}},
  {setTempLayerDeactivationDelay: {id: p.id, deactivationDelayMs: p.tempLayerDeactivationDelayMs}},
  {setRotation: {id: p.id, value: p.rotationDegrees ?? 0}}, {setXySwapEnabled: {id: p.id, enabled: !!p.xySwapEnabled}},
];
/** Each request in WRITE_MODE_MEMORY: tried on the keyboard at once, kept over power-off only after 「保存」. */
const inMemory = (requests: Record<string, unknown>[]) => requests.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, {...(v as object), writeMode: MEMORY}])));

/**
 * The module settings (trackball pointer, encoder turns) wait for the header's 「保存」 like the keymap.
 * - Trackball: each change is written in memory (it works at once); saving writes them to flash, discarding reloads.
 * - Encoder turns: the firmware saves each write, so the changes are kept here and written on 「保存」.
 * Every change is a step of 元に戻す・やり直す.
 */
export function useModuleSettings(pointer: SettingsClient | null, encoder: SettingsClient | null) {
  const [processors, setProcessors] = useState<Processor[] | null>(null);
  const saved = useRef('');
  const [pending, setPending] = useState<Pending[]>([]);
  const pendingRef = useRef(pending); pendingRef.current = pending;
  const [rotations, setRotations] = useState(new Map<number, Rotation[]>());
  // Detents per trigger: what the keyboard has (undefined: not read; a sensor missing: the firmware cannot change it),
  // and the changes not saved yet.
  const [clicks, setClicksRead] = useState<Map<number, number> | undefined>(undefined);
  const [clicksPending, setClicksPending] = useState(new Map<number, number>());
  const clicksPendingRef = useRef(clicksPending); clicksPendingRef.current = clicksPending;
  const [busy, setBusy] = useState(false);

  // A new connection: nothing read or changed yet.
  useEffect(() => { setProcessors(null); saved.current = ''; setPending([]); setRotations(new Map()); setClicksRead(undefined); setClicksPending(new Map()); }, [pointer, encoder]);

  const loadPointer = useCallback(async () => {
    if (!pointer) return;
    const list = await listProcessors(pointer);
    if (!saved.current) saved.current = pointerKey(list);
    setProcessors(list);
  }, [pointer]);
  // One change at a time, in the order made: quick clicks must not cross (an older read-back arriving last).
  const queue = useRef(Promise.resolve());
  const send = useCallback((requests: Record<string, unknown>[]) => {
    const run = queue.current.then(async () => {
      for (const r of inMemory(requests)) await pointer!.call(r);
      await loadPointer();
    });
    queue.current = run.catch(() => {});
    return run;
  }, [pointer, loadPointer]);
  /** A trackball change: `requests` from pointerSetters, `before` the processor as it was. */
  const setPointer = useCallback(async (requests: Record<string, unknown>[], before: Processor) => {
    await send(requests);
    history.record({undo: () => send(restore(before)), redo: () => send(requests)});
  }, [send]);

  const loadTurns = useCallback(async (sensor: number) => {
    if (!encoder) return;
    const list = await readRotations(encoder, sensor);
    setRotations(m => new Map(m).set(sensor, list));
  }, [encoder]);
  /** The turn on a layer: the unsaved one if there is, else the keyboard's. */
  const turnOf = useCallback((sensor: number, layer: number, direction: 'cw' | 'ccw'): Turn | undefined =>
    pending.find(x => x.sensor === sensor && x.layer === layer && x.direction === direction)?.after
      ?? rotations.get(sensor)?.find(r => r.layer === layer)?.[direction], [pending, rotations]);
  const putTurn = useCallback((sensor: number, layer: number, direction: 'cw' | 'ccw', after: Turn) => {
    setPending(list => {
      const same = (x: Pending) => x.sensor === sensor && x.layer === layer && x.direction === direction;
      const before = list.find(same)?.before ?? rotations.get(sensor)?.find(r => r.layer === layer)?.[direction] ?? {behaviorId: 0, param1: 0, param2: 0, tapMs: 0};
      const rest = list.filter(x => !same(x));
      // Changed back to what is on the keyboard: nothing to save.
      return sameTurn(before, after) ? rest : [...rest, {sensor, layer, direction, before, after}];
    });
  }, [rotations]);
  const setTurn = useCallback((sensor: number, layer: number, direction: 'cw' | 'ccw', binding: ZmkBinding, tapMs: number) => {
    const old = turnOf(sensor, layer, direction) ?? {behaviorId: 0, param1: 0, param2: 0, tapMs: 0};
    const next = {behaviorId: binding.behaviorId, param1: binding.param1, param2: binding.param2, tapMs};
    putTurn(sensor, layer, direction, next);
    history.record({undo: async () => putTurn(sensor, layer, direction, old), redo: async () => putTurn(sensor, layer, direction, next)});
  }, [turnOf, putTurn]);

  /** From a backup: trackball settings in memory (the saved ones are read first, so 「保存」 knows there are changes). */
  const applyPointer = useCallback(async (requests: Record<string, unknown>[]) => {
    if (!saved.current) await loadPointer();
    await send(requests);
  }, [send, loadPointer]);
  /** From a backup: an encoder turn, kept until 「保存」 (compared with what the keyboard has). */
  const applyTurn = useCallback(async (sensor: number, layer: number, direction: 'cw' | 'ccw', binding: ZmkBinding, tapMs: number) => {
    const list = rotations.get(sensor) ?? await readRotations(encoder!, sensor);
    if (!rotations.has(sensor)) setRotations(m => new Map(m).set(sensor, list));
    const after = {behaviorId: binding.behaviorId, param1: binding.param1, param2: binding.param2, tapMs};
    const kept = list.find(r => r.layer === layer)?.[direction] ?? {behaviorId: 0, param1: 0, param2: 0, tapMs: 0};
    setPending(all => {
      const same = (x: Pending) => x.sensor === sensor && x.layer === layer && x.direction === direction;
      const before = all.find(same)?.before ?? kept, rest = all.filter(x => !same(x));
      return sameTurn(before, after) ? rest : [...rest, {sensor, layer, direction, before, after}];
    });
  }, [rotations, encoder]);

  const loadClicks = useCallback(async () => { if (encoder) setClicksRead(await readClicks(encoder)); }, [encoder]);
  /** A sensor's detents per trigger: the unsaved one if there is, else the keyboard's (undefined: cannot be changed). */
  const clicksOf = useCallback((sensor: number) => clicksPending.get(sensor) ?? clicks?.get(sensor), [clicks, clicksPending]);
  const putClicks = useCallback((sensor: number, value: number) => setClicksPending(m => {
    const next = new Map(m);
    if (clicks?.get(sensor) === value) next.delete(sensor); else next.set(sensor, value);
    return next;
  }), [clicks]);
  const setClicks = useCallback((sensor: number, value: number) => {
    const old = clicksOf(sensor);
    if (old === undefined || old === value) return;
    putClicks(sensor, value);
    history.record({undo: async () => putClicks(sensor, old), redo: async () => putClicks(sensor, value)});
  }, [clicksOf, putClicks]);

  const pointerUnsaved = !!processors && !!saved.current && pointerKey(processors) !== saved.current;
  const labels = [
    ...(pointerUnsaved ? [t('トラックボールの設定')] : []),
    ...(pending.length ? [t`エンコーダーを回したときの動作（${pending.length} か所）`] : []),
    ...(clicksPending.size ? [t('エンコーダーの感度')] : []),
  ];

  /** Writes everything; the reason when it failed. */
  const save = useCallback(async (): Promise<string> => {
    setBusy(true);
    try {
      for (const x of pendingRef.current) await writeRotation(encoder!, x.sensor, x.layer, x.direction, x.after, x.after.tapMs);
      const sensors = [...new Set(pendingRef.current.map(x => x.sensor))];
      setPending([]);
      for (const s of sensors) await loadTurns(s);
      for (const [sensor, value] of clicksPendingRef.current) await writeClicks(encoder!, sensor, value);
      if (clicksPendingRef.current.size) { setClicksPending(new Map()); await loadClicks(); }
      if (pointer && saved.current) { await pointer.call({saveAllSettings: {}}); const list = await listProcessors(pointer); saved.current = pointerKey(list); setProcessors(list); }
      history.clear();
      return '';
    } catch (e) { return (e as Error).message; } finally { setBusy(false); }
  }, [encoder, pointer, loadTurns, loadClicks]);
  const discard = useCallback(async () => {
    setPending([]); setClicksPending(new Map());
    if (pointer && saved.current) { await pointer.call({discardAllSettings: {}}); await loadPointer(); }
    history.clear();
  }, [pointer, loadPointer]);

  return {processors, loadPointer, setPointer, applyPointer, applyTurn, rotations, loadTurns, turnOf, setTurn, clicks, loadClicks, clicksOf, setClicks, stageClicks: putClicks,
    unsaved: labels.length > 0, labels, busy, save, discard};
}
export type ModuleSettings = ReturnType<typeof useModuleSettings>;
