import {useEffect, useMemo, useRef, useState} from 'react';
import type {ZeroShift} from '@4mplelab/keebline-zmk';
import type {KeyboardDefinition} from './definitions';
import {typeOfMode, type SocketState} from './modules-view';

type Side = {saved: number[]; active: number[]};
type Half = 'left' | 'right';

/**
 * The central waited for the peripheral's answer and got none (ETIMEDOUT, the firmware's zeroshift_relay_wait): the
 * peripheral is off or not connected. keebline gives the firmware's status only in the message.
 */
export const noAnswer = (e: unknown) => /（-116）$/.test((e as Error)?.message ?? '');
/** Between two readings while the peripheral does not answer. Each keeps the keyboard's other requests waiting for 2 s. */
export const RETRY_MS = 5000;

/**
 * The modules fitted in each socket, read from ZeroShift when the keyboard is ready (unlocked). The central answers for
 * itself; the peripheral's come through it, so with the peripheral off only its sockets are not known (`missing`).
 * `watch`: read again by itself until the peripheral answers (the モジュール page is open: elsewhere the wait of each
 * reading would hold up what is being changed).
 */
export function useModules(open: (() => ZeroShift | null) | null, generation: number, definition: KeyboardDefinition | undefined, watch = false) {
  const [state, setState] = useState<{left?: Side; right?: Side; missing?: Half} | null>(null);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  // A refresh (round) keeps what is shown until the new reading arrives; a new keyboard or connection clears it.
  const source = useRef<unknown[]>([]);
  // The reading under way: only its answer is taken. (One begun before a save tells of before it.)
  const reading = useRef(0);
  useEffect(() => {
    const now = [open, generation, definition];
    if (now.some((x, i) => x !== source.current[i])) { setState(null); source.current = now; }
    setError('');
    if (!open || !definition?.slots.length) return;
    const mine = ++reading.current;
    (async () => {
      try {
        const z = open();
        if (!z) return;
        const {central} = await z.describe(), peripheral = central === 'left' ? 'right' : 'left';
        const own = await z.read(central);
        const other = await z.read(peripheral).catch(e => { if (noAnswer(e)) return null; throw e; });
        // (Without an answer, what the peripheral last told stays: it may only be off for the swap.)
        if (mine === reading.current) setState(s => ({...s, [central]: own, ...(other ? {[peripheral]: other, missing: undefined} : {missing: peripheral})}));
      } catch (e) { if (mine === reading.current) setError((e as Error).message); }
    })();
    return () => { reading.current++; };
  }, [open, generation, definition, round]);
  // After each reading without its answer, the next one (`state` is a new object after each).
  useEffect(() => {
    if (!watch || !state?.missing) return;
    const timer = setInterval(() => { if (document.visibilityState === 'visible') setRound(r => r + 1); }, RETRY_MS);
    return () => clearInterval(timer);
  }, [watch, state]);
  const sockets: SocketState[] = useMemo(() => (definition?.slots ?? []).map(slot => {
    const side = state?.[slot.half];
    return {slot, type: side ? typeOfMode(definition, side.active[slot.zeroshift.slot]) : null, savedType: side ? typeOfMode(definition, side.saved[slot.zeroshift.slot]) : null, missing: state?.missing === slot.half};
  }), [state, definition]);
  return {sockets, known: !!state, error, refresh: () => setRound(r => r + 1),
    /**
     * A half's answer to a save: its modules from here on, without waiting for a reading (which takes a moment, or
     * fails). A reading under way was begun before the save, so it is not taken: the sockets are read again.
     */
    written: (half: 'left' | 'right', side: Side) => { reading.current++; setState(s => s && {...s, [half]: side}); setRound(r => r + 1); }};
}
