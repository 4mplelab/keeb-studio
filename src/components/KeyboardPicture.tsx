import {useMemo} from 'react';
import type {Snapshot} from '@4mplelab/keebline';
import type {KeyboardDefinition} from '../lib/definitions';
import {KeymapView} from './KeymapView';

/**
 * The keyboard on its card (キーボードを選ぶ): drawn from its definition with the keymap screen's drawing, so it
 * has the real shape (case, side touches, trackpads) and needs no picture of its own. Letter keys show their
 * letters (tapped) from the default layer; other keys are blank, which reads better this small. A module socket is one
 * key in its place (its other keys, a 4-way stick's directions, are hidden).
 */
export function KeyboardPicture({definition}: {definition: KeyboardDefinition}) {
  const snapshot = useMemo<Snapshot | null>(() => {
    const keys = definition.layout;
    if (!keys?.length) return null;
    const first = definition.demo?.layers[0]?.bindings ?? [];
    // The character typed by a tap: &kp X, or the tap side of &mt / &lt (&mt LSHIFT S, &lt 3 SEMICOLON);
    // the definition can name the others (card.labels: a tap dance that types Q).
    const out = new Set(definition.outside ?? []); // narrow keys outside the case (side touches): blank
    const labels = keys.map((_, i) => out.has(i) ? '' : definition.card?.labels?.[String(i)] ?? charOf(/^&(?:kp|mt \S+|lt \S+) (\S+)$/.exec(first[i] ?? '')?.[1]));
    return {schemaVersion: 1, deviceName: definition.name, layoutName: '', demo: true, keys, layers: [{id: 0, name: '', labels}]};
  }, [definition]);
  const outside = useMemo(() => new Set(definition.outside ?? []), [definition]);
  const hidden = useMemo(() => new Set(definition.slots.flatMap(s => s.positions.filter(p => p !== s.position))), [definition]);
  const tiles = useMemo(() => (definition.trackpads?.areas ?? []).map(a => ({id: a.id, position: -1, icon: '', box: a, label: ''})), [definition]);
  if (!snapshot) return null;
  return (
    <div className="pointer-events-none w-full max-w-[420px] px-3 [--keyboard-height:104px]">
      <KeymapView snapshot={snapshot} layer={0} hidden={hidden} outside={outside} tiles={tiles} sideBySide />
    </div>
  );
}

/** ZMK key names that type one character (US layout); letters as they are. */
const SYMBOLS: Record<string, string> = {
  SEMICOLON: ';', SEMI: ';', COMMA: ',', DOT: '.', PERIOD: '.', SLASH: '/', FSLH: '/', MINUS: '-', EQUAL: '=',
  SINGLE_QUOTE: "'", SQT: "'", APOSTROPHE: "'", APOS: "'", GRAVE: '`', LEFT_BRACKET: '[', LBKT: '[', RIGHT_BRACKET: ']', RBKT: ']',
  BACKSLASH: '\\', BSLH: '\\',
  ...Object.fromEntries(Array.from({length: 10}, (_, n) => [[`N${n}`, String(n)], [`NUMBER_${n}`, String(n)]]).flat()),
};
const charOf = (name?: string) => (!name ? '' : /^[A-Z]$/.test(name) ? name : SYMBOLS[name] ?? '');
