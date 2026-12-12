import type {StudioSession} from '@4mplelab/keebline-zmk';
import type {KeyboardDefinition} from './definitions';
import {mockSettings} from './mock-settings';
import {keycodes} from './keycodes';

/*
 * The demo keyboard (キーボードなしで試す): a fake, unlocked keyboard over the standard Studio RPC and the
 * runtime settings modules, made from a keyboard definition. Everything can be changed and "saved";
 * nothing leaves the browser, and it starts over on the next connection.
 */
type Binding = {behaviorId: number; param1: number; param2: number};
type Meta = {displayName: string; metadata: unknown[]};
const hid = [{name: 'Key', hidUsage: {keyboardMax: 255, consumerMax: 1023}}];
const layerParam = [{name: 'Layer', layerId: {}}];

/** The behaviors the demo has, by keymap alias: the ones ZMK and the runtime modules report (display names as ZMK sends them). */
const KNOWN: Record<string, Meta> = {
  // Ids follow this order (1, 2, …); mock-settings and the tests use kp = 1 and msc = 8.
  kp: {displayName: 'Key Press', metadata: [{param1: hid, param2: []}]},
  lt: {displayName: 'Layer-Tap', metadata: [{param1: layerParam, param2: hid}]},
  mo: {displayName: 'Momentary Layer', metadata: [{param1: layerParam, param2: []}]},
  trans: {displayName: 'Transparent', metadata: []},
  none: {displayName: 'None', metadata: []},
  bt: {displayName: 'Bluetooth', metadata: [
    // As ZMK reports it (dt-bindings/zmk/bt.h).
    {param1: [{name: 'Clear', constant: 0}, {name: 'Next', constant: 1}, {name: 'Previous', constant: 2}, {name: 'Clear All', constant: 4}], param2: []},
    {param1: [{name: 'Select', constant: 3}, {name: 'Disconnect', constant: 5}], param2: [{name: 'Profile', range: {min: 0, max: 4}}]},
  ]},
  // A hold-tap reports its hold behavior's first choices as param1 and its tap behavior's as param2 (here &none).
  bt_hold: {displayName: 'BT Hold', metadata: [{param1: [{name: 'Clear', constant: 0}, {name: 'Next', constant: 1}, {name: 'Previous', constant: 2}, {name: 'Clear All', constant: 4}], param2: []}]},
  mt: {displayName: 'Mod-Tap', metadata: [{param1: hid, param2: hid}]},
  msc: {displayName: 'Mouse Scroll', metadata: [{param1: [{name: 'Scroll', range: {min: 0, max: 0xffffffff}}], param2: []}]},
  studio_unlock: {displayName: 'Studio Unlock', metadata: []},
  rmacro: {displayName: 'Runtime Macro', metadata: [{param1: [{name: 'Slot', range: {min: 0, max: 7}}], param2: []}]},
  rtd: {displayName: 'runtime_tapdance', metadata: [{param1: [{name: 'ID', range: {min: 0, max: 15}}], param2: []}]},
  tog: {displayName: 'Toggle Layer', metadata: [{param1: layerParam, param2: []}]},
  mkp: {displayName: 'Mouse Key Press', metadata: [{param1: [{name: 'Button', range: {min: 1, max: 16}}], param2: []}]},
  to: {displayName: 'To Layer', metadata: [{param1: layerParam, param2: []}]},
  sl: {displayName: 'Sticky Layer', metadata: [{param1: layerParam, param2: []}]},
  mmv: {displayName: 'Mouse Move', metadata: [{param1: [{name: 'Move', range: {min: 0, max: 0xffffffff}}], param2: []}]},
  out: {displayName: 'Output Selection', metadata: [{param1: [{name: 'Toggle', constant: 0}, {name: 'USB', constant: 1}, {name: 'BLE', constant: 2}], param2: []}]},
  bootloader: {displayName: 'Bootloader', metadata: []},
  sys_reset: {displayName: 'Reset', metadata: []},
  caps_word: {displayName: 'Caps Word', metadata: []},
  // zmk-vfx-status-led (dt-bindings/zmk/vfx_status_led.h).
  sled: {displayName: 'Status LED', metadata: [{param1: [{name: 'Battery', constant: 0}, {name: 'Connection', constant: 1}, {name: 'Battery and connection', constant: 2}], param2: []}]},
  // zmk-feature-endpoint-layout-shift's keys (endpoint_layout_shift.dtsi): US/JIS and the Ctrl swap.
  els_jis_tog: {displayName: 'JIS Layout Toggle', metadata: []},
  els_jis_on: {displayName: 'JIS Layout On', metadata: []},
  els_jis_off: {displayName: 'JIS Layout Off', metadata: []},
  els_swap_tog: {displayName: 'Ctrl/Cmd Swap Toggle', metadata: []},
  els_swap_on: {displayName: 'Ctrl/Cmd Swap On', metadata: []},
  els_swap_off: {displayName: 'Ctrl/Cmd Swap Off', metadata: []},
};

