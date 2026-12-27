/**
 * The typed settings other firmware modules register with cormoran/zmk-feature-custom-settings, read and written by
 * namespace (the module's Studio subsystem): zmk-feature-ble-radio's "simplelab__ble_radio" (BLE name, transmit
 * power) and zmk-config-LisMPro's "simplelab__lism_pro" (case magnet, side touch keys, AAAA battery).
 *
 * Each half has its own values: source 0 is the half the app is connected to (the central), 1 the other one, reached
 * through the split relay.
 */
import type {SettingsClient, StudioSession} from '@4mplelab/keebline-zmk';

export const SOURCE_THIS = 0, SOURCE_OTHER = 1;
const SOURCE_ALL = 0xffffffff;
const NOTIFICATION_LIST_ITEM = 0;
const WRITE_MEMORY = 0, WRITE_PERSIST = 1;

export type CustomValue = number | boolean | string;
export interface CustomItem {key: string; source: number; value: CustomValue}

export interface CustomStore {
  /** Every key of the namespace on every half. */
  list(): Promise<CustomItem[]>;
  /** One half's value. `persist` false: in memory only (a request the firmware acts on and clears). */
  write(key: string, source: number, value: CustomValue, persist?: boolean): Promise<void>;
}

/**
 * One value tried on the keyboard in memory and kept by the app for 「キーボードに保存」 (Runtime.stage): named, not held
 * as a way to write it, so that the next connection to the same keyboard can save it or put the saved one back.
 */
export type StoreName = 'paw' | 'straighten';
export interface Tried {store: StoreName; key: string; source: number}

/** The namespace's subsystem index, when the firmware has it. */
export function subsystemIndex(session: StudioSession | null | undefined, id: string): number | undefined {
  return (session?.find(id) as {index?: number} | undefined)?.index;
}

const valueOf = (v: Record<string, unknown> | undefined): CustomValue | undefined => {
  const type = v?.valueType as string | undefined;
  return type === 'int32Value' || type === 'boolValue' || type === 'stringValue' ? (v![type] as CustomValue) : undefined;
};
const wire = (value: CustomValue) =>
  typeof value === 'boolean' ? {boolValue: value} : typeof value === 'string' ? {stringValue: value} : {int32Value: value};

/**
 * One list at a time on a connection: the firmware remembers a single list request (list_settings_scope in
 * custom_settings_handler.c), so one sent while another is being answered makes it drop the rest of the first, whichever
 * module's it is. Every list request goes through here.
 */
const lists = new WeakMap<object, Promise<unknown>>();
export function listInTurn<T>(client: SettingsClient, list: () => Promise<T>): Promise<T> {
  const mine = (lists.get(client) ?? Promise.resolve()).then(list, list);
  lists.set(client, mine.catch(() => {}));
  return mine;
}

/**
 * Over the app's Studio connection. A list is answered at once by the central; the other half's items come later
 * through the relay, so the list is complete once no item arrived for a while.
 */
export function customStore(client: SettingsClient, index: number, quietMs = 600, maxMs = 8000): CustomStore {
  return {
    list: () => listInTurn(client, async () => {
      const found = new Map<string, CustomItem>();
      let finish = () => {};
      const done = new Promise<void>(r => (finish = r));
      let quiet: ReturnType<typeof setTimeout> | undefined, responded = false;
      const restart = () => { if (!responded) return; clearTimeout(quiet); quiet = setTimeout(finish, quietMs); };
      const off = client.subscribe(n => {
        const s = n.value as {kind?: number; setting?: {customSubsystemIndex?: number; key?: string; source?: number; value?: Record<string, unknown>}} | undefined;
        if (n.type !== 'setting' || (s?.kind ?? 0) !== NOTIFICATION_LIST_ITEM || s?.setting?.customSubsystemIndex !== index) return;
        const value = valueOf(s.setting.value);
        if (value === undefined) return;
        const item = {key: s.setting.key ?? '', source: s.setting.source ?? 0, value};
        found.set(`${item.key}:${item.source}`, item);
        restart();
      });
      const max = setTimeout(finish, maxMs);
      try {
        await client.call({listSettings: {scope: {customSubsystemIndex: index, source: SOURCE_ALL}, requireMeta: false, requireDefault: false}});
        responded = true;
        restart();
        await done;
      } finally { off(); clearTimeout(quiet); clearTimeout(max); }
      return [...found.values()];
    }),
    async write(key, source, value, persist = true) {
      await client.call({writeSetting: {setting: {customSubsystemIndex: index, key, source}, value: wire(value), mode: persist ? WRITE_PERSIST : WRITE_MEMORY}});
    },
  };
}

/**
 * In this browser only (キーボードなしで試す): starts from `items`, and remembers what is written. `act` plays the
 * firmware's part for a request key (it may change other values, and returns what the key itself keeps).
 */
export function memoryStore(items: CustomItem[], act?: (key: string, source: number, value: CustomValue, values: {get: (key: string, source: number) => CustomValue | undefined; set: (key: string, source: number, value: CustomValue) => void}) => CustomValue | void): CustomStore {
  const values = new Map(items.map(i => [`${i.key}:${i.source}`, {...i}]));
  const access = {get: (key: string, source: number) => values.get(`${key}:${source}`)?.value, set: (key: string, source: number, value: CustomValue) => void values.set(`${key}:${source}`, {key, source, value})};
  return {
    async list() { await new Promise(r => setTimeout(r, 30)); return [...values.values()].map(i => ({...i})); },
    async write(key, source, value) {
      const kept = act?.(key, source, value, access);
      access.set(key, source, kept === undefined ? value : kept);
    },
  };
}

/** One key's value on one half from a list (undefined: the firmware does not have it). */
export const valueIn = <T extends CustomValue>(items: CustomItem[] | null | undefined, key: string, source = SOURCE_THIS) =>
  items?.find(i => i.key === key && i.source === source)?.value as T | undefined;
