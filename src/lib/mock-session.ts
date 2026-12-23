import type {StudioSession} from '@4mplelab/keebline-zmk';
import type {KeyboardDefinition} from './definitions';
import {mockSettings} from './mock-settings';
import {param} from './shipped-keymap';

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
  mt: {displayName: 'Mod-Tap', metadata: [{param1: hid, param2: hid}]},
  msc: {displayName: 'Mouse Scroll', metadata: [{param1: [{name: 'Scroll', range: {min: 0, max: 0xffffffff}}], param2: []}]},
  // A hold-tap reports its hold behavior's first choices as param1 and its tap behavior's as param2 (here &none).
  bt_hold: {displayName: 'BT Hold', metadata: [{param1: [{name: 'Clear', constant: 0}, {name: 'Next', constant: 1}, {name: 'Previous', constant: 2}, {name: 'Clear All', constant: 4}], param2: []}]},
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
  els_jis_tog: {displayName: 'US/JIS', metadata: []},
  els_jis_on: {displayName: 'JIS', metadata: []},
  els_jis_off: {displayName: 'US', metadata: []},
  els_swap_tog: {displayName: 'Swap', metadata: []},
  els_swap_on: {displayName: 'Swap On', metadata: []},
  els_swap_off: {displayName: 'Swap Off', metadata: []},
};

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

let sessions = 0;

/**
 * `pause`: false answers without the demo's pauses (the tests).
 * `restart`: as switching the keyboard off and on — what was only tried on its keymap is gone.
 */