// Constants of dt-bindings/zmk (bt.h, outputs.h, pointing.h, vfx_status_led.h).
const CONSTANTS: Record<string, number> = {
  BT_CLR: 0, BT_NXT: 1, BT_PRV: 2, BT_SEL: 3, BT_CLR_ALL: 4, BT_DISC: 5, BT_CLR_CMD: 0, BT_NXT_CMD: 1, BT_PRV_CMD: 2, BT_CLR_ALL_CMD: 4, OUT_TOG: 0, OUT_USB: 1, OUT_BLE: 2, SLED_BATTERY: 0, SLED_CONNECTION: 1, SLED_BOTH: 2,
  MB1: 1, LCLK: 1, MB2: 2, RCLK: 2, MB3: 4, MCLK: 4, MB4: 8, MB5: 16,
};
const WRAP: Record<string, number> = {LC: 0, LS: 1, LA: 2, LG: 3, RC: 4, RS: 5, RA: 6, RG: 7};
const axis = (x: number, y: number) => (((x & 0xffff) << 16) | (y & 0xffff)) >>> 0;

/** A keymap parameter ("LS(N9)", "BT_SEL", "SCRL_UP", "3") as the number ZMK stores. */
function param(text: string, scroll: number): number {
  if (/^-?\d+$/.test(text)) return Number(text) >>> 0;
  const wrap = /^(\w\w)\((.*)\)$/.exec(text);
  if (wrap && wrap[1] in WRAP) return (param(wrap[2], scroll) | (1 << (WRAP[wrap[1]] + 24))) >>> 0;
  if (text in CONSTANTS) return CONSTANTS[text];
  const dir = /^(SCRL|MOVE)_(UP|DOWN|LEFT|RIGHT)$/.exec(text);
  if (dir) {
    const v = dir[1] === 'SCRL' ? scroll : 600, up = dir[1] === 'SCRL' ? v : -v; // scroll up is +Y, moving up is -Y
    return dir[2] === 'UP' ? axis(0, up) : dir[2] === 'DOWN' ? axis(0, -up) : axis(dir[2] === 'LEFT' ? -v : v, 0);
  }
  return keycodes.find(k => k.names.includes(text))?.value ?? 0;
}

/**
 * The demo keymap: the keyboard's own (demo.json, made from its ZMK keymap by scripts/demo-keymap.mjs),
 * else a plain one. Behaviors the keymap uses that the demo does not know are listed under their alias.
 */
function demoKeymap(definition: KeyboardDefinition, size: number) {
  const ids = new Map<string, number>(), meta: Record<number, Meta> = {};
  // The keyboard's own behaviors (keyboard.json `behaviors`), as its firmware would report them.
  const own = Object.fromEntries(Object.entries(definition.behaviors ?? {}).map(([alias, c]) =>
    [alias, {displayName: c.name ?? alias, metadata: [{param1: c.values.map(v => ({name: v.constant ?? String(v.value), constant: v.value})), param2: []}]} as Meta]));
  const constants = Object.fromEntries(Object.values(definition.behaviors ?? {}).flatMap(c => c.values.flatMap(v => (v.constant ? [[v.constant, v.value]] : []))));
  const id = (alias: string) => {
    if (!ids.has(alias)) { const n = ids.size + 1; ids.set(alias, n); meta[n] = KNOWN[alias] ?? own[alias] ?? {displayName: alias, metadata: []}; }
    return ids.get(alias)!;
  };
  Object.keys(KNOWN).forEach(id);
  const demo = definition.demo, scroll = demo?.scroll ?? 10;
  const parse = (text: string): Binding => {
    const [head, ...rest] = text.replace(/^&/, '').split(' ');
    const value = (x: string) => (x in constants ? constants[x] : param(x, scroll));
    return {behaviorId: id(head), param1: rest[0] ? value(rest[0]) : 0, param2: rest[1] ? value(rest[1]) : 0};
  };
  const fit = (list: Binding[]) => Array.from({length: size}, (_, i) => list[i] ?? {behaviorId: id('trans'), param1: 0, param2: 0});
  const layers = demo?.layers.length
    ? demo.layers.map((l, i) => ({id: i, name: l.name, bindings: fit(l.bindings.map(parse))}))
    : [{id: 0, name: 'Default', bindings: fit([])}];
  return {layers, behaviors: meta, ids, maxLayers: demo?.maxLayers ?? 8};
}

