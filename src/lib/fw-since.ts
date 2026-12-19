import {definitionAt, go, readRoute} from './route';

/*
 * The firmware version each newer feature came with, per keyboard (its URL path): one table for the screens (the
 * version chip where a feature is missing), the help and the release notes. A keyboard not listed (LisM Pro, not out
 * yet) shows no version: its missing features stay hidden as before.
 */
export type FwFeature = 'radio' | 'encoder-sensitivity' | 'ball-direction';
const SINCE: Record<FwFeature, Record<string, string>> = {
  radio: {lism: 'v2.3.0'},
  'encoder-sensitivity': {lism: 'v2.3.0'},
  'ball-direction': {lism: 'v2.3.0'},
};

/** The version a feature needs on this keyboard (the one in the URL, or the one named), if known. */
export const fwSince = (feature: FwFeature, keyboard = readRoute().keyboard): string | undefined => keyboard ? SINCE[feature][keyboard] : undefined;
/** The keyboard's name for the chip's note (LisM). */
export const keyboardName = () => definitionAt(readRoute().keyboard)?.name ?? '';

/** Opens 本体 (where the firmware is updated), as the menu does. */
export function openFirmware() {
  go({...readRoute(), page: 'device'});
  dispatchEvent(new PopStateEvent('popstate'));
}