export function mockSession(definition: KeyboardDefinition, pause = true): StudioSession & {restart: () => void} {
  const wait = (ms: number) => new Promise(done => setTimeout(done, pause ? ms : 0));
  const keys = definition.layout ?? [];
  const made = demoKeymap(definition, keys.length);
  const trans: Binding = {behaviorId: made.ids.get('trans')!, param1: 0, param2: 0};
  /*
   * The keymap, as ZMK keeps it. Every layer id has its keys and its name in memory, in the keymap or not: a layer
   * taken out keeps both, and adding a layer puts the lowest free id back in as it is. Saving stores the order, the
   * keys written since and the names changed since; 破棄 loads those again — a name changed and never saved has none
   * to load, and stays as it was tried until the keyboard restarts. Only the order and the keys written count as
   * unsaved: a name does not.
   */
  type Layer = {id: number; name: string; bindings: Binding[]};
  const stock: Layer[] = Array.from({length: Math.max(made.maxLayers, made.layers.length)}, (_, id) => made.layers[id] ?? {id, name: '', bindings: keys.map(() => trans)});
  const memory = structuredClone(stock);
  let order = made.layers.map(l => l.id);
  let kept = {order: [...order], keys: stock.map(l => structuredClone(l.bindings))};
  const names = new Map<number, string>(), written = new Set<string>(), renamed = new Set<number>();
  const shown = (id: number) => structuredClone(memory[id]);
  /** What was saved, in memory again. `all`: after a restart, when the names start from the firmware's too. */
  const load = (all: boolean) => {
    order = [...kept.order];
    for (const l of memory) { l.bindings = structuredClone(kept.keys[l.id]); if (all) l.name = stock[l.id].name; if (names.has(l.id)) l.name = names.get(l.id)!; }
    written.clear(); renamed.clear();
  };
  // ZeroShift: what each half has saved, and what is running (the demo switches at once, as if restarted).
  const modes = (definition.modules ?? []).map(m => [m.zeroshiftMode, m.name]);
  const halves = (['left', 'right'] as const).map(side => definition.slots.filter(s => s.half === side));
  const pick = (type: string) => definition.modules?.find(m => m.type === type)?.zeroshiftMode ?? 0;
  const zs: number[][] = [halves[0].map(() => pick('encoder-v')), halves[1].map(() => pick('trackball'))];
  const settings = mockSettings();
  const behaviors = made.behaviors;
  const name = definition.match.studioDeviceName[0] ?? definition.name;
  // Its own serial, as ZMK gives the chip's: by it the app knows the same keyboard again.
  const serial = Uint8Array.of(0x4b, 0x53, ++sessions >> 8 & 0xff, sessions & 0xff);
  return {
    name, serial: Array.from(serial, b => b.toString(16).padStart(2, '0')).join('').toUpperCase(),
    async rpc(r: any) {
      await wait(20);
      if (r.core?.getLockState !== undefined) return {core: {getLockState: 1}};
      if (r.core?.getDeviceInfo !== undefined) return {core: {getDeviceInfo: {name, serialNumber: serial}}};
      if (r.keymap?.getKeymap) return {keymap: {getKeymap: {layers: order.map(shown), availableLayers: memory.length - order.length, maxLayerNameLength: 20 /* free slots, as ZMK counts them */}}};
      if (r.keymap?.addLayer) {
        const id = memory.findIndex(l => !order.includes(l.id));
        if (id < 0) return {keymap: {addLayer: {err: 2}}};
        order.push(id); return {keymap: {addLayer: {ok: {index: order.length - 1, layer: shown(id)}}}};
      }
      if (r.keymap?.removeLayer) { const [id] = order.splice(r.keymap.removeLayer.layerIndex, 1); return {keymap: {removeLayer: id === undefined ? {err: 2} : {ok: {}}}}; }
      if (r.keymap?.restoreLayer) {
        // As ZMK (app/src/keymap.c, zmk_keymap_restore_layer): the layer goes in at that place whether it is in the
        // keymap already or not — one that is is in it twice then — and with every place taken the last one falls out.
        const {layerId, atIndex} = r.keymap.restoreLayer;
        if (!memory[layerId]) return {keymap: {restoreLayer: {err: 1}}};
        if (atIndex >= memory.length) return {keymap: {restoreLayer: {err: 2}}};
        order.splice(atIndex, 0, layerId); order.length = Math.min(order.length, memory.length);
        return {keymap: {restoreLayer: {ok: shown(layerId)}}};
      }
      if (r.keymap?.moveLayer) { const {startIndex, destIndex} = r.keymap.moveLayer, [id] = order.splice(startIndex, 1); order.splice(destIndex, 0, id); return {keymap: {moveLayer: {ok: {layers: order.map(shown)}}}}; }
      if (r.keymap?.setLayerProps) {
        // A name of 20 bytes or more cannot be read: the keyboard does not answer, and the app gives up after a while.
        if (new TextEncoder().encode(r.keymap.setLayerProps.name ?? '').length >= 20) throw Error('mock: no answer (a layer name of 20 bytes or more cannot be read)');
        // A layer is named by its id, also while it is out of the keymap. An empty name is not one to set: the answer is OK and nothing changes.
        const {layerId, name: to} = r.keymap.setLayerProps, l = memory[layerId];
        if (!l) return {keymap: {setLayerProps: 2}};
        if (to) { l.name = to; renamed.add(layerId); }
        return {keymap: {setLayerProps: 0}};
      }
      if (r.keymap?.getPhysicalLayouts) return {keymap: {getPhysicalLayouts: {activeLayoutIndex: 0, layouts: [{name, keys}]}}};
      if (r.behaviors?.listAllBehaviors) return {behaviors: {listAllBehaviors: {behaviors: Object.keys(behaviors).map(Number)}}};
      if (r.behaviors?.getBehaviorDetails) { const id = r.behaviors.getBehaviorDetails.behaviorId; return {behaviors: {getBehaviorDetails: {id, ...behaviors[id]}}}; }
      if (r.keymap?.setLayerBinding) {
        const {layerId, keyPosition, binding} = r.keymap.setLayerBinding, l = memory[layerId], has = l.bindings[keyPosition];
        // (A key written as it already is, is no change; one written and written back still counts as written.)
        if (has.behaviorId !== binding.behaviorId || has.param1 !== binding.param1 || has.param2 !== binding.param2) { l.bindings[keyPosition] = binding; written.add(`${layerId}:${keyPosition}`); }
        return {keymap: {setLayerBinding: 0}};
      }
      if (r.keymap?.checkUnsavedChanges) return {keymap: {checkUnsavedChanges: written.size > 0 || order.join() !== kept.order.join()}};
      if (r.keymap?.saveChanges) {
        kept = {order: [...order], keys: memory.map(l => structuredClone(l.bindings))};
        for (const id of renamed) names.set(id, memory[id].name);
        written.clear(); renamed.clear();
        return {keymap: {saveChanges: {ok: true}}};
      }
      if (r.keymap?.discardChanges) { load(false); return {keymap: {discardChanges: true}}; }
      throw Error('demo: unsupported request');
    },
    restart() { load(true); },
    async custom(id: string, codec: any, request: any) {
      await wait(15);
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
  } as unknown as StudioSession & {restart: () => void};
}
