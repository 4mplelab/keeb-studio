import type {ZmkBehavior, ZmkBinding, ZmkParameter} from '@4mplelab/keebline-zmk';
import {Pick} from './ui/select';
import {KeyPicker} from './KeyPicker';
import {t} from '../lib/i18n';
import {cap} from './keycap';

/** Any behavior the firmware lists, with inputs made from its parameter descriptions. Each change applies at once. */
export function ParamEditor({binding, behaviors, layers, onChange}: {
  binding: ZmkBinding; behaviors: ZmkBehavior[]; layers: {id: number; name: string}[]; onChange: (b: ZmkBinding) => void;
}) {
  const behavior = behaviors.find(b => b.id === binding.behaviorId);
  const sets = behavior?.metadata ?? [];
  const param1 = sets.flatMap(s => s.param1);
  const set = sets.find(s => s.param1.some(p => accepts(p, binding.param1))) ?? sets[0];
  const sorted = [...behaviors].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted">{t('動作')}</span>
        {/* -1: nothing chosen yet (behavior ids are 0 and up). */}
        <Pick label={t('動作')} value={behavior ? binding.behaviorId : -1} className="w-full"
          onPick={id => { const b = behaviors.find(x => x.id === id); if (b) onChange(initial(b, binding, layers)); }}
          options={[...(behavior ? [] : [[-1, t('選んでください')] as const]), ...sorted.map(b => [b.id, `${b.name}${b.alias ? `（&${b.alias}）` : ''}`] as const)]} />
      </label>
      {behavior && ['msc', 'mmv', 'mkp'].includes(behavior.alias) ? <Pointing alias={behavior.alias} value={binding.param1} onChange={v => onChange({...binding, param1: v, param2: 0})} /> : null}
      {behavior && !['msc', 'mmv', 'mkp'].includes(behavior.alias) && param1.length > 0 && <Param label={t('パラメーター 1')} choices={param1} value={binding.param1} layers={layers}
        onChange={v => { const next = sets.find(s => s.param1.some(p => accepts(p, v))); onChange({...binding, param1: v, param2: first(next?.param2 ?? [], binding.param2, layers)}); }} />}
      {behavior && !['msc', 'mmv', 'mkp'].includes(behavior.alias) && (set?.param2.length ?? 0) > 0 && <Param label={t('パラメーター 2')} choices={set!.param2} value={binding.param2} layers={layers}
        onChange={v => onChange({...binding, param2: v})} />}
    </div>
  );
}

/** A valid starting value: the first choice, keeping a key or layer that still fits. */
function first(choices: ZmkParameter[], previous: number, layers: {id: number}[]) {
  const c = choices.find(p => !p.nil);
  if (!c) return 0;
  if (c.constant !== undefined) return c.constant;
  if (c.range) return Math.min(c.range.max, Math.max(c.range.min, previous));
  if (c.layerId) return layers.some(l => l.id === previous) ? previous : layers[0]?.id ?? 0;
  return previous & 0xffffff && previous >>> 16 ? previous : 0x70004; // A
}

export function initial(behavior: ZmkBehavior, from: ZmkBinding, layers: {id: number}[]): ZmkBinding {
  const set = behavior.metadata[0];
  const param1 = first(set?.param1 ?? [], from.param1, layers);
  const match = behavior.metadata.find(s => s.param1.some(p => accepts(p, param1))) ?? set;
  return {behaviorId: behavior.id, param1, param2: first(match?.param2 ?? [], from.param2, layers)};
}

function accepts(p: ZmkParameter, value: number) {
  if (p.constant !== undefined) return p.constant === value;
  if (p.range) return value >= p.range.min && value <= p.range.max;
  return !!(p.hidUsage || p.layerId);
}

