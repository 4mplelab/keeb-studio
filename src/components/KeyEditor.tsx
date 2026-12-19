import type {ZmkBehavior, ZmkBinding} from '@4mplelab/keebline-zmk';
import {availableRoles, behaviorFor, friendlyLabel, layerKinds, modifierKeys, otherBehaviors, otherGroups, roleOf, roleOfBehavior, toRole, type Notation, type RoleId} from '../lib/roles';
import {KeyPicker} from './KeyPicker';
import {ParamEditor, Pointing, initial, pointingStart} from './ParamEditor';
import {t} from '../lib/i18n';
import {Tip} from './ui/tooltip';
import {GlyphText} from './GlyphText';
import {LAYOUT_KEYS, layoutKeyOf} from '../lib/layout-shift';

export interface KeyEditorProps {
  title: string; place: string; code: string; binding: ZmkBinding; behaviors: ZmkBehavior[];
  layers: {id: number; name: string}[]; notation: Notation; compact?: boolean;
  /** Fill the parent's height (under the keymap): the role list and the detail each scroll down to its bottom. */
  fill?: boolean;
  /** The macros / tap dances made on the keyboard (number → name), for the マクロ / タップダンス roles. */
  entries?: {macro: Map<number, string>; tapdance: Map<number, string>};
  /** Opens コンボ・マクロ on that macro / tap dance (null: none chosen), to add, change or delete one there. */
  onOpenEntry?: (kind: 'macro' | 'tapdance', n: number | null) => void;
  /** `advance`: the tap key was chosen, so the selection may move to the next key. */
  onChange: (binding: ZmkBinding, advance: boolean) => void; onClose: () => void;
  /** Where this panel opens (wide screens): switched from the panel itself, also in 設定. */
  dock?: {value: Dock; onPick: (d: Dock) => void; options?: Dock[]};
  /** Roles not offered here (an encoder's turn is one press: no hold). */
  exclude?: RoleId[];
}
export type Dock = 'bottom' | 'float' | 'dialog';

/** Small buttons: below the keyboard / floating window / dialog (narrow screens: no floating window). */
function DockSwitch({value, onPick, options = ['bottom', 'float', 'dialog']}: {value: Dock; onPick: (d: Dock) => void; options?: Dock[]}) {
  const icon = (d: Dock) => (
    <svg width="16" height="14" viewBox="0 0 16 14" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
      <rect x="0.65" y="0.65" width="14.7" height="12.7" rx="1.5" />
      {d === 'bottom' ? <rect x="2.5" y="8.5" width="11" height="3" rx="0.6" fill="currentColor" stroke="none" />
        : d === 'float' ? <rect x="8" y="2.5" width="5.5" height="5" rx="0.6" fill="currentColor" stroke="none" />
          : <rect x="4" y="3.5" width="8" height="6" rx="0.6" fill="currentColor" stroke="none" />}
    </svg>
  );
  const names: Record<Dock, string> = {bottom: t('キーボードの下'), float: t('フローティング'), dialog: t('ダイアログ')};
  return (
    <div className="flex overflow-hidden rounded-md border border-line" role="group" aria-label={t('編集パネル')}>
      {options.map(d => (
        <Tip key={d} label={names[d]}><button aria-label={names[d]} aria-pressed={value === d} onClick={() => value !== d && onPick(d)}
          className={`flex h-7 w-8 items-center justify-center ${value === d ? 'bg-text text-ground' : 'bg-panel text-muted hover:text-text'}`}>{icon(d)}</button></Tip>
      ))}
    </div>
  );
}