export function mockSession(definition: KeyboardDefinition): StudioSession {
  const keys = definition.layout ?? [];
  const made = demoKeymap(definition, keys.length);
  let saved = made.layers;
  let layers = structuredClone(saved);
  let removed: typeof layers = [];
  const trans: Binding = {behaviorId: made.ids.get('trans')!, param1: 0, param2: 0};
  const blank = (): Binding[] => keys.map(() => trans);
  // ZeroShift: what each half has saved, and what is running (the demo switches at once, as if restarted).
  const modes = (definition.modules ?? []).map(m => [m.zeroshiftMode, m.name]);
  const halves = (['left', 'right'] as const).map(side => definition.slots.filter(s => s.half === side));
  const pick = (type: string) => definition.modules?.find(m => m.type === type)?.zeroshiftMode ?? 0;
  const zs: number[][] = [halves[0].map(() => pick('encoder-v')), halves[1].map(() => pick('trackball'))];
  const settings = mockSettings();
  const behaviors = made.behaviors;
  const name = definition.match.studioDeviceName[0] ?? definition.name;
  return {
    name,
    async rpc(r: any) {
      await new Promise(done => setTimeout(done, 20));
      if (r.core?.getLockState !== undefined) return {core: {getLockState: 1}};
      if (r.core?.getDeviceInfo !== undefined) return {core: {getDeviceInfo: {name}}};
      if (r.keymap?.getKeymap) return {keymap: {getKeymap: {layers: structuredClone(layers), availableLayers: made.maxLayers - layers.length, maxLayerNameLength: 20 /* free slots, as ZMK counts them */}}};
      if (r.keymap?.addLayer) {
        if (layers.length >= made.maxLayers) return {keymap: {addLayer: {err: 2}}};
        const id = Math.max(...layers.map(l => l.id), ...removed.map(l => l.id)) + 1, l = {id, name: '', bindings: blank()};
        layers.push(l); return {keymap: {addLayer: {ok: {index: layers.length - 1, layer: structuredClone(l)}}}};
      }
      if (r.keymap?.removeLayer) { const [l] = layers.splice(r.keymap.removeLayer.layerIndex, 1); if (l) removed.push(l); return {keymap: {removeLayer: l ? {ok: {}} : {err: 2}}}; }
      if (r.keymap?.restoreLayer) { const {layerId, atIndex} = r.keymap.restoreLayer, i = removed.findIndex(l => l.id === layerId); if (i < 0) return {keymap: {restoreLayer: {err: 2}}}; const [l] = removed.splice(i, 1); layers.splice(atIndex, 0, l); return {keymap: {restoreLayer: {ok: structuredClone(l)}}}; }
      if (r.keymap?.moveLayer) { const {startIndex, destIndex} = r.keymap.moveLayer, [l] = layers.splice(startIndex, 1); layers.splice(destIndex, 0, l); return {keymap: {moveLayer: {ok: {layers: structuredClone(layers)}}}}; }
      if (r.keymap?.setLayerProps) { const l = layers.find(x => x.id === r.keymap.setLayerProps.layerId); if (!l) return {keymap: {setLayerProps: 2}}; l.name = r.keymap.setLayerProps.name; return {keymap: {setLayerProps: 0}}; }
      if (r.keymap?.getPhysicalLayouts) return {keymap: {getPhysicalLayouts: {activeLayoutIndex: 0, layouts: [{name, keys}]}}};
      if (r.behaviors?.listAllBehaviors) return {behaviors: {listAllBehaviors: {behaviors: Object.keys(behaviors).map(Number)}}};
      if (r.behaviors?.getBehaviorDetails) { const id = r.behaviors.getBehaviorDetails.behaviorId; return {behaviors: {getBehaviorDetails: {id, ...behaviors[id]}}}; }
      if (r.keymap?.setLayerBinding) { const {layerId, keyPosition, binding} = r.keymap.setLayerBinding; layers.find(l => l.id === layerId)!.bindings[keyPosition] = binding; return {keymap: {setLayerBinding: 0}}; }
      if (r.keymap?.checkUnsavedChanges) return {keymap: {checkUnsavedChanges: JSON.stringify(layers) !== JSON.stringify(saved)}};
      if (r.keymap?.saveChanges) { saved = structuredClone(layers); removed = []; return {keymap: {saveChanges: {ok: true}}}; }
      if (r.keymap?.discardChanges) { layers = structuredClone(saved); removed = []; return {keymap: {discardChanges: true}}; }
      throw Error('demo: unsupported request');
    },
    async custom(id: string, codec: any, request: any) {
      await new Promise(done => setTimeout(done, 15));
      if (settings[id]) return settings[id](request);
      if (id !== 'zeroshift__v1' || !modes.length) throw Error('demo: no such subsystem');
      const bytes: Uint8Array = codec.encode(request), side = bytes[1] ?? 0;
      const reply = () => { const ids = zs[side] ?? [], b = new Uint8Array(4 + ids.length * 2); b.set(ids, 4); b.set(ids, 4 + ids.length); return codec.decode(b); };
      if (bytes[0] === 0) return codec.decode(new TextEncoder().encode(JSON.stringify({model: name, central: definition.halves.find(h => h.role === 'central')?.id ?? 'right',
        left: halves[0].map(s => ({label: s.label, modes})), right: halves[1].map(s => ({label: s.label, modes}))})));
      if (bytes[0] === 2) zs[side] = [...bytes.slice(2)];
      return reply();
    },
    find: (id: string) => ((id === 'zeroshift__v1' && modes.length) || settings[id] ? {index: 9} : null),
    subscribe: () => () => {},
    onLock: () => () => {},
    onClose: () => () => {},
    async close() {},
  } as unknown as StudioSession;
}
