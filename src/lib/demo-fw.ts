/**
 * The demo's keyboard runs a self-update version (the newest way to update: the left half through the right, nothing
 * to pick). `?fw=mode` makes it a write-mode version instead, for the help's screenshots of those steps
 * (scripts/help-shots.mjs).
 */
export const demoSelfUpdate = typeof location === 'undefined' || new URLSearchParams(location.search).get('fw') !== 'mode';

/**
 * `?fw=old`: the demo's keyboard as a firmware from before v2.3.0 (no 電波, no encoder sensitivity, no ball direction),
 * to see the version chips (and for the help's screenshots).
 */
export const demoOldFw = typeof location !== 'undefined' && new URLSearchParams(location.search).get('fw') === 'old';
