/**
 * LisM Pro's own settings (zmk-config-LisMPro, custom settings "simplelab__lism_pro"), each half its own:
 *   hall_sleep, hall_delay_ms, hall_fade_ms   the case magnet (背面を合わせて切る): soft-off while it is near
 *   hall_color                                 the LED's colour while fading out, 0xRRGGBB
 *   touch_wake                                 the side touch keys wake the half from idle deep sleep
 *   touch_enabled (central only)               the side touch keys type (both halves)
 *   battery_type                               the AAAA cell: 0 alkaline, 1 NiMH
 *   alkaline_full_mv, nimh_full_mv             the cell's own 100 % point (0: the firmware's curve)
 *   full_request                               1: take the voltage now as 100 %, 2: forget it (acted on and cleared)
 */
import type {CustomItem} from './custom-store.ts';

export const LISM_PRO = 'simplelab__lism_pro';
export const ALKALINE = 0, NIMH = 1;
export const FULL_NOW = 1, FULL_FORGET = 2;

/** Seconds the magnet must stay near (the firmware takes 200–10000 ms). */
export const HALL_DELAYS_MS = [500, 1000, 2000, 3000, 5000];
/** The LED's fade before turning off (0: none). */
export const FADES_MS = [0, 600, 1200, 2400];

/** The 100 % point of the type in use. */
export const fullKey = (type: number) => (type === ALKALINE ? 'alkaline_full_mv' : 'nimh_full_mv');

/** The demo (キーボードなしで試す): both halves at the firmware's defaults. */
export const demoPro: CustomItem[] = [0, 1].flatMap(source => [
  {key: 'hall_sleep', source, value: true}, {key: 'hall_delay_ms', source, value: 1000}, {key: 'hall_fade_ms', source, value: 1200}, {key: 'hall_color', source, value: 0x4000ff},
  {key: 'touch_wake', source, value: false}, {key: 'battery_type', source, value: NIMH},
  {key: 'alkaline_full_mv', source, value: 0}, {key: 'nimh_full_mv', source, value: 0}, {key: 'full_request', source, value: 0},
  ...(source === 0 ? [{key: 'touch_enabled', source, value: true}] : []),
]);
