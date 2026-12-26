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
export function useModuleSettings(pointer: SettingsClient | null, encoder: SettingsClient | null, deviceId?: string) {
  const [processors, setProcessors] = useState<Processor[] | null>(null);
  // The list as last read, also before the screen has drawn it (see unsavedNow).
  const latest = useRef<Processor[] | null>(null);
  const showProcessors = useCallback((list: Processor[] | null) => { latest.current = list; setProcessors(list); }, []);
  const saved = useRef('');
  const [pending, setPending] = useState<Pending[]>([]);
  const pendingRef = useRef(pending); pendingRef.current = pending;
  const [rotations, setRotations] = useState(new Map<number, Rotation[]>());
  // Detents per trigger: what the keyboard has (undefined: not read; a sensor missing: the firmware cannot change it),
  // and the changes not saved yet.
  const [clicks, setClicksRead] = useState<Map<number, number> | undefined>(undefined);
  const clicksRef = useRef(clicks); clicksRef.current = clicks;
  const [clicksPending, setClicksPending] = useState(new Map<number, number>());
  const clicksPendingRef = useRef(clicksPending); clicksPendingRef.current = clicksPending;
  const [busy, setBusy] = useState(false);
  // Trackball changes tried on the keyboard under the connection before: a keyboard that kept its power still has
  // them, so they stay listed for 「保存」 or 破棄 (the saved values are no longer known here: the keyboard does both).
  // Another keyboard has none of them: `deviceId` (the keyboard's serial) tells — one that gives none cannot be told
  // from the one before, and keeps them listed.
  const [carried, setCarried] = useState(false);
  const carriedRef = useRef(carried); carriedRef.current = carried;
  const pointerUnsavedRef = useRef(false), triedOn = useRef<string | undefined>(undefined);

  // A new connection: nothing read or changed yet. (What was only kept here, the encoders' changes, went with the old one.)
  useEffect(() => {
    const other = !!pointer && deviceId !== triedOn.current;
    if (pointer) triedOn.current = deviceId;
    setCarried(pointerUnsavedRef.current && !other);
    showProcessors(null); saved.current = ''; setPending([]); setRotations(new Map()); setClicksRead(undefined); setClicksPending(new Map());
  }, [pointer, encoder]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadPointer = useCallback(async () => {
    if (!pointer) return;
    const list = await listProcessors(pointer);
    if (!saved.current) saved.current = pointerKey(list);
    showProcessors(list);
  }, [pointer, showProcessors]);
  // One change at a time, in the order made: quick clicks must not cross (an older read-back arriving last).
  // `sent`: how many requests of them have gone to the keyboard (保存 and 破棄 tell by it that one came meanwhile).
  const queue = useRef(Promise.resolve()), sent = useRef(0);
  const send = useCallback((requests: Record<string, unknown>[]) => {
    const run = queue.current.then(async () => {
      // (Read again also when a request fails: what went through before it is on the keyboard, and is then listed.)
      try { for (const r of inMemory(requests)) { sent.current++; await pointer!.call(r); } }
      catch (e) { await loadPointer().catch(() => {}); throw e; }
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
  /** From a backup: a sensor's detents per trigger, kept until 「保存」 (`kept`: what the keyboard has; the same again is nothing to save). */
  const applyClicks = useCallback((sensor: number, value: number, kept: number) => setClicksPending(m => {
    const next = new Map(m);
    if (kept === value) next.delete(sensor); else next.set(sensor, value);
    return next;
  }), []);
  /** A turn / a sensor's detents changed here and not written yet (undefined: none), for what reads the keyboard elsewhere (a backup, the AI). */
  const pendingTurn = useCallback((sensor: number, layer: number, direction: 'cw' | 'ccw') =>
    pendingRef.current.find(x => x.sensor === sensor && x.layer === layer && x.direction === direction)?.after, []);
  const pendingClicks = useCallback((sensor: number) => clicksPendingRef.current.get(sensor), []);
  const setClicks = useCallback((sensor: number, value: number) => {
    const old = clicksOf(sensor);
    if (old === undefined || old === value) return;
    putClicks(sensor, value);
    history.record({undo: async () => putClicks(sensor, old), redo: async () => putClicks(sensor, value)});
  }, [clicksOf, putClicks]);

  const pointerUnsaved = carried || (!!processors && !!saved.current && pointerKey(processors) !== saved.current);
  pointerUnsavedRef.current = pointerUnsaved;
  /**
   * `unsaved`, once a trackball change still on its way is on the keyboard and read back — for 保存 and 破棄, which go
   * by it: pressed right after a change (the click that leaves a number box sends the number and presses the button),
   * they went by what the screen had drawn, left the trackball out and the change listed.
   */
  const unsavedNow = useCallback(async () => {
    await queue.current;
    const list = latest.current;
    return carriedRef.current || (!!list && !!saved.current && pointerKey(list) !== saved.current) || pendingRef.current.length > 0 || clicksPendingRef.current.size > 0;
  }, []);
  const labels = [
    ...(pointerUnsaved ? [t('トラックボールの設定')] : []),
    ...(pending.length ? [t`エンコーダーを回したときの動作（${pending.length} か所）`] : []),
    ...(clicksPending.size ? [t('エンコーダーの感度')] : []),
  ];

  /** Writes everything; the reason when it failed. */
  const save = useCallback(async (): Promise<string> => {
    setBusy(true);
    try {
      // What is written is what the keyboard has from then on. A turn or a sensitivity changed on its page meanwhile
      // (to another value, or back) is not dropped with the rest: it waits for the next save, compared with what was written.
      const turns = pendingRef.current;
      for (const x of turns) await writeRotation(encoder!, x.sensor, x.layer, x.direction, x.after, x.after.tapMs);
      setPending(list => {
        const same = (a: Pending, b: Pending) => a.sensor === b.sensor && a.layer === b.layer && a.direction === b.direction;
        const again = turns.flatMap(w => { const now = list.find(x => same(x, w)), want = now ? now.after : w.before; return now === w || sameTurn(want, w.after) ? [] : [{...w, before: w.after, after: want}]; });
        return [...again, ...list.filter(x => !turns.some(w => same(x, w)))];
      });
      for (const s of new Set(turns.map(x => x.sensor))) await loadTurns(s);
      const wrote = clicksPendingRef.current, had = clicksRef.current;
      for (const [sensor, value] of wrote) await writeClicks(encoder!, sensor, value);
      if (wrote.size) {
        setClicksPending(m => {
          const next = new Map(m);
          for (const [sensor, value] of wrote) { const want = m.has(sensor) ? m.get(sensor) : had?.get(sensor); if (want === undefined || want === value) next.delete(sensor); else next.set(sensor, want); }
          return next;
        });
        await loadClicks();
      }
      // A change that goes to the keyboard meanwhile is in what is read back as saved, sent before the save or after
      // it: it stays listed (as one whose saved value is not known here).
      const before = sent.current;
      if (pointer && (saved.current || carriedRef.current)) { await pointer.call({saveAllSettings: {}}); const list = await listProcessors(pointer); saved.current = pointerKey(list); showProcessors(list); }
      setCarried(sent.current !== before); // (false also on a keyboard without trackball settings: nothing of it to save there)
      history.clear();
      return '';
    } catch (e) { return (e as Error).message; } finally { setBusy(false); }
  }, [encoder, pointer, loadTurns, loadClicks, showProcessors]);
  const discard = useCallback(async () => {
    setPending([]); setClicksPending(new Map());
    // The saved values are read again: what was read before may have been the changes of the connection before.
    // (A change that goes to the keyboard meanwhile is in what is read: it stays listed, as in save.)
    const before = sent.current;
    if (pointer && (saved.current || carriedRef.current)) { await pointer.call({discardAllSettings: {}}); saved.current = ''; await loadPointer(); }
    setCarried(sent.current !== before);
    history.clear();
  }, [pointer, loadPointer]);

  return {processors, pointerUnsaved, loadPointer, setPointer, applyPointer, applyTurn, applyClicks, pendingTurn, pendingClicks, rotations, loadTurns, turnOf, setTurn, clicks, loadClicks, clicksOf, setClicks,
    unsaved: labels.length > 0, unsavedNow, labels, busy, save, discard};
}
export type ModuleSettings = ReturnType<typeof useModuleSettings>;
