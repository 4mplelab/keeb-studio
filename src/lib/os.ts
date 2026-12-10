/**
 * The OS the keyboard is used with (設定 → 使用する OS): modifier keys are named the way that OS names them
 * (GUI is ⌘ on a Mac, Win on Windows, Super on Linux). The first guess is the OS this browser runs on.
 * Kept here so plain functions (labels) can read it; the app sets it from its settings.
 */
export type Os = 'mac' | 'windows' | 'linux';

export function detectOs(userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent): Os {
  if (/Mac|iPhone|iPad/.test(userAgent)) return 'mac';
  if (/Linux|X11|CrOS/.test(userAgent) && !/Android/.test(userAgent)) return 'linux';
  return 'windows';
}

let current: Os = detectOs();
export const currentOs = () => current;
export const setCurrentOs = (os: Os) => { current = os; };

/** A modifier's name on the current OS (the drawing uses symbols on a Mac). */
export function modName(kind: 'gui' | 'alt' | 'ctrl' | 'shift', os: Os = current): string {
  if (kind === 'shift') return 'Shift';
  if (kind === 'ctrl') return os === 'mac' ? 'Control' : 'Ctrl';
  if (kind === 'alt') return os === 'mac' ? 'Option' : 'Alt';
  return os === 'mac' ? 'Cmd' : os === 'windows' ? 'Win' : 'Super';
}

/** Undo / redo shortcuts as written on that OS: ⌘Z / ⇧⌘Z on a Mac, Ctrl+Z / Ctrl+Shift+Z elsewhere. */
export const undoKeys = (os: Os = current) => (os === 'mac' ? '⌘Z' : 'Ctrl+Z');
export const redoKeys = (os: Os = current) => (os === 'mac' ? '⇧⌘Z' : 'Ctrl+Shift+Z');

/**
 * The keymap drawing (keymap-drawer config) draws modifiers as Mac key symbols; on Windows and Linux they
 * are written as words instead (Win, Alt, Ctrl). Shift's arrow stays: it is the same everywhere.
 */
export function osLegend(text: string, os: Os = current): string {
  if (os === 'mac' || !text.includes('$$mdi:apple-keyboard-')) return text;
  return text
    .replaceAll('$$mdi:apple-keyboard-command$$', modName('gui', os))
    .replaceAll('$$mdi:apple-keyboard-option$$', modName('alt', os))
    .replaceAll('$$mdi:apple-keyboard-control$$', modName('ctrl', os));
}

/** os-detection's OS (1 unknown, 2 Windows, 3 macOS, 4 Linux, 5 iOS, 6 Android) as the names to use. */
export const fromDetected = (n: number | undefined): Os | null =>
  n === 2 ? 'windows' : n === 3 || n === 5 ? 'mac' : n === 4 || n === 6 ? 'linux' : null;