/** 選んだキーの役割 (screen design): the role list, then what the key does on hold and on tap. */
export function KeyEditor(p: KeyEditorProps) {
  const role = roleOf(p.binding, p.behaviors), list = availableRoles(p.behaviors).filter(r => !p.exclude?.includes(r.id) || r.id === roleOf(p.binding, p.behaviors));
  const pick = (r: RoleId) => {
    if (r === role) return;
    if (r === 'layout') { const b = p.behaviors.find(x => layoutKeyOf(x)); if (b) p.onChange({behaviorId: b.id, param1: 0, param2: 0}, false); return; }
    if (r === 'other') { const b = otherBehaviors(p.behaviors)[0]; if (b) p.onChange(initial(b, p.binding, p.layers), false); return; }
    if (r === 'macro' || r === 'tapdance') {
      const b = p.behaviors.find(x => roleOfBehavior(x) === r), first = [...(p.entries?.[r].keys() ?? [])].sort((x, y) => x - y)[0] ?? 0;
      if (b) p.onChange({behaviorId: b.id, param1: first, param2: 0}, false);
      return;
    }
    const next = toRole(r, p.binding, p.behaviors, p.layers[0]?.id ?? 0);
    if (next) p.onChange(next, false);
  };
  const easy = p.notation === 'easy';
  return (
    <div className={`flex flex-col gap-4 ${p.fill ? 'sm:h-full sm:min-h-0' : ''}`}>
      <div className="flex flex-wrap items-baseline gap-3">
        <h2 className={`m-0 font-bold ${p.compact ? 'text-sm' : 'text-[17px]'}`}><GlyphText text={p.title} /></h2>
        {!p.compact && <span className="hidden text-sm text-muted sm:inline">{p.place}</span>}
        {!easy && <code className="rounded bg-ground px-2 py-0.5 font-mono text-[13px]">{p.code}</code>}
        <span className="ml-auto flex items-center gap-3 self-center">
          {p.dock && <DockSwitch {...p.dock} />}
          <button className="text-muted hover:text-text" onClick={p.onClose} aria-label={t('閉じる')}>×</button>
        </span>
      </div>
      {p.binding.behaviorId === -1 && (
        <p className="rounded-md border border-dashed border-[#D9930D] px-3 py-2 text-[13px] leading-relaxed">
          {t('このキーに保存されている動作は、いまの FW にありません（押しても何も起きません）。下で割り当て直して、「キーボードに保存」を押してください。')}
        </p>
      )}
      {/* The roles as small chips: always when compact (in the floating window, a line under them sets them apart from the detail), and on narrow screens instead of the long list. */}
      {(
        <div className={`flex flex-wrap gap-1.5 ${p.compact ? (p.dock ? 'border-b border-line pb-4' : '') : 'sm:hidden'}`}>
          {list.map(r => (
            <button key={r.id} onClick={() => pick(r.id)}
              className={`rounded-full border px-2.5 py-1 text-xs ${r.id === role ? 'border-text bg-text text-ground' : 'border-line hover:border-text'}`}>
              {easy ? r.easy.title : r.zmk.title}
            </button>
          ))}
        </div>
      )}
      {/* Wide screens: the role list and the detail scroll separately, so a long list does not push the detail away.
          Under the keymap (fill), both reach down to the bottom of the window. */}
      <div className={`flex flex-wrap gap-6 ${p.compact ? '' : p.fill ? 'sm:min-h-0 sm:flex-1 sm:flex-nowrap' : 'sm:max-h-[min(60vh,560px)] sm:flex-nowrap'}`}>
        {!p.compact && (
          <div className="hidden max-w-80 flex-[1_1_260px] flex-col gap-1 sm:flex sm:min-h-0 sm:overflow-y-auto sm:overscroll-contain sm:pr-1">
            {list.map(r => (
              <button key={r.id} onClick={() => pick(r.id)}
                className={`flex items-start gap-3 rounded-md border px-3 py-2.5 text-left ${r.id === role ? 'border-text bg-panel' : 'border-transparent hover:border-line'}`}>
                <span className="flex size-[26px] flex-none items-center justify-center rounded-md bg-line text-[13px]">{r.icon}</span>
                <span className="flex flex-col"><span className="text-sm font-medium">{easy ? r.easy.title : r.zmk.title}</span>
                  <span className="text-help text-muted">{easy ? r.easy.desc : r.zmk.desc}</span></span>
              </button>
            ))}
          </div>
        )}
        <div className={`flex min-w-0 flex-col gap-4 ${p.compact ? 'w-full' : 'w-full flex-[999_1_400px] rounded-md border border-line bg-panel px-4 py-4 sm:min-h-0 sm:w-auto sm:overflow-y-auto sm:overscroll-contain sm:px-5'} ${p.fill || p.compact ? '' : 'sm:max-h-[min(60vh,560px)] sm:self-start'}`}>
          <Detail {...p} role={role} />
        </div>
      </div>
    </div>
  );
}

