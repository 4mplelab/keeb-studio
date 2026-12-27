/**
 * Firmware update over USB for keyboards with zmk-feature-web-firmware-updater (LisM, LisM Pro). The work is the module's web
 * parts (src/lib/web-firmware-updater/, copied by scripts/sync-web-firmware-updater.sh); this file connects them to keeb-studio's Studio
 * session (keebline's custom settings client).
 */
import type {SettingsClient, StudioSession} from '@4mplelab/keebline-zmk';
import {WEB_FIRMWARE_UPDATER_SUBSYSTEM, SOURCE_ALL, type FwSettings} from './web-firmware-updater/web-firmware-updater.ts';

import {listInTurn} from './custom-store.ts';
import type {SelfCall} from './web-firmware-updater/self-update.ts';

export * from './web-firmware-updater/web-firmware-updater.ts';
export {SELF_FEATURE} from './web-firmware-updater/self-update.ts';

const WRITE_MODE_MEMORY = 0;
const NOTIFICATION_LIST_ITEM = 0;

/** The firmware has zmk-feature-web-firmware-updater (it registers this subsystem on the central). */
export function fwUpdateIndex(session: StudioSession | null | undefined): number | undefined {
  return (session?.find(WEB_FIRMWARE_UPDATER_SUBSYSTEM) as {index?: number} | undefined)?.index;
}

/** A raw call to the module's own subsystem (self-update). A timeout fails the call only, not the connection: the update sends it again. */
export function fwSelfCall(session: StudioSession): SelfCall {
  const raw = {encode: (p: Uint8Array) => p, decode: (p: Uint8Array) => p};
  return (payload, timeoutMs) => session.custom(WEB_FIRMWARE_UPDATER_SUBSYSTEM, raw, payload, {timeoutMs, keepOpen: true}) as Promise<Uint8Array>;
}

/**
 * The module's settings over keeb-studio's connection. A list request is answered at once by the central; a
 * peripheral's item comes later through the relay, so the list is complete once no item arrived for a while.
 */
export function fwSettings(client: SettingsClient, index: number, quietMs = 600, maxMs = 8000): FwSettings {
  return {
    list: key => listInTurn(client, async () => {
      const found = new Map<string, {key: string; source: number; text: string}>();
      let finish = () => {};
      const done = new Promise<void>(r => (finish = r));
      let quiet: ReturnType<typeof setTimeout> | undefined, responded = false;
      const restart = () => { if (!responded) return; clearTimeout(quiet); quiet = setTimeout(finish, quietMs); };
      const off = client.subscribe(n => {
        const s = n.value as {kind?: number; setting?: {customSubsystemIndex?: number; key?: string; source?: number; value?: {stringValue?: string}}} | undefined;
        if (n.type !== 'setting' || (s?.kind ?? 0) !== NOTIFICATION_LIST_ITEM || s?.setting?.customSubsystemIndex !== index || (key !== undefined && s.setting.key !== key)) return;
        const item = {key: s.setting.key ?? '', source: s.setting.source ?? 0, text: s.setting.value?.stringValue ?? ''};
        found.set(`${item.key}:${item.source}`, item);
        restart();
      });
      const max = setTimeout(finish, maxMs);
      try {
        await client.call({listSettings: {scope: {customSubsystemIndex: index, ...(key !== undefined ? {key} : {}), source: SOURCE_ALL}, requireMeta: false, requireDefault: false}});
        responded = true;
        restart();
        await done;
      } finally { off(); clearTimeout(quiet); clearTimeout(max); }
      return [...found.values()];
    }),
    async write(key, source, value) {
      // In memory only: the bootloader request must never stay in flash.
      await client.call({writeSetting: {setting: {customSubsystemIndex: index, key, source}, value: {int32Value: value}, mode: WRITE_MODE_MEMORY}});
    },
  };
}
