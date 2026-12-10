import {useEffect, useMemo, useRef, useState} from 'react';
import type {ZeroShift} from '@4mplelab/keebline-zmk';
import type {KeyboardDefinition} from './definitions';
import {typeOfMode, type SocketState} from './modules-view';

type Side = {saved: number[]; active: number[]};

/** The modules fitted in each socket, read from ZeroShift when the keyboard is ready (unlocked). */
export function useModules(open: (() => ZeroShift | null) | null, generation: number, definition: KeyboardDefinition | undefined) {
  const [state, setState] = useState<{left?: Side; right?: Side} | null>(null);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  // A refresh (round) keeps what is shown until the new reading arrives; a new keyboard or connection clears it.
  const source = useRef<unknown[]>([]);
  useEffect(() => {
    const now = [open, generation, definition];
    if (now.some((x, i) => x !== source.current[i])) { setState(null); source.current = now; }
    setError('');
    if (!open || !definition?.slots.length) return;
    let live = true;
    (async () => {
      try {
        const z = open();
        if (!z) return;
        const left = await z.read('left');
        const right = await z.read('right');
        if (live) setState({left, right});
      } catch (e) { if (live) setError((e as Error).message); }
    })();
    return () => { live = false; };
  }, [open, generation, definition, round]);
  const sockets: SocketState[] = useMemo(() => (definition?.slots ?? []).map(slot => {
    const side = state?.[slot.half];
    return {slot, type: side ? typeOfMode(definition, side.active[slot.zeroshift.slot]) : null, savedType: side ? typeOfMode(definition, side.saved[slot.zeroshift.slot]) : null};
  }), [state, definition]);
  return {sockets, known: !!state, error, refresh: () => setRound(r => r + 1)};
}
