import type {SettingsClient} from '@4mplelab/keebline-zmk';
import type {ZmkBinding} from '@4mplelab/keebline-zmk';
import {t} from './i18n.ts';

/** What turning an encoder does on one layer (runtime-sensor-rotate): a binding per direction. */
export interface Rotation {layer: number; cw: ZmkBinding & {tapMs: number}; ccw: ZmkBinding & {tapMs: number}}

/** The sensors the firmware has (their indexes). A keyboard definition may name more slots than the firmware has sensors. */
export async function readSensors(client: SettingsClient): Promise<number[]> {
  const r = await client.call({getSensors: {}});
  return (r.value?.sensors ?? []).map((s: {index: number}) => s.index);
}

/** Per-layer bindings of one sensor. A layer without its own binding falls through to the layer below. */
export async function readRotations(client: SettingsClient, sensor: number): Promise<Rotation[]> {
  const r = await client.call({getAllLayerBindings: {sensorIndex: sensor}});
  return (r.value?.bindings ?? []).map((b: {layer: number; cwBinding?: Record<string, number>; ccwBinding?: Record<string, number>}) => ({
    layer: b.layer, cw: binding(b.cwBinding), ccw: binding(b.ccwBinding),
  }));
}
const binding = (b?: Record<string, number>) => ({behaviorId: b?.behaviorId ?? 0, param1: b?.param1 ?? 0, param2: b?.param2 ?? 0, tapMs: b?.tapMs ?? 0});

/** Saves at once on the keyboard. `tapMs` 0 keeps the behavior's default. */
export async function writeRotation(client: SettingsClient, sensor: number, layer: number, direction: 'cw' | 'ccw', b: ZmkBinding, tapMs = 0) {
  const body = {sensorIndex: sensor, layer, binding: {behaviorId: b.behaviorId, param1: b.param1 >>> 0, param2: b.param2 >>> 0, tapMs}};
  const r = await client.call(direction === 'cw' ? {setLayerCwBinding: body} : {setLayerCcwBinding: body});
  if (!r.value?.success) throw Error(t('回したときの動作を保存できませんでした'));
}
