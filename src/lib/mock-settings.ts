/**
 * Fake runtime settings modules for the demo keyboard (キーボードなしで試す) and the tests.
 * Requests arrive as the objects the app sends; answers are what settingsClient returns ({type, value}).
 */
import {demoOldFw} from './demo-fw.ts';

type Answer = {type: string; value: any};
type Handler = (request: Record<string, any>) => Answer;

const processor = (id: number, name: string, extra: Record<string, unknown> = {}) => ({
  id, name, scaleMultiplier: 1, scaleDivisor: 1, ...(demoOldFw ? {} : {rotationDegrees: 0}), tempLayerEnabled: false, tempLayerLayer: 1,
  tempLayerActivationDelayMs: 50, tempLayerDeactivationDelayMs: 600, activeLayers: 0, axisSnapMode: 0,
  xyToScrollEnabled: false, ...(demoOldFw ? {} : {xySwapEnabled: false}), xInvert: false, yInvert: false, activeLayersTop: true, ...extra,
});

export function mockSettings(): Record<string, Handler> {
  const rotations = new Map<string, {cw: any; ccw: any}>();
  rotations.set('0/0', {cw: {behaviorId: 8, param1: 0xffff, param2: 0, tapMs: 20}, ccw: {behaviorId: 8, param1: 1, param2: 0, tapMs: 20}});
  rotations.set('1/0', {cw: {behaviorId: 8, param1: 0xffff, param2: 0, tapMs: 20}, ccw: {behaviorId: 8, param1: 1, param2: 0, tapMs: 20}});
  const processors = [processor(0, 'central'), processor(1, 'periph'),
    processor(2, 'scrl_c', {scaleDivisor: 60, xyToScrollEnabled: true, yInvert: true, activeLayers: 0x80}),
    processor(3, 'scrl_p', {scaleDivisor: 60, xyToScrollEnabled: true, yInvert: true, activeLayers: 0x80})];
  const clicks = [1, 1]; // detents per trigger (4mplelab's fork)
  const empty = {behaviorId: 0, param1: 0, param2: 0, tapMs: 0};
  const setter = (field: string, key: string) => (r: Record<string, any>) => {
    const p = processors[r.id]; if (!p) return {type: 'error', value: {message: 'no such processor'}};
    (p as Record<string, unknown>)[field] = r[key]; return {type: 'ok', value: {}};
  };
  const rip: Record<string, (r: any) => Answer> = {
    getInputProcessor: r => processors[r.id] ? {type: 'getInputProcessor', value: {processor: {...processors[r.id]}}} : {type: 'error', value: {message: 'not found'}},
    setScaleMultiplier: setter('scaleMultiplier', 'value'), setScaleDivisor: setter('scaleDivisor', 'value'),
    setActiveLayers: setter('activeLayers', 'layers'), setXInvert: setter('xInvert', 'invert'), setYInvert: setter('yInvert', 'invert'),
    setAxisSnapMode: setter('axisSnapMode', 'mode'), setTempLayerEnabled: setter('tempLayerEnabled', 'enabled'), setTempLayerLayer: setter('tempLayerLayer', 'layer'),
    setTempLayerActivationDelay: setter('tempLayerActivationDelayMs', 'activationDelayMs'), setTempLayerDeactivationDelay: setter('tempLayerDeactivationDelayMs', 'deactivationDelayMs'),
    // The ball's direction (not in a firmware from before it: ?fw=old).
    ...(demoOldFw ? {} : {setRotation: setter('rotationDegrees', 'value'), setXySwapEnabled: setter('xySwapEnabled', 'enabled')}),
    // Written in memory until saved: the saved copy comes back with a discard.
    saveAllSettings: () => { savedProcessors = structuredClone(processors); return {type: 'ok', value: {}}; },
    discardAllSettings: () => { savedProcessors.forEach((p, i) => Object.assign(processors[i], structuredClone(p))); return {type: 'ok', value: {}}; },
  };
  let savedProcessors = structuredClone(processors);
  // runtime combo / macro / tap dance: live values plus a saved copy (persist: false until save)
  const kp = (u: number) => ({behaviorId: 1, param1: 0x70000 | u, param2: 0});
  // ( and ): shift + 9 / 0, as on LisM
  let combos: any[] = [[12, 13, 0x26], [16, 17, 0x27], [0, 4, 0x2b]].map(([a, c, u], index) => ({index, name: '', keyPositions: [a, c], behavior: {...kp(u), param1: (0x02 << 24 | 0x70000 | u) >>> 0}, layerMask: 1, enabled: true, timeoutMs: 0, requirePriorIdleMs: 0, slowReleaseOverride: 0, source: 1}));
  let savedCombos = structuredClone(combos);
  let comboGlobal = {timeoutMs: 50, slowRelease: false, maxCombo: 16, requirePriorIdleMs: 0}, savedComboGlobal = {...comboGlobal};
  let macros: any[] = [{slot: 0, name: '署名', steps: [{keyTapSequence: {packedKeys: [0x80 | 0x0b, 0x0c]}}, {delay: {delayMs: 30}}]}];
  let savedMacros = structuredClone(macros);
  let macroTapMs = 30, savedMacroTapMs = 30;
  let tds: any[] = [{index: 0, name: 'Q / 2回 Esc', config: {singleBinding: kp(0x14), doubleBinding: kp(0x29)}}];
  let savedTds = structuredClone(tds);
  let tdIntervalMs = 200, savedTdIntervalMs = 200;
  const ble: any[] = [{name: '仕事の Mac', address: 'D4:3A:2C:00:00:91', isOpen: false, isConnected: true, isActive: true},
    {name: 'iPad', address: '7C:1E:52:00:00:0A', isOpen: false, isConnected: false, isActive: false},
    ...[2, 3, 4].map(() => ({name: '', address: '', isOpen: true, isConnected: false, isActive: false}))];
  const ht = (tappingTermMs: number, flavor: number) => ({tappingTermMs, quickTapMs: tappingTermMs === 300 ? 0 : 300, requirePriorIdleMs: 0, flavor, retroTap: false, holdWhileUndecided: false, holdWhileUndecidedLinger: false, holdTriggerOnRelease: false});
  const holdTaps = [{name: 'mod_tap', defaults: ht(300, 1), current: ht(300, 1)}, {name: 'layer_tap', defaults: ht(200, 2), current: ht(200, 2)}];
  let holdSaved = structuredClone(holdTaps.map(x => x.current));
  // zmk-vfx-status-led, with LisM's values (battery 30 / 20 / 10 %).
  const ledDefaults = {brightness: 100, showMs: 2000, batteryHigh: 30, batteryLow: 20, batteryCritical: 10,
    batteryColorHigh: 0x00ff00, batteryColorMedium: 0xffff00, batteryColorLow: 0xff0000, batteryColorCritical: 0xff0000,
    connColorConnected: 0x0000ff, connColorAdvertising: 0xffff00, connColorDisconnected: 0xff0000, connColorUsb: 0x00ffff, connShowUsb: false,
    chargeMode: 1, chargeColor: 0xff0000, chargeHigh: 80, chargeLow: 20, chargeCritical: 5,
    chargeColorHigh: 0x00ff00, chargeColorMedium: 0xffff00, chargeColorLow: 0xff0000, chargeColorCritical: 0xff00ff,
    layerMode: 0, layerShowMs: 300, layerColors: [0, 0, 0, 0, 0, 0, 0, 0], layerPeripheral: false,
    connShowMs: 2000, criticalMs: 300, criticalBlinks: 3, criticalRepeatMin: 0,
    capsColor: 0, studioColor: 0, chargeFullColor: 0x00ff00, steadyBrightness: 30, connProfileBlinks: false};
  let led = structuredClone(ledDefaults), ledSaved = structuredClone(ledDefaults);
  const watchdog = {
    right: [{id: 2, source: 0, type: 0, bootOrdinal: 14, uptimeS: 1260, freeze: {channelId: 0, queueName: 'sysworkq'}}] as object[],
    left: [{id: 1, source: 1, type: 1, bootOrdinal: 9, uptimeS: 75, fatal: {reason: 2, pc: 0x2f1c4, lr: 0x2f0a1, threadName: 'sysworkq'}}] as object[],
  };
  let priority = 0, activity = {idleMs: 300000, sleepMs: 1800000, source: 0};
  const ok = (kind = 'status') => ({type: kind, value: {affectedCount: 1}});
  // A name or text longer than the module's message holds: the request cannot be read (as the firmware answers).
  const bytes = (v: string) => new TextEncoder().encode(v ?? '').length, unreadable = {type: 'error', value: {message: 'Failed to decode request'}};
  const endpoints = [{index: 1, isUsb: true, bleProfileIndex: 0, value: -1}, ...[0, 1, 2, 3, 4].map(i => ({index: 2 + i, isUsb: false, bleProfileIndex: i, value: -1}))];
  // zmk-feature-endpoint-layout-shift: bit 0 US -> JIS, bit 1 the Ctrl swap; profile 2 (index 3) is an office PC set to JIS.
  const shiftMasks = new Map(endpoints.map(e => [e.index, e.index === 3 ? 1 : 0]));
  let shiftNow = shiftMasks.get(2) ?? 0;
  const osLayers = [-1, -1, -1, -1, -1, -1];
  const osProfiles = [3, 5, 0, 0, 0].map((detected, index) => ({index, bonded: index < 2, connected: index === 0, detected, override: 0, effective: detected}));
  // As runtime-macro stores a macro: a version byte, then per step an opcode and base-128 numbers (a text step: its keys).
  const varint = (n: number) => { let len = 1; n >>>= 0; while (n >= 0x80) { n >>>= 7; len++; } return len; };
  const size = (m: any) => 1 + m.steps.reduce((sum: number, s: any) => { const b = s.tap ?? s.down ?? s.up; return sum + 1 + (s.delay ? varint(s.delay.delayMs ?? 0)
    : s.keyTapSequence ? varint(s.keyTapSequence.packedKeys?.length ?? 0) + (s.keyTapSequence.packedKeys?.length ?? 0) : varint(b?.behaviorId ?? 0) + varint(b?.param1 ?? 0) + varint(b?.param2 ?? 0)); }, 0);
  // After every write the macro must fit: 64 actions queued to play (a text step's keys each are one), 256 bytes, and
  // every macro with its name in the pool. The module's answer to each is the pool's.
  const actions = (m: any) => m.steps.reduce((n: number, s: any) => n + (s.keyTapSequence ? s.keyTapSequence.packedKeys?.length ?? 0 : 1), 0);
  const poolFull = {type: 'error', value: {message: 'Macro pool full: delete or shrink another macro'}}, outOfRange = {type: 'error', value: {message: 'Runtime macro RPC failed: -34'}};
  const one = (request: Record<string, any>) => Object.entries(request)[0] as [string, any];
  return {
    cormoran__runtime_combo: request => {
      const [kind, r] = one(request);
      if (kind === 'getGlobalSettings') return {type: kind, value: {settings: comboGlobal}};
      if (kind === 'listCombos') return {type: kind, value: {combos: structuredClone(combos).sort((a, b) => a.index - b.index)}};
      if (kind === 'getCombo') { const c = combos.find(x => x.index === r.index); return {type: kind, value: {combo: c ?? {index: r.index, source: 0, keyPositions: []}}}; }
      if (kind === 'setCombo') { const c = {...(combos.find(x => x.index === r.index) ?? {name: ''}), ...r, behavior: r.behavior, source: 3}; delete c.persist; combos = [...combos.filter(x => x.index !== r.index), c]; return ok(); }
      if (kind === 'setComboName') { if (bytes(r.name) > 63) return unreadable; const c = combos.find(x => x.index === r.index); if (c) c.name = r.name; return ok(); }
      // As runtime-combo does: a deleted combo stays as a disabled override (it keeps a keymap default off).
      if (kind === 'deleteCombo') { combos = combos.map(x => (x.index === r.index ? {...x, enabled: false, source: 2} : x)); return ok(); }
      if (kind === 'setTimeoutMs') { comboGlobal = {...comboGlobal, timeoutMs: r.timeoutMs}; return ok(); }
      if (kind === 'setRequirePriorIdleMs') { comboGlobal = {...comboGlobal, requirePriorIdleMs: r.requirePriorIdleMs}; return ok(); }
      if (kind === 'save') { savedCombos = structuredClone(combos); savedComboGlobal = {...comboGlobal}; return ok(); }
      if (kind === 'discard') { combos = structuredClone(savedCombos); comboGlobal = {...savedComboGlobal}; return ok(); }
      return ok();
    },
    cormoran__runtime_macro: request => {
      const [kind, r] = one(request);
      if (kind === 'listMacros') return {type: kind, value: {macros: macros.map(m => ({slot: m.slot, name: m.name, encodedSize: size(m), hasUnsavedChanges: false})), maxMacroBytes: 256, maxNameLength: 24}};
      if (kind === 'getMacroGlobalSettings') return {type: kind, value: {settings: {tapMs: macroTapMs, maxEntries: 8, keyPressBehaviorId: 1, poolBytesTotal: 1024, poolBytesUsed: macros.reduce((n, m) => n + size(m) + bytes(m.name), 0)}}};
      if (kind === 'getMacro') { const m = macros.find(x => x.slot === r.slot); return m ? {type: kind, value: {macro: {...m, encodedSize: size(m)}}} : {type: 'error', value: {message: 'no macro'}}; }
      if ((kind === 'createMacro' && bytes(r.name) > 24) || (kind === 'renameMacro' && bytes(r.newName) > 24)) return {type: 'error', value: {message: 'Macro name too long'}};
      if (kind === 'setMacroStep' && (r.step.keyTapSequence?.packedKeys?.length ?? 0) > 64) return unreadable;
      if (kind === 'createMacro' && macros.some(m => m.name === r.name)) return {type: 'error', value: {message: 'Macro already exists'}};
      if (kind === 'createMacro') { const slot = [0, 1, 2, 3, 4, 5, 6, 7].find(i => !macros.some(m => m.slot === i)); macros.push({slot, name: r.name, steps: []}); return ok(); }
      if (kind === 'deleteMacro') { macros = macros.filter(m => m.name !== r.name); savedMacros = savedMacros.filter(m => m.name !== r.name); return ok(); }
      if (kind === 'renameMacro') { const m = macros.find(x => x.name === r.oldName); if (m) m.name = r.newName; return ok(); }
      if (kind === 'setMacroStepCount' || kind === 'setMacroStep') {
        const m = macros.find(x => x.slot === r.slot), was = m.steps;
        if (kind === 'setMacroStepCount' ? r.stepCount > 64 : r.stepIndex >= was.length) return outOfRange;
        m.steps = kind === 'setMacroStepCount' ? [...was.slice(0, r.stepCount), ...Array.from({length: Math.max(0, r.stepCount - was.length)}, () => ({delay: {delayMs: 0}}))] : was.map((s: unknown, i: number) => (i === r.stepIndex ? r.step : s));
        if (actions(m) > 64 || size(m) > 256 || macros.reduce((n, x) => n + size(x) + bytes(x.name), 0) > 1024) { m.steps = was; return poolFull; }
        return ok();
      }
      if (kind === 'setTapMs') { macroTapMs = r.tapMs; return ok(); }
      if (kind === 'saveMacros') { savedMacros = structuredClone(macros); savedMacroTapMs = macroTapMs; return ok(); }
      // like the module: a macro made since the save is kept, empty (only deleteMacro removes it)
      if (kind === 'discardMacros') { macros = [...structuredClone(savedMacros), ...macros.filter(m => !savedMacros.some(x => x.slot === m.slot)).map(m => ({...m, steps: []}))]; macroTapMs = savedMacroTapMs; return ok(); }
      return ok();
    },
    cormoran__runtime_tapdance: request => {
      const [kind, r] = one(request);
      if (kind === 'getGlobal') return {type: 'global', value: {intervalMs: tdIntervalMs, maxEntries: 16, usedEntries: tds.length, maxNameLength: 24}};
      if (kind === 'list') return {type: kind, value: {entries: tds.map(t => ({index: t.index, name: t.name})), hasMore: false}};
      if (kind === 'get') { const t = tds.find(x => x.index === r.index); return {type: 'state', value: {...t, intervalMs: tdIntervalMs}}; }
      if (kind === 'setInterval') { tdIntervalMs = r.intervalMs; return ok(); }
      // (The module reports 24 as its limit; its messages hold 23.)
      if ((kind === 'create' || kind === 'rename') && bytes(r.name) > 23) return unreadable;
      if (kind === 'create' && tds.some(t => t.name === r.name)) return {type: 'error', value: {message: 'Tap dance already exists'}};
      if (kind === 'create') { const index = Array.from({length: 16}, (_, i) => i).find(i => !tds.some(t => t.index === i)); tds.push({index, name: r.name, config: {}}); return ok(); }
      if (kind === 'set') { const t = tds.find(x => x.index === r.index); t.config[['singleBinding', 'doubleBinding', 'tripleBinding'][r.tapCount - 1]] = r.binding; return ok(); }
      if (kind === 'rename') { const t = tds.find(x => x.index === r.index); t.name = r.name; return ok(); }
      if (kind === 'delete') { tds = tds.filter(t => t.index !== r.index); savedTds = savedTds.filter(t => t.index !== r.index); return ok(); }
      if (kind === 'save') { savedTds = structuredClone(tds); savedTdIntervalMs = tdIntervalMs; return ok(); }
      if (kind === 'discard') { tds = structuredClone(savedTds); tdIntervalMs = savedTdIntervalMs; return ok(); }
      return ok();
    },
    cormoran_ble: request => {
      const [kind, r] = one(request);
      if (kind === 'getProfiles') return {type: kind, value: {maxProfiles: 5, profiles: ble.map((x, index) => ({index, ...x}))}};
      if (kind === 'getSplitInfo') return {type: kind, value: {info: {isSplit: true, isCentral: true, peripheralConnected: true}}};
      if (kind === 'getOutputPriority') return {type: kind, value: {priority}};
      if (kind === 'setOutputPriority') { priority = r.priority; return {type: kind, value: {success: true}}; }
      if (kind === 'switchProfile') { ble.forEach((x, i) => { x.isActive = i === r.index; x.isConnected = i === r.index && !x.isOpen; }); return {type: kind, value: {success: true}}; }
      if (kind === 'setProfileName') { if (bytes(r.name) > 31) return unreadable; ble[r.index].name = r.name; return {type: kind, value: {success: true}}; }
      if (kind === 'unpairProfile') { ble[r.index] = {name: '', address: '', isOpen: true, isConnected: false, isActive: ble[r.index].isActive}; return {type: kind, value: {success: true}}; }
      return {type: kind, value: {success: true}};
    },
    zmk__device_info: () => ({type: 'deviceInfo', value: {build: {zmkConfigVersion: 'a1b2c3d', zmkConfigDirty: false, buildTimestamp: '2026-08-01T00:00:00Z', board: 'xiao_ble', zmkVersion: '0.3'}}}),
    zmk__settings: request => {
      const [kind, r] = one(request);
      if (kind === 'getActivitySettings') return {type: kind, value: {settings: activity}};
      if (kind === 'setActivitySettings') { activity = {...r.settings}; return {type: kind, value: {success: true}}; }
      return {type: kind, value: {}};
    },
    // zmk-feature-default-layer: USB and 5 BLE profiles, none set; a layer per OS (0 unknown … 5 Android).
    cormoran__default_layer: request => {
      const kind = Object.keys(request)[0], r = request[kind];
      if (kind === 'setEndpointLayer') { const e = endpoints.find(x => x.index === r.endpointIndex); if (e) e.value = r.value; }
      if (kind === 'setOsLayer') osLayers[r.os] = r.value;
      return {type: 'state', value: {endpoints: endpoints.map(e => ({...e})), osLayers: osLayers.map((value, os) => ({os, value})), activeEndpointIndex: 2, currentOs: 2, resolvedLayer: -1, layerCount: 16, osDetectionAvailable: true}};
    },
    // zmk-feature-os-detection: profile 1 is a Mac, 2 an iPad (OS: 1 unknown … 6 Android, 0 auto).
    cormoran__os_detection: request => {
      const kind = Object.keys(request)[0], r = request[kind];
      if (kind === 'setBleOverride') { const p = osProfiles[r.profileIndex]; if (p) { p.override = r.os > 1 ? r.os : 0; p.effective = p.override || p.detected; } return {type: 'setBleOverride', value: {profile: {...p}}}; }
      return {type: 'state', value: {usb: {connected: false, detected: 0}, bleProfiles: osProfiles.map(p => ({...p})), activeProfileIndex: 0, currentEffective: osProfiles[0].effective}};
    },
    keeb__endpoint_layout_shift: request => {
      const [kind, r] = one(request);
      if (kind === 'setEndpoint') { shiftMasks.set(r.endpointIndex, r.mask); if (r.endpointIndex === 2) shiftNow = r.mask; }
      if (kind === 'setCurrent') shiftNow = r.mask;
      return {type: 'state', value: {maps: ['layout_shift_map_us_to_jis', 'layout_shift_map_swap_ctrl_cmd'], activeEndpointIndex: 2, currentMask: shiftNow,
        endpoints: endpoints.map(e => ({index: e.index, isUsb: e.isUsb, bleProfileIndex: e.bleProfileIndex, mask: shiftMasks.get(e.index) ?? 0}))}};
    },
    keeb__hold_tap: request => {
      const [kind, r] = one(request);
      const h = holdTaps.find(x => x.name === r?.name);
      if (kind === 'set' && h) h.current = {...r.params};
      if (kind === 'reset' && h) h.current = {...h.defaults};
      if (kind === 'save') holdSaved = structuredClone(holdTaps.map(x => x.current));
      if (kind === 'discard') holdTaps.forEach((x, i) => { x.current = {...holdSaved[i]}; });
      return {type: 'state', value: {holdTaps: structuredClone(holdTaps), hasUnsavedChanges: JSON.stringify(holdTaps.map(x => x.current)) !== JSON.stringify(holdSaved), minMs: 50, maxMs: 2000}};
    },
    // zmk-feature-watchdog: a sample record on each half (the right one froze, the left one restarted after a stack overflow).
    cormoran__watchdog: request => {
      const [kind, r] = one(request);
      if (kind === 'listIncidents') { const list = r.source ? watchdog.left : watchdog.right; return {type: 'incidentPage', value: {incidents: list, total: list.length, startIndex: 0}}; }
      if (kind === 'deleteIncidents') { if (r.source) watchdog.left = []; else watchdog.right = []; return {type: 'deleteResult', value: {deleted: 1}}; }
      return {type: 'status', value: {capacity: 16, stored: 1, droppedSinceBoot: 0, recordingStopped: false}};
    },
    keeb__status_led: request => {
      const [kind, r] = one(request);
      // As the module: its message holds 16 layer colours (more cannot be read); a place not sent is turned off.
      if (kind === 'set' && (r.config.layerColors?.length ?? 0) > 16) return unreadable;
      if (kind === 'set') led = {...ledDefaults, ...structuredClone(r.config), layerColors: ledDefaults.layerColors.map((_, i) => r.config.layerColors?.[i] ?? 0)};
      if (kind === 'reset') led = structuredClone(ledDefaults);
      // (set and reset with persist are kept over power-off at once, as save keeps what was tried.)
      if (kind === 'save' || ((kind === 'set' || kind === 'reset') && r.persist)) ledSaved = structuredClone(led);
      if (kind === 'discard') led = structuredClone(ledSaved);
      return {type: 'state', value: {current: structuredClone(led), defaults: structuredClone(ledDefaults), info: {pwm: true, chargeInput: true, charging: false, layerCount: 8, split: true, caps: true, chargeFull: false},
        hasUnsavedChanges: JSON.stringify(led) !== JSON.stringify(ledSaved)}};
    },
    cormoran_rsr: request => {
      const [kind, r] = Object.entries(request)[0] as [string, any];
      if (kind === 'getSensors') return {type: 'getSensors', value: {sensors: demoOldFw ? [{index: 0, name: 'left'}, {index: 1, name: 'right'}] : [{index: 0, name: 'left', clicks: clicks[0]}, {index: 1, name: 'right', clicks: clicks[1]}]}};
      if (kind === 'setSensorClicks') { clicks[r.sensorIndex] = r.clicks; return {type: kind, value: {success: true}}; }
      if (kind === 'getAllLayerBindings') return {type: kind, value: {bindings: Array.from({length: 8}, (_, layer) => ({layer, cwBinding: rotations.get(`${r.sensorIndex}/${layer}`)?.cw ?? empty, ccwBinding: rotations.get(`${r.sensorIndex}/${layer}`)?.ccw ?? empty}))}};
      const key = `${r.sensorIndex}/${r.layer}`, cur = rotations.get(key) ?? {cw: empty, ccw: empty};
      rotations.set(key, kind === 'setLayerCwBinding' ? {...cur, cw: r.binding} : {...cur, ccw: r.binding});
      return {type: kind, value: {success: true}};
    },
    cormoran_rip: request => { const [kind, r] = Object.entries(request)[0] as [string, any]; return rip[kind]?.(r) ?? {type: 'error', value: {message: `mock: ${kind}`}}; },
  };
}
