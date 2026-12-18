import type {SettingsClient} from '@4mplelab/keebline-zmk';

/** One runtime input processor (cormoran/zmk-module-runtime-input-processor), as the firmware reports it. */
export interface Processor {
  id: number; name: string; scaleMultiplier: number; scaleDivisor: number;
  tempLayerEnabled: boolean; tempLayerLayer: number; tempLayerActivationDelayMs: number; tempLayerDeactivationDelayMs: number;
  activeLayers: number; axisSnapMode: number; xyToScrollEnabled: boolean; xInvert: boolean; yInvert: boolean;
  /** The ball's turn (0, 90, 180, 270), and up/down swapped with left/right: for a module mounted the other way. */
  rotationDegrees?: number; xySwapEnabled?: boolean;
  /**
   * The active layers count only while the keys are on one of them (the highest layer on, skipping the auto mouse
   * layer): the 4mplelab fork with CONFIG_ZMK_RUNTIME_INPUT_PROCESSOR_ACTIVE_LAYERS_TOP. Otherwise (older firmware)
   * any of them being on counts, and the default layer is always on.
   */
  activeLayersTop?: boolean;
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
  rotation: (id: number, degrees: number) => [{setRotation: {id, value: degrees}}],
  swap: (id: number, enabled: boolean) => [{setXySwapEnabled: {id, enabled}}],
  snap: (id: number, mode: number) => [{setAxisSnapMode: {id, mode}}],
  tempLayer: (id: number, enabled: boolean) => [{setTempLayerEnabled: {id, enabled}}],
  tempLayerLayer: (id: number, layer: number) => [{setTempLayerLayer: {id, layer}}],
  tempLayerOn: (id: number, ms: number) => [{setTempLayerActivationDelay: {id, activationDelayMs: ms}}],
  tempLayerOff: (id: number, ms: number) => [{setTempLayerDeactivationDelay: {id, deactivationDelayMs: ms}}],
};

/** Bit i of a mask (bit i = layer i). */
export const layerBit = (i: number) => (1 << i) >>> 0;
/** Bits set in a mask. */
export const layersOf = (mask: number) => Array.from({length: 32}, (_, i) => i).filter(i => (mask >>> i) & 1);

/*
 * The processor's active layers count layers by their place in the list (index), not by layer id:
 * the firmware turns bit i into a layer with zmk_keymap_layer_index_to_id(i). They differ once a
 * layer is moved or removed (Studio gives a new layer the lowest free id, wherever it is placed).
 * `layers` is the keymap's list in its current order.
 */
/** Bit 31: past any keymap's layers, so no layer (0 would mean every layer). */
const NO_LAYER = layerBit(31);
/** The id of the first layer in the mask, or undefined if it names no layer. */
export const maskLayer = (mask: number, layers: {id: number}[]) => {
  const i = layersOf(mask).find(i => i < layers.length);
  return i === undefined ? undefined : layers[i].id;
};
/** The mask for one layer id, or for no layer. */
export const layerMask = (id: number | undefined, layers: {id: number}[]) => {
  const i = id === undefined ? -1 : layers.findIndex(l => l.id === id);
  return i < 0 ? NO_LAYER : layerBit(i);
};
/** The ids of the layers in the mask, in the list's order (bits past the list are no layer). */
export const maskLayers = (mask: number, layers: {id: number}[]) => layersOf(mask).filter(i => i < layers.length).map(i => layers[i].id);
/** The mask for these layer ids, or for no layer when there are none. */
export const layersMask = (ids: number[], layers: {id: number}[]) => {
  const mask = layers.reduce((m, l, i) => (ids.includes(l.id) ? (m | layerBit(i)) >>> 0 : m), 0);
  return mask || NO_LAYER;
};
