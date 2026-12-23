import {useSyncExternalStore} from 'react';

/**
 * 元に戻す・やり直す for the whole app: every change that waits for 「キーボードに保存」 (keymap, combos, macros,
 * tap dances, timing, module settings) records a step here, so the buttons in the header work on any page. A step writes the
 * old (or new) value back to the keyboard itself; it keeps working after its page is closed.
 * Settings written to the keyboard at once (connections) are not recorded.
 */
/** `tag` names what the step writes to ("macro:3"), so the steps can be dropped when that is deleted. */
export interface Step {undo: () => Promise<unknown>; redo: () => Promise<unknown>; tag?: string}

let done: Step[] = [], undone: Step[] = [], running = false, version = 0, cleared = 0;
const listeners = new Set<() => void>();
const changed = () => { version++; for (const l of listeners) l(); };

export const history = {
  record(step: Step) { if (running) return; done = [...done, step]; undone = []; changed(); },
  /** After saving or on a new connection: what is on the keyboard is the new starting point. */
  clear() { done = []; undone = []; cleared++; changed(); },
  /** How often the steps were cleared: a step that waits for its turn asks whether it still counts (lib/use-editor). */
  get cleared() { return cleared; },
  /** Drop the steps of something deleted from the keyboard (they would write to what is no longer there). */
  forget(tag: string) { done = done.filter(s => s.tag !== tag); undone = undone.filter(s => s.tag !== tag); changed(); },
  async undo() { await move(done, s => s.undo(), s => { done = done.slice(0, -1); undone = [...undone, s]; }); },
  async redo() { await move(undone, s => s.redo(), s => { undone = undone.slice(0, -1); done = [...done, s]; }); },
};

async function move(from: Step[], apply: (s: Step) => Promise<unknown>, after: (s: Step) => void) {
  const step = from.at(-1);
  if (!step || running) return;
  running = true; changed();
  // (A step under way when the steps were cleared is not put back: it was one of the keymap before.)
  const at = cleared;
  try { await apply(step); if (at === cleared) after(step); } finally { running = false; changed(); }
}

/** Records the undo of a change from `before` to `after`, made by `apply` (which must not record itself). */
export function undoable<T>(apply: (value: T) => Promise<unknown>, before: T, after: T, tag?: string) {
  history.record({undo: () => apply(before), redo: () => apply(after), tag});
}

export function useHistory() {
  useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => version);
  return {canUndo: done.length > 0 && !running, canRedo: undone.length > 0 && !running, undo: history.undo, redo: history.redo};
}
