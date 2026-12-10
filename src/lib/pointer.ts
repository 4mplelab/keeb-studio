import type {SettingsClient} from '@4mplelab/keebline-zmk';

/** One runtime input processor (cormoran/zmk-module-runtime-input-processor), as the firmware reports it. */
export interface Processor {
  id: number; name: string; scaleMultiplier: number; scaleDivisor: number;
  tempLayerEnabled: boolean; tempLayerLayer: number; tempLayerActivationDelayMs: number; tempLayerDeactivationDelayMs: number;
  activeLayers: number; axisSnapMode: number; xyToScrollEnabled: boolean; xInvert: boolean; yInvert: boolean;
}

/** All processors: ids are array indices, so ask 0, 1, 2… until the firmware says there is no more. */
export async function listProcessors(client: SettingsClient, max = 16): Promise<Processor[]> {
  const list: Processor[] = [];
  for (let id = 0; id < max; id++) {
    try {
      const r = await client.call({getInputProcessor: {id}});
      if (r.type !== 'getInputProcessor' || !r.value?.processor) break;
      list.push(r.value.processor as Processor);
    } catch (e) {
      if ((e as {unlockRequired?: boolean}).unlockRequired) throw e;
      break;
    }
  }
  return list;
}

/** Requests per setting; useModuleSettings writes them in memory until 「保存」. */
export const pointerSetters = {
  speed: (id: number, percent: number) => [{setScaleMultiplier: {id, value: percent}}, {setScaleDivisor: {id, value: 100}}],
  scale: (id: number, multiplier: number, divisor: number) => [{setScaleMultiplier: {id, value: multiplier}}, {setScaleDivisor: {id, value: divisor}}],
  activeLayers: (id: number, layers: number) => [{setActiveLayers: {id, layers}}],
  invert: (id: number, x: boolean, y: boolean) => [{setXInvert: {id, invert: x}}, {setYInvert: {id, invert: y}}],
  snap: (id: number, mode: number) => [{setAxisSnapMode: {id, mode}}],
  tempLayer: (id: number, enabled: boolean) => [{setTempLayerEnabled: {id, enabled}}],
  tempLayerLayer: (id: number, layer: number) => [{setTempLayerLayer: {id, layer}}],
  tempLayerOn: (id: number, ms: number) => [{setTempLayerActivationDelay: {id, activationDelayMs: ms}}],
  tempLayerOff: (id: number, ms: number) => [{setTempLayerDeactivationDelay: {id, deactivationDelayMs: ms}}],
};

/** Layer bit of a layer id (bit i = layer i). */
export const layerBit = (layerId: number) => (1 << layerId) >>> 0;
/** Layer ids in a bitmask. */
export const layersOf = (mask: number) => Array.from({length: 32}, (_, i) => i).filter(i => (mask >>> i) & 1);
