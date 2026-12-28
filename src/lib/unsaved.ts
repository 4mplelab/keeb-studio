import type {Apply, Sources} from './backup.ts';
import type {Runtime} from './use-runtime.ts';
import type {ModuleSettings} from './use-module-settings.ts';
import type {ModuleChanges} from './use-module-changes.ts';
import type {SocketState} from './modules-view.ts';
import {t} from './i18n.ts';

/*
 * How a backup, a preset and the AI meet the changes the screens keep until 「キーボードに保存」: they read the keyboard
 * as the pages show it (what is kept, over the keyboard's values), change it as the pages do (everything waits for
 * the save), and 破棄 takes all of it back. One place, so the page (App) and the tests go the same way.
 */
type Editor = {
  unsaved: boolean; unsavedNow: () => Promise<boolean>; layerChanges: string[]; save: () => Promise<boolean>; discard: () => Promise<boolean>;
  applyMany: Apply['applyMany']; renameLayer: Apply['renameLayer']; addLayer: Apply['addLayer']; moveLayer: Apply['moveLayer'];
};
type Screen = {edit: Editor; runtime: Runtime; moduleSettings: ModuleSettings; moduleChanges: ModuleChanges};

/** The part of `Sources` that is on the screens and not on the keyboard yet. */
export const heldBy = ({runtime, moduleSettings, moduleChanges}: Omit<Screen, 'edit'>, sockets: SocketState[]): Pick<Sources, 'pending' | 'draft' | 'turn' | 'clicks' | 'sockets'> => ({
  pending: runtime.pending, draft: runtime.draft, turn: moduleSettings.pendingTurn, clicks: moduleSettings.pendingClicks,
  sockets: sockets.map(x => ({slot: x.slot.id, savedType: x.savedType, picked: moduleChanges.choice[x.slot.id], missing: x.missing})),
});

/** `has`: whether the firmware has the trackball's / the encoders' settings (without them nothing is kept for them). */
export const applyBy = ({edit, runtime, moduleSettings, moduleChanges}: Screen, has: {pointer: boolean; encoder: boolean}): Apply => ({
  applyMany: edit.applyMany, renameLayer: edit.renameLayer, addLayer: edit.addLayer, moveLayer: edit.moveLayer,
  mark: runtime.mark, create: runtime.create, stage: runtime.stage, setDraft: runtime.setDraft,
  undelete: (kind, id) => runtime.unstage(kind, `delete:${id}`),
  pickModule: (slot, type) => moduleChanges.pick(slot, type, false),
  pointer: has.pointer ? moduleSettings.applyPointer : undefined, turn: has.encoder ? moduleSettings.applyTurn : undefined, clicks: has.encoder ? moduleSettings.applyClicks : undefined,
});

/**
 * 破棄: everything not saved goes back. Resolves false when the keymap could not be put back (the editor shows why);
 * the rest throws. `pad`: the trackpad page's own changes, when it has some.
 */
export async function discardAll({edit, runtime, moduleSettings, moduleChanges}: Screen, pad?: () => void) {
  const keys = !(await edit.unsavedNow()) || await edit.discard();
  // Each part is taken back even when another could not be: the first failure is thrown once all were tried.
  const failed: unknown[] = [];
  await runtime.discard().catch(e => failed.push(e));
  pad?.();
  moduleChanges.revert();
  if (await moduleSettings.unsavedNow()) await moduleSettings.discard().catch(e => failed.push(e));
  if (failed.length) throw failed[0];
  return keys;
}

/** The save bar's list, other than the changed keys (`pad`: the trackpad page's line, when it has changes). */
export const otherChanges = ({edit, runtime, moduleSettings, moduleChanges}: Screen, pad: string[] = []) => [
  ...edit.layerChanges,
  ...runtime.dirty.map(k => t`${{combo: t('コンボ'), macro: t('マクロ'), tapdance: t('タップダンス'), holdTap: t('長押しの判定時間'), statusLed: 'LED', connection: t('接続の設定'), power: t('省電力'), device: t('本体の設定')}[k]}の変更`),
  ...pad, ...moduleChanges.labels, ...moduleSettings.labels,
];

/**
 * 「キーボードに保存」. Modules first: their key changes and the keymap are saved with them. Resolves to what could
 * not be saved and why, or null (the keymap's own failure is shown by the editor). `pad`: saves the trackpad page's changes.
 */
export async function saveAll({edit, runtime, moduleSettings, moduleChanges}: Screen, pad?: () => Promise<string | undefined>): Promise<{what: 'module' | 'pad' | 'moduleSettings'; why: string} | null> {
  if (moduleChanges.pending.length) { const why = await moduleChanges.save(); if (why) return {what: 'module', why}; }
  if (await edit.unsavedNow()) await edit.save();
  await runtime.save();
  if (pad) { const why = await pad(); if (why) return {what: 'pad', why}; }
  if (await moduleSettings.unsavedNow()) { const why = await moduleSettings.save(); if (why) return {what: 'moduleSettings', why}; }
  return null;
}