function Detail(p: KeyEditorProps & {role: RoleId}) {
  const {binding: b, behaviors, notation, compact} = p, easy = notation === 'easy';
  const tapHead = easy ? t('短く押したとき') : t('tap（キーコード）');
  const set = (binding: ZmkBinding, advance = false) => p.onChange(binding, advance);
  switch (p.role) {
    case 'key': {
      const mods = b.param1 >>> 24;
      return <>
        <Chips head={easy ? t('一緒に押す修飾キー') : t('修飾（implicit modifiers）')} items={modifierKeys.slice(0, 4).map(m => ({label: easy ? m.easy : m.zmk, on: !!(mods & 1 << m.bit),
          onClick: () => set({...b, param1: ((mods ^ 1 << m.bit) << 24 | b.param1 & 0xffffff) >>> 0})}))} />
        <KeyPicker heading={easy ? t('入力するキー') : t('キーコード')} value={b.param1} compact={compact}
          onPick={u => set({...b, param1: ((mods | u >>> 24) << 24 | u & 0xffffff) >>> 0}, true)} />
      </>;
    }
    case 'mod-tap':
      return <>
        <Chips head={easy ? t('長押ししたとき') : t('hold（修飾キー）')} items={modifierKeys.map(m => ({label: easy ? m.easy : m.zmk, on: (b.param1 & 0xffffff) === m.usage,
          onClick: () => set({...b, param1: m.usage})}))} />
        <KeyPicker heading={tapHead} value={b.param2} compact={compact} onPick={u => set({...b, param2: u}, true)} />
      </>;
    case 'layer': {
      const alias = behaviors.find(x => x.id === b.behaviorId)?.alias;
      return <>
        <Chips head={easy ? t('切り替え方') : 'behavior'} items={layerKinds.flatMap(k => { const bh = behaviorFor(behaviors, k.alias); return bh ? [{label: easy ? k.easy : k.zmk, on: alias === k.alias, onClick: () => set({...b, behaviorId: bh.id})}] : []; })} />
        <LayerChips head={easy ? t('レイヤー') : 'layer'} {...p} value={b.param1} onPick={id => set({...b, param1: id}, true)} />
      </>;
    }
    case 'layer-tap':
      return <>
        <LayerChips head={easy ? t('長押ししたとき（押す間のレイヤー）') : t('hold（レイヤー）')} {...p} value={b.param1} onPick={id => set({...b, param1: id})} />
        <KeyPicker heading={tapHead} value={b.param2} compact={compact} onPick={u => set({...b, param2: u}, true)} />
      </>;
    case 'mouse': {
      const mice = behaviors.filter(x => ['mkp', 'mmv', 'msc'].includes(x.alias));
      if (!easy) return <ParamEditor binding={b} behaviors={mice} layers={p.layers} onChange={x => set(x)} />;
      const alias = behaviors.find(x => x.id === b.behaviorId)?.alias ?? '';
      const kinds = [['mkp', t('クリック')], ['mmv', t('ポインターの移動')], ['msc', t('スクロール')]] as const;
      return <>
        <Chips head={t('種類')} items={kinds.flatMap(([a, label]) => { const bh = mice.find(x => x.alias === a); return bh ? [{label, on: alias === a, onClick: () => alias !== a && set({behaviorId: bh.id, param1: pointingStart(a), param2: 0})}] : []; })} />
        {alias && <div className="flex flex-col gap-2"><h3 className="text-sm font-bold">{alias === 'mkp' ? t('ボタン') : t('向き')}</h3><Pointing alias={alias} value={b.param1} onChange={v => set({...b, param1: v, param2: 0})} /></div>}
      </>;
    }
    case 'macro':
    case 'tapdance': {
      const list = [...(p.entries?.[p.role].entries() ?? [])].sort((x, y) => x[0] - y[0]);
      const what = p.role === 'macro' ? t('マクロ') : t('タップダンス');
      const kind = p.role, chosen = list.some(([n]) => n === b.param1) ? b.param1 : null;
      const open = p.onOpenEntry && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
          {chosen !== null && <button className="link-go" onClick={() => p.onOpenEntry!(kind, chosen)}>{t`この${what}を編集・削除する →`}</button>}
          <button className="link-go text-state-on" onClick={() => p.onOpenEntry!(kind, null)}>{t`${what}を追加する →`}</button>
        </div>
      );
      return list.length ? <><Chips head={t`実行する${what}`} items={list.map(([n, name]) => ({label: easy ? name : `${n} ${name}`, on: b.param1 === n, onClick: () => set({...b, param1: n, param2: 0}, true)}))} />{open}</>
        : <><p className="text-sm text-muted">{t`${what}がまだありません。「コンボ・マクロ」の画面で作ると、ここで選べます。`}</p>{open}</>;
    }
    case 'layout': {
      const same = (name: string) => layoutKeyOf(behaviors.find(x => x.id === b.behaviorId))?.name === name;
      const group = (g: 'layout' | 'swap') => LAYOUT_KEYS.filter(k => k.group === g).flatMap(k => {
        const bh = behaviors.find(x => layoutKeyOf(x)?.name === k.name);
        return bh ? [{label: easy ? t(k.easy) : k.name, on: same(k.name), onClick: () => set({behaviorId: bh.id, param1: 0, param2: 0}, true)}] : [];
      });
      return <>
        <Chips head={t('配列')} items={group('layout')} />
        <p className="-mt-2 text-help leading-relaxed text-muted">{t('押すたびに切り替わります。接続先を変えると、その接続先の設定に戻ります。')}</p>
        <Chips head={t('Ctrl の入れ替え')} items={group('swap')} />
        <p className="-mt-2 text-help leading-relaxed text-muted">{t('オンのとき、Ctrl のキーで Cmd が、Cmd のキーで Ctrl が出ます。')}<br />{t('Windows では Cmd の代わりに Win です。')}</p>
      </>;
    }
    case 'trans':
    case 'none':
      return <p className="text-sm text-muted">{p.role === 'trans' ? (easy ? t('下のレイヤーの割り当てがそのまま使われます。') : '&trans') : (easy ? t('このキーは何もしません。') : '&none')}</p>;
    default: {
      if (!easy) return <ParamEditor binding={b} behaviors={otherBehaviors(behaviors)} layers={p.layers} onChange={x => set(x)} />;
      const groups = otherGroups(behaviors), same = (x: ZmkBinding) => x.behaviorId === b.behaviorId && x.param1 === b.param1 && x.param2 === b.param2;
      const known = groups.some(g => g.items.some(same));
      return <>
        {groups.map(g => <Chips key={g.title} head={g.title} items={g.items.map(x => ({label: friendlyLabel(x, behaviors) ?? '', on: same(x), onClick: () => set(x, true)}))} />)}
        {/* Anything else the firmware has, as ZMK lists it (open when the key already does something not above). */}
        <details open={!known || !groups.length} className="group/zmk text-sm">
          <summary className="cursor-pointer text-help text-muted hover:text-text">{t('ほかの動作（ZMK の一覧から選ぶ）')}</summary>
          <div className="pt-3"><ParamEditor binding={b} behaviors={otherBehaviors(behaviors)} layers={p.layers} onChange={x => set(x)} /></div>
        </details>
      </>;
    }
  }
}

function Chips({head, items}: {head: string; items: {label: string; on: boolean; onClick: () => void}[]}) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-bold">{head}</h3>
      <div className="flex flex-wrap gap-2">
        {items.map(i => (
          <button key={i.label} onClick={i.onClick}
            className={`rounded-md border px-3 py-1.5 text-[13px] ${i.on ? 'border-text bg-text text-ground' : 'border-line bg-panel hover:border-text'}`}>{i.label}</button>
        ))}
      </div>
    </div>
  );
}

function LayerChips({head, layers, value, onPick}: {head: string; layers: {id: number; name: string}[]; value: number; onPick: (id: number) => void}) {
  return <Chips head={head} items={layers.map((l, i) => ({label: `${i} ${l.name}`, on: l.id === value, onClick: () => onPick(l.id)}))} />;
}