function Param({label, choices, value, layers, onChange}: {
  label: string; choices: ZmkParameter[]; value: number; layers: {id: number; name: string}[]; onChange: (value: number) => void;
}) {
  const hid = choices.find(c => c.hidUsage), layer = choices.find(c => c.layerId), range = choices.find(c => c.range);
  const constants = choices.filter(c => c.constant !== undefined);
  if (choices.every(c => c.nil)) return null;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <span className="text-muted">{label}{constants.length === 0 && choices[0]?.name ? `：${choices[0].name}` : ''}</span>
      {hid && <KeyPicker value={value} onPick={onChange} />}
      {layer && (
        <Pick label={label} value={value} onPick={onChange} className="w-full" options={layers.map((l, i) => [l.id, `${i} ${l.name}`] as const)} />
      )}
      {constants.length > 0 && (
        <Pick label={label} value={value} onPick={onChange} className="w-full"
          options={[...(constants.some(c => c.constant === value) ? [] : [[value, String(value)] as const]), ...constants.map(c => [c.constant as number, c.name] as const)]} />
      )}
      {range && (
        <input type="number" className="w-24 rounded border border-line bg-ground px-2 py-1.5" min={range.range!.min} max={range.range!.max}
          value={value} onChange={e => onChange(Math.min(range.range!.max, Math.max(range.range!.min, Number(e.target.value) || 0)))} />
      )}
    </div>
  );
}

const s16 = (v: number) => (v & 0x8000 ? (v & 0xffff) - 0x10000 : v & 0xffff);
const y = (v: number) => (v & 0xffff) >>> 0, x = (v: number) => ((v & 0xffff) << 16) >>> 0;

/**
 * One scroll step of a newly chosen scroll: the connected keyboard's own (keyboard.json `demo.scroll`, LisM 200),
 * so a scroll chosen here moves as much as the firmware's. ZMK's default (10) when the keyboard does not say.
 */
let scrollStep = 10;
export function setScrollStep(n: number | undefined) { scrollStep = n && n > 0 ? n : 10; }

/** A mouse behavior's first value: left click, pointer up, scroll up. */
export const pointingStart = (alias: string) => (alias === 'mkp' ? 1 : alias === 'mmv' ? y(-600) : y(scrollStep));
/** Mouse scroll / move by direction, and mouse buttons, instead of raw numbers (ZMK pointing values). */
export function Pointing({alias, value, onChange}: {alias: string; value: number; onChange: (v: number) => void}) {
  // Key caps, as the keys of the key picker.
  const chip = (on: boolean) => `${cap(on).className} h-10 min-w-10 px-3 text-[13px]`;
  if (alias === 'mkp') {
    const buttons = [[t('左クリック'), 1], [t('右クリック'), 2], [t('中クリック'), 4], [t('戻る'), 8], [t('進む'), 16]] as const;
    return <div className="flex flex-wrap gap-1.5 pb-1">{buttons.map(([label, v]) => <button key={v} className={chip(value === v)} onClick={() => onChange(v)}>{label}</button>)}</div>;
  }
  const lo = s16(value), hi = s16(value >>> 16), size = Math.max(Math.abs(lo), Math.abs(hi)) || (alias === 'msc' ? scrollStep : 600);
  const up = alias === 'msc' ? 1 : -1;
  const dirs = [['↑', y(up * size)], ['↓', y(-up * size)], ['←', x(-size)], ['→', x(size)]] as const;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {dirs.map(([label, v]) => <button key={label} aria-label={`${alias === 'msc' ? t('スクロール') : t('移動')} ${label}`} className={`${chip(value >>> 0 === v)} w-[42px]`} onClick={() => onChange(v)}>{label}</button>)}
        <span className="ml-1.5 text-help text-muted">{alias === 'msc' ? t('スクロール') : t('ポインターの移動')}</span>
      </div>
      <label className="flex items-center gap-2 text-[13px]">
        <span className="text-muted">{t('1 回の量')}</span>
        <input type="number" min={1} max={32767} value={size} className="w-24 rounded border border-line bg-ground px-2 py-1 text-right"
          onChange={e => { const n = Math.min(32767, Math.max(1, Number(e.target.value) || 1)); onChange(lo ? y(Math.sign(lo) * n) : x(Math.sign(hi || 1) * n)); }} />
      </label>
    </div>
  );
}
