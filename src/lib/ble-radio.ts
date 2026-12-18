/**
 * zmk-feature-ble-radio: the keyboard's BLE name and transmit power (custom settings "simplelab__ble_radio"), and how
 * strong each link is, measured on the central (the module's Studio subsystem).
 */
import type {StudioSession} from '@4mplelab/keebline-zmk';
import {t} from './i18n.ts';

export const BLE_RADIO = 'simplelab__ble_radio';
/** The levels offered (dBm). The firmware takes at most what it was built with (+8 on LisM and LisM Pro). */
export const TX_LEVELS = [8, 4, 0, -4, -8];
/** The name's limit: CONFIG_BT_DEVICE_NAME_MAX bytes of UTF-8 (a Japanese character takes 3). */
export const NAME_MAX_BYTES = 16;
export const nameBytes = (name: string) => new TextEncoder().encode(name).length;

/** One link of the central: a host (`profile` its BLE profile index) or the other half. rssi undefined: not read. */
export interface Link {kind: 'host' | 'half'; rssi?: number; tx: number; profile?: number}

const RSSI_UNKNOWN = 127;
const OP_LINKS = 1;

/** The answer to OP_LINKS: version, count, then kind, rssi, tx, profile per link. */
export function parseLinks(b: Uint8Array): Link[] {
  if (b.length < 2 || b[0] !== 1) return [];
  const out: Link[] = [];
  const signed = (x: number) => (x > 127 ? x - 256 : x);
  for (let i = 0; i < b[1] && 2 + i * 4 + 3 < b.length; i++) {
    const at = 2 + i * 4, rssi = signed(b[at + 1]);
    out.push({kind: b[at] === 0 ? 'host' : 'half', rssi: rssi === RSSI_UNKNOWN ? undefined : rssi, tx: signed(b[at + 2]), ...(b[at + 3] !== 255 ? {profile: b[at + 3]} : {})});
  }
  return out;
}

/** Asks the central for its links. */
export function readLinks(session: StudioSession): () => Promise<Link[]> {
  const raw = {encode: (p: Uint8Array) => p, decode: (p: Uint8Array) => p};
  return async () => parseLinks(await session.custom(BLE_RADIO, raw, Uint8Array.of(OP_LINKS), {timeoutMs: 3000, keepOpen: true}) as Uint8Array);
}

/** A demo: a host and the other half, moving a little each time. */
export function demoLinks(): () => Promise<Link[]> {
  let host = -58, half = -66;
  const step = (x: number, mid: number) => Math.round(Math.max(mid - 12, Math.min(mid + 8, x + (Math.random() - 0.5) * 6)));
  return async () => {
    host = step(host, -58); half = step(half, -66);
    return [{kind: 'host', rssi: host, tx: 8, profile: 0}, {kind: 'half', rssi: half, tx: 8}];
  };
}

/** 0 (very weak) … 4 (strong), for the bars. */
export function strength(rssi: number | undefined): number {
  if (rssi === undefined) return 0;
  return rssi >= -55 ? 4 : rssi >= -67 ? 3 : rssi >= -78 ? 2 : rssi >= -88 ? 1 : 0;
}
export const strengthLabel = (level: number) => [t('とても弱い'), t('弱い'), t('ふつう'), t('強い'), t('とても強い')][level] ?? '';
