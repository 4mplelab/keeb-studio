import {Fragment, useState, type ReactNode} from 'react';
import type {ZmkBehavior, ZmkBinding} from '@4mplelab/keebline-zmk';
import {availableRoles, behaviorFor, friendlyLabel, layerKinds, modifierKeys, otherBehaviors, otherGroups, roleOf, roleOfBehavior, roles, tapLabel, toRole, type Notation, type RoleId} from '../lib/roles';
import {KeyPicker} from './KeyPicker';
import {ParamEditor, Pointing, initial, pointingStart} from './ParamEditor';
import {t} from '../lib/i18n';
import {Tip} from './ui/tooltip';
import {GlyphText} from './GlyphText';
import {LAYOUT_KEYS, layoutKeyOf} from '../lib/layout-shift';
import {keyLabel} from '../lib/key-categories';
import {currentOs} from '../lib/os';
import {KIND_MARK} from './KeymapView';
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger} from './ui/dropdown-menu';
import {cap, flat, tile, toneColor, toneTint, type Tone} from './keycap';
import {OtherGroups, PictureKey, layoutPicture} from './OtherPicker';

export interface KeyEditorProps {
  title: string; place: string; code: string; binding: ZmkBinding; behaviors: ZmkBehavior[];
  layers: {id: number; name: string}[]; notation: Notation; compact?: boolean;
  /** The layer being edited (its id): a layer key cannot point at it (it would do nothing), so it is marked いまのレイヤー. */
  layer?: number;
  /** Fill the parent's height (under the keymap): the role list and the detail each scroll down to its bottom. */
  fill?: boolean;
  /** The macros / tap dances made on the keyboard (number → name), for the マクロ / タップダンス roles. */
  entries?: {macro: Map<number, string>; tapdance: Map<number, string>};
  /** Opens コンボ・マクロ on that macro / tap dance (null: none chosen), to add, change or delete one there. */
  onOpenEntry?: (kind: 'macro' | 'tapdance', n: number | null) => void;
  /** `advance`: the tap key was chosen, so the selection may move to the next key. */
  onChange: (binding: ZmkBinding, advance: boolean) => void;
  /** The close button (none inside a module's panel, which has its own). */ onClose?: () => void;
  /** Where this panel opens (wide screens): switched from the panel itself, also in 設定. */
  dock?: {value: Dock; onPick: (d: Dock) => void; options?: Dock[]};
  /** A short note beside the title (an encoder's turn: it is one press each time). */
  note?: string;
  /** Roles not offered here (an encoder's turn is one press: no hold). */
  exclude?: RoleId[];
}
export type Dock = 'bottom' | 'float' | 'dialog';
type Role = (typeof roles)[number];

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

/** The colour of a role's icon: hold roles in the hold colour, macros and tap dances in theirs. */
const roleTone = (id: RoleId): Tone => id === 'mod-tap' || id === 'layer-tap' ? 'hold' : id === 'macro' || id === 'tapdance' ? id : 'text';

/** One role: its icon, name and what it does (the list, and the drop-down of a narrow panel). */
function RoleRow({r, on, easy}: {r: Role; on: boolean; easy: boolean}) {
  const tone = roleTone(r.id);
  return <>
    <span className={`flex size-7 flex-none items-center justify-center rounded-lg text-[13px] ${on ? 'bg-text text-ground' : 'bg-[color-mix(in_srgb,var(--line)_55%,var(--panel))]'}`}
      style={on || tone === 'text' ? undefined : {color: toneColor(tone)}}>{r.icon}</span>
    <span className="flex min-w-0 flex-col">
      <span className="text-[13.5px] leading-[1.35] font-semibold">{easy ? r.easy.title : r.zmk.title}</span>
      <span className="text-[11px] leading-[1.4] text-muted">{easy ? r.easy.desc : r.zmk.desc}</span>
    </span>
  </>;
}

/** The roles as one drop-down (a narrow panel): it shows the chosen role, and opens to the same list. */
function RoleMenu({list, role, easy, onPick}: {list: Role[]; role: RoleId; easy: boolean; onPick: (r: RoleId) => void}) {
  const current = list.find(r => r.id === role) ?? roles.find(r => r.id === role)!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button aria-label={t('キーの役割')} className="flex min-h-12 w-full items-center gap-2.5 rounded-[10px] border border-line bg-[var(--key-fill)] py-2 pr-3 pl-2 text-left hover:border-muted">
          <RoleRow r={current} on easy={easy} />
          <svg className="ml-auto flex-none text-muted" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M2.5 4.5L6 8l3.5-3.5" /></svg>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[min(70dvh,520px)] w-(--radix-dropdown-menu-trigger-width) overflow-y-auto">
        {list.map((r, i) => (
          <Fragment key={r.id}>
            {i > 0 && list[i - 1].group !== r.group && <DropdownMenuSeparator />}
            <DropdownMenuItem onSelect={() => onPick(r.id)} className={`min-h-12 flex-row items-center gap-3 border ${r.id === role ? 'border-text' : 'border-transparent'}`}>
              <RoleRow r={r} on={r.id === role} easy={easy} />
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * 選んだキーの役割 (screen design 2026-12-19): ① the role list (icon, name, what it does), ② what the key does now
 * (a key cap and a sentence), ③ the kinds as tiles, ④ the keys as key caps. Narrow panels have the roles as a drop-down.
 */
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
    // A layer key starts on a layer other than the one being edited.
    const other = p.layers.find(l => l.id !== p.layer)?.id ?? p.layers[0]?.id ?? 0;
    const next = toRole(r, p.binding, p.behaviors, other);
    if (next) p.onChange(next, false);
  };
  const easy = p.notation === 'easy';
  return (
    <div className={`flex flex-col gap-4 ${p.fill ? 'sm:h-full sm:min-h-0' : ''}`}>
      <div className="flex flex-wrap items-baseline gap-3">
        <h2 className={`m-0 font-bold ${p.compact ? 'text-[15px]' : 'text-base'}`}><GlyphText text={p.title} /></h2>
        {!p.compact && <span className="hidden text-help text-muted sm:inline">{p.place}</span>}
        {/* Beside the title, so the editor below starts at the same place whatever is picked (a turn has it, a press not). */}
        {p.note && <span className="text-help text-muted">{p.note}</span>}
        {!easy && <code className="rounded bg-ground px-2 py-0.5 font-mono text-[13px]">{p.code}</code>}
        <span className="ml-auto flex items-center gap-3 self-center">
          {p.dock && <DockSwitch {...p.dock} />}
          {p.onClose && <button className="flex size-7 items-center justify-center rounded-md text-muted hover:bg-ground hover:text-text" onClick={p.onClose} aria-label={t('閉じる')}>
            <svg width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8" /></svg>
          </button>}
        </span>
      </div>
      {p.binding.behaviorId === -1 && (
        <p className="rounded-md border border-dashed border-[#D9930D] px-3 py-2 text-[13px] leading-relaxed">
          {t('このキーに保存されている動作は、いまの FW にありません（押しても何も起きません）。下で割り当て直して、「キーボードに保存」を押してください。')}
        </p>
      )}
      {/* Narrow: the roles as one drop-down (always in a compact panel, and on phones instead of the long list). */}
      <div className={p.compact ? 'max-w-[440px]' : 'sm:hidden'}><RoleMenu list={list} role={role} easy={easy} onPick={pick} /></div>
      {/* Wide screens: the role list and the detail scroll separately, so a long list does not push the detail away.
          Under the keymap (fill), both reach down to the bottom of the window. */}
      <div className={`flex gap-6 ${p.compact ? '' : p.fill ? 'sm:min-h-0 sm:flex-1' : 'sm:max-h-[min(64vh,600px)]'}`}>
        {!p.compact && (
          <div className="hidden w-[256px] flex-none flex-col gap-0.5 sm:flex sm:min-h-0 sm:overflow-y-auto sm:overscroll-contain sm:pr-1">
            {list.map((r, i) => (
              <Fragment key={r.id}>
                {i > 0 && list[i - 1].group !== r.group && <span className="mx-2.5 my-[5px] h-px flex-none bg-line" />}
                <button onClick={() => pick(r.id)} aria-pressed={r.id === role}
                  className={`flex min-h-[50px] flex-none items-center gap-[11px] rounded-[10px] border px-2.5 py-[7px] text-left ${r.id === role ? 'border-text bg-[var(--key-fill)]' : 'border-transparent hover:bg-[var(--key-fill)]'}`}>
                  <RoleRow r={r} on={r.id === role} easy={easy} />
                </button>
              </Fragment>
            ))}
          </div>
        )}
        <div className={`flex min-w-0 flex-1 flex-col ${p.compact ? '' : 'sm:min-h-0 sm:overflow-y-auto sm:overscroll-contain sm:pr-1'}`}>
          <Detail {...p} role={role} />
        </div>
      </div>
    </div>
  );
}

/** A section's heading: a dot and a name, in the colour of what it sets (hold in the hold colour). */
function Sec({tone = 'text', children, extra}: {tone?: Tone; children: ReactNode; extra?: ReactNode}) {
  const c = toneColor(tone);
  return <h3 className="flex items-center gap-[7px] text-xs font-bold" style={{color: c}}><span className="size-[7px] flex-none rounded-full" style={{background: c}} />{children}{extra}</h3>;
}

interface Part {pre: string; value: string; post?: string; tone: Tone; slot?: 'tap' | 'hold'}

/**
 * What the key does now: a key cap drawn as on the keymap, and a sentence (短く押すと [S]、長押しすると [⌥ Option]).
 * A role with two values (mod-tap, layer-tap) has them as flat frames to press: the chosen one is changed below.
 */
function Summary({capTap, capHold, capTone = 'text', parts, slot, onSlot, compact}: {
  capTap: string; capHold?: string; capTone?: Tone; parts: Part[]; slot: 'tap' | 'hold'; onSlot: (s: 'tap' | 'hold') => void; compact?: boolean;
}) {
  const two = parts.filter(x => x.slot).length > 1;
  // Long names (左クリック, 接続を解除) wrap onto two small lines instead of being cut.
  // (Width in half-width letters: a Japanese letter counts as two.)
  const width = [...capTap].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e80 ? 2 : 1), 0);
  const long = width > 7;
  const size = long ? 'line-clamp-2 text-center text-[11px] leading-tight whitespace-normal break-all' : width > 3 ? `truncate ${compact ? 'text-sm' : 'text-[17px]'}` : `truncate ${compact ? 'text-[19px]' : 'text-2xl'}`;
  return (
    <div className={`flex items-center border-b border-line ${compact ? 'gap-2.5 pb-3.5' : 'gap-3.5 pb-[18px]'}`}>
      <div className={`flex flex-none flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-[var(--key-stroke)] bg-[var(--key-fill)] px-1 shadow-[0_3px_0_var(--key-stroke)] ${compact ? 'h-[58px] w-[62px]' : 'h-20 w-[88px]'}`} aria-hidden="true">
        {capHold && <span className={`max-w-full truncate font-semibold ${compact ? 'text-[9.5px]' : 'text-[11px]'}`} style={{color: 'var(--hold-text)'}}>{capHold}</span>}
        <span className={`max-w-full leading-none font-semibold ${size}`} style={capTone === 'text' ? undefined : {color: toneColor(capTone)}}><GlyphText text={capTap} /></span>
      </div>
      <p className={`m-0 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 ${compact ? 'text-[13px]' : 'text-sm'}`}>
        {parts.map((x, i) => (
          <span key={i} className="inline-flex flex-wrap items-center gap-1.5">
            <span>{x.pre}</span>
            {two && x.slot ? (() => { const look = flat(slot === x.slot, x.tone); return (
              <button aria-pressed={slot === x.slot} onClick={() => onSlot(x.slot!)} className={look.className} style={look.style}><GlyphText text={x.value} /></button>
            ); })() : <b className="text-[15px]" style={{color: toneColor(x.tone)}}><GlyphText text={x.value} /></b>}
            {x.post && <span>{x.post}</span>}
          </span>
        ))}
      </p>
    </div>
  );
}

function Detail(p: KeyEditorProps & {role: RoleId}) {
  const {binding: b, behaviors, notation, compact} = p, easy = notation === 'easy';
  const [slot, setSlot] = useState<'tap' | 'hold'>('tap');
  const set = (binding: ZmkBinding, advance = false) => p.onChange(binding, advance);
  const alias = behaviors.find(x => x.id === b.behaviorId)?.alias ?? '';
  const layerNo = (id: number) => Math.max(0, p.layers.findIndex(l => l.id === id));
  const layerText = (id: number) => { const i = p.layers.findIndex(l => l.id === id); return `${t('レイヤー')} ${Math.max(0, i)} ${p.layers[i]?.name || t('名前なし')}`; };
  // A key with its modifiers: Ctrl + A (ZMK: the names of the bits).
  const keyText = (u: number) => [...modifierKeys.filter(m => u >>> 24 & 1 << m.bit).map(m => easy ? m.easy : m.zmk), keyLabel(u & 0xffffff)].join(' + ');
  const modOf = (u: number) => modifierKeys.find(m => m.usage === (u & 0xffffff));
  const modText = (u: number) => { const m = modOf(u); return m ? (easy ? m.easy : m.zmk) : keyLabel(u); };
  const tapPre = easy ? t('短く押すと') : 'tap', holdPre = easy ? t('、長押しすると') : 'hold';
  const tapHead = easy ? t('短く押したときのキー') : t('tap（キーコード）');
  const summary = (parts: Part[], capTap: string, capHold?: string, capTone?: Tone) =>
    <Summary parts={parts} capTap={capTap} capHold={capHold} capTone={capTone} slot={slot} onSlot={setSlot} compact={compact} />;
  const body = (...children: ReactNode[]) => <div className={`flex flex-col ${compact ? 'gap-4' : 'gap-5'}`}>{children.map((c, i) => <Fragment key={i}>{c}</Fragment>)}</div>;
  switch (p.role) {
    case 'key': {
      const mods = b.param1 >>> 24;
      return body(
        summary([{pre: easy ? t('押すと') : 'key', value: keyText(b.param1), tone: 'text'}], keyText(b.param1)),
        <KeyPicker key="keys" heading={<Sec>{easy ? t('押したときのキー') : t('キーコード')}</Sec>} value={b.param1} compact={compact}
          onPick={u => set({...b, param1: ((mods | u >>> 24) << 24 | u & 0xffffff) >>> 0}, true)} />,
        <div key="mods" className="flex flex-col gap-2.5">
          <Sec>{easy ? t('一緒に押す修飾キー') : t('修飾（implicit modifiers）')}</Sec>
          <Mods items={modifierKeys.slice(0, 4)} on={m => !!(mods & 1 << m.bit)} tone="text" easy={easy} compact={compact}
            onPick={m => set({...b, param1: ((mods ^ 1 << m.bit) << 24 | b.param1 & 0xffffff) >>> 0})} />
        </div>,
      );
    }
    case 'mod-tap':
      return body(
        summary([{pre: tapPre, value: keyText(b.param2), tone: 'text', slot: 'tap'}, {pre: holdPre, value: modText(b.param1), tone: 'hold', slot: 'hold'}], keyText(b.param2), modText(b.param1)),
        slot === 'tap'
          ? <KeyPicker key="keys" heading={<Sec>{tapHead}</Sec>} value={b.param2} compact={compact} onPick={u => set({...b, param2: u}, true)} />
          : <div key="mods" className="flex flex-col gap-2.5">
            <Sec tone="hold">{easy ? t('長押ししたときの修飾キー') : t('hold（修飾キー）')}</Sec>
            <div className="flex flex-wrap gap-x-7 gap-y-3">
              {[modifierKeys.slice(0, 4), modifierKeys.slice(4)].map((items, i) => (
                <div key={i} className="flex flex-col gap-1.5">
                  <span className="text-help text-muted">{i ? t('右') : t('左')}</span>
                  <Mods items={items} on={m => (b.param1 & 0xffffff) === m.usage} tone="hold" easy={easy} compact={compact} plain onPick={m => set({...b, param1: m.usage})} />
                </div>
              ))}
            </div>
          </div>,
      );
    case 'layer': {
      const kind = layerKinds.find(k => k.alias === alias);
      const sentence: Record<string, [string, string?]> = {mo: [t('押している間は')], tog: [t('押すたびに'), t('をオン・オフ')], to: [t('押すと'), t('へ移る')], sl: [t('次に押すキー 1 つだけ')]};
      const [pre, post] = easy ? sentence[alias] ?? [t('押すと')] : [`&${alias}`];
      return body(
        summary([{pre, post, value: layerText(b.param1), tone: 'hold'}], tapLabel(alias, b, layerNo, notation) ?? ''),
        <div key="kind" className="flex flex-col gap-2.5">
          <Sec>{easy ? t('切り替え方') : 'behavior'}</Sec>
          <div className="flex flex-wrap gap-1.5">
            {layerKinds.flatMap(k => { const bh = behaviorFor(behaviors, k.alias); if (!bh) return []; const look = flat(kind?.alias === k.alias, 'text'); return [
              <button key={k.alias} aria-pressed={kind?.alias === k.alias} onClick={() => set({...b, behaviorId: bh.id})} className={`${look.className} text-[13px]! font-medium!`} style={look.style}>{easy ? k.easy : k.zmk}</button>,
            ]; })}
          </div>
        </div>,
        // Toggling the layer you are on can turn it off again, so only &tog may point at it.
        <Layers key="layers" head={easy ? (alias === 'mo' ? t('押している間のレイヤー') : t('切り替えるレイヤー')) : 'layer'} {...p} value={b.param1} allowCurrent={alias === 'tog'} onPick={id => set({...b, param1: id}, true)} />,
      );
    }
    case 'layer-tap':
      return body(
        summary([{pre: tapPre, value: keyText(b.param2), tone: 'text', slot: 'tap'}, {pre: holdPre, value: layerText(b.param1), tone: 'hold', slot: 'hold'}], keyText(b.param2), easy ? t`押す間 ${layerNo(b.param1)}` : `LT ${layerNo(b.param1)}`),
        slot === 'tap'
          ? <KeyPicker key="keys" heading={<Sec>{tapHead}</Sec>} value={b.param2} compact={compact} onPick={u => set({...b, param2: u}, true)} />
          : <Layers key="layers" head={easy ? t('長押ししたときのレイヤー') : t('hold（レイヤー）')} {...p} value={b.param1} onPick={id => set({...b, param1: id})} />,
      );
    case 'mouse': {
      const mice = behaviors.filter(x => ['mkp', 'mmv', 'msc'].includes(x.alias));
      const label = friendlyMouse(alias, b.param1);
      if (!easy) return body(summary([{pre: 'mouse', value: label, tone: 'text'}], label), <ParamEditor key="p" binding={b} behaviors={mice} layers={p.layers} onChange={x => set(x)} />);
      const kinds = [['mkp', t('クリック'), clickIcon], ['mmv', t('ポインターの移動'), moveIcon], ['msc', t('スクロール'), scrollIcon]] as const;
      return body(
        summary([{pre: t('押すと'), value: label, tone: 'text'}], label),
        <div key="kinds" className="flex flex-col gap-3">
          <Sec>{t('種類')}</Sec>
          <div className={compact ? 'grid max-w-[340px] grid-cols-3 gap-1.5' : 'flex flex-wrap gap-2'}>
            {kinds.flatMap(([a, name, icon]) => { const bh = mice.find(x => x.alias === a); return bh ? [
              <button key={a} aria-pressed={alias === a} onClick={() => alias !== a && set({behaviorId: bh.id, param1: pointingStart(a), param2: 0})}
                className={`${tile(alias === a)} ${compact ? 'h-[60px]' : 'h-[66px] w-[104px]'}`}>
                <span className="flex h-6 items-center">{icon}</span><span className="text-[10.5px]">{name}</span>
              </button>] : []; })}
          </div>
        </div>,
        alias && <div key="dir" className="flex flex-col gap-3"><Sec>{alias === 'mkp' ? t('ボタン') : t('向き')}</Sec><Pointing alias={alias} value={b.param1} onChange={v => set({...b, param1: v, param2: 0})} /></div>,
      );
    }
    case 'macro':
    case 'tapdance': {
      const list = [...(p.entries?.[p.role].entries() ?? [])].sort((x, y) => x[0] - y[0]);
      const what = p.role === 'macro' ? t('マクロ') : t('タップダンス');
      const kind = p.role, chosen = list.some(([n]) => n === b.param1) ? b.param1 : null;
      const name = list.find(([n]) => n === chosen)?.[1];
      const open = p.onOpenEntry && (
        <div key="open" className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
          {chosen !== null && <button className="link-go" onClick={() => p.onOpenEntry!(kind, chosen)}>{t`この${what}を編集・削除する →`}</button>}
          <button className="link-go text-state-on" onClick={() => p.onOpenEntry!(kind, null)}>{t`${what}を追加する →`}</button>
        </div>
      );
      return body(
        name !== undefined && summary([{pre: t('押すと'), value: `${what}「${name}」`, tone: kind}], KIND_MARK[kind], undefined, kind),
        list.length ? (
          <div key="list" className="flex flex-col gap-3">
            <Sec tone={kind}>{t`実行する${what}`}</Sec>
            <div className="flex flex-wrap gap-2">
              {list.map(([n, label]) => { const on = b.param1 === n; return (
                <button key={n} aria-pressed={on} onClick={() => set({...b, param1: n, param2: 0}, true)}
                  className={`flex min-h-12 items-center gap-2.5 rounded-[11px] bg-[var(--key-fill)] py-2.5 pr-3.5 pl-2.5 ${on ? 'border-2' : 'border border-line hover:border-muted'}`}
                  style={on ? {borderColor: toneColor(kind)} : undefined}>
                  <span className="flex size-7 items-center justify-center rounded-lg text-[11px]" style={{background: toneTint(kind), color: toneColor(kind)}}>{KIND_MARK[kind]}</span>
                  <b className="text-[13px] font-semibold">{easy ? label : `${n} ${label}`}</b>
                </button>
              ); })}
            </div>
          </div>
        ) : <p key="none" className="text-sm text-muted">{t`${what}がまだありません。「コンボ・マクロ」の画面で作ると、ここで選べます。`}</p>,
        open,
      );
    }
    case 'layout': {
      const same = (name: string) => layoutKeyOf(behaviors.find(x => x.id === b.behaviorId))?.name === name;
      const group = (g: 'layout' | 'swap') => LAYOUT_KEYS.filter(k => k.group === g).flatMap(k => {
        const bh = behaviors.find(x => layoutKeyOf(x)?.name === k.name);
        return bh ? [<PictureKey key={k.name} wide picture={layoutPicture(k.name)} label={easy ? t(k.easy) : k.name} on={same(k.name)} onClick={() => set({behaviorId: bh.id, param1: 0, param2: 0}, true)} />] : [];
      });
      const gui = currentOs() === 'mac' ? 'Cmd' : currentOs() === 'windows' ? 'Win' : 'Super';
      const now = friendlyLabel(b, behaviors) ?? '';
      const part = (key: string, head: string, lead: string, keys: ReactNode[], note: ReactNode) => keys.length > 0 && (
        <div key={key} className="flex flex-col gap-3">
          <Sec extra={<span className="ml-1 text-help font-normal text-muted">{lead}</span>}>{head}</Sec>
          <div className="flex flex-wrap gap-3.5 pb-1">{keys}</div>
          <p className="m-0 text-help leading-relaxed text-muted">{note}</p>
        </div>
      );
      return body(
        summary([{pre: t('押すと'), value: now, tone: 'text'}], now),
        part('layout', t('配列'), t('パソコンの配列の設定に、キーボードを合わせます'), group('layout'), t('押すたびに切り替わります。接続先を変えると、その接続先の設定に戻ります。')),
        part('swap', t('Ctrl の入れ替え'), t('Mac と Windows で、ショートカットの指を同じにします'), group('swap'), t`オンのとき、Ctrl のキーで ${gui} が、${gui} のキーで Ctrl が出ます。`),
      );
    }
    case 'trans':
    case 'none':
      return <p className="rounded-[11px] border border-dashed border-line bg-[var(--key-fill)] p-4 text-[13px] leading-relaxed text-muted">
        {p.role === 'trans' ? (easy ? t('下のレイヤーの割り当てがそのまま使われます。') : '&trans') : (easy ? t('このキーは何もしません。') : '&none')}</p>;
    default: {
      if (!easy) return <ParamEditor binding={b} behaviors={otherBehaviors(behaviors)} layers={p.layers} onChange={x => set(x)} />;
      const groups = otherGroups(behaviors), same = (x: ZmkBinding) => x.behaviorId === b.behaviorId && x.param1 === b.param1 && x.param2 === b.param2;
      const known = groups.some(g => g.items.some(i => same(i.binding))), now = friendlyLabel(b, behaviors);
      return body(
        now && summary([{pre: t('押すと'), value: now, tone: 'text'}], now),
        groups.length > 0 && <OtherGroups key="groups" groups={groups} chosen={same} onPick={x => set(x, true)} />,
        // Anything else the firmware has, as ZMK lists it (open when the key already does something not above).
        <details key="zmk" open={!known || !groups.length} className="group/zmk text-sm">
          <summary className="cursor-pointer text-help text-muted hover:text-text">{t('ほかの動作（ZMK の一覧から選ぶ）')}</summary>
          <div className="pt-3"><ParamEditor binding={b} behaviors={otherBehaviors(behaviors)} layers={p.layers} onChange={x => set(x)} /></div>
        </details>,
      );
    }
  }
}

/** A mouse binding as words: 左クリック, スクロール ↓, ポインターの移動 ←. */
function friendlyMouse(alias: string, v: number): string {
  if (alias === 'mkp') return ({1: t('左クリック'), 2: t('右クリック'), 4: t('中クリック'), 8: t('戻る'), 16: t('進む')} as Record<number, string>)[v] ?? t('クリック');
  const lo = (v & 0x8000 ? (v & 0xffff) - 0x10000 : v & 0xffff), hi = (v >>> 16 & 0x8000 ? (v >>> 16 & 0xffff) - 0x10000 : v >>> 16 & 0xffff);
  const up = alias === 'msc' ? lo > 0 : lo < 0;
  const dir = lo ? (up ? '↑' : '↓') : hi < 0 ? '←' : '→';
  return `${alias === 'msc' ? t('スクロール') : t('ポインターの移動')} ${dir}`;
}

/** Modifier keys as key caps: the symbol (on a Mac) over the name. `plain`: without the side (the group says 左 / 右). */
function Mods({items, on, onPick, tone, easy, compact, plain}: {
  items: typeof modifierKeys; on: (m: (typeof modifierKeys)[number]) => boolean; onPick: (m: (typeof modifierKeys)[number]) => void;
  tone: Tone; easy: boolean; compact?: boolean; plain?: boolean;
}) {
  const symbols: Record<string, string> = {shift: '⇧', ctrl: '⌃', alt: '⌥', gui: '⌘'};
  const kindOf = (m: (typeof modifierKeys)[number]) => m.zmk.slice(1) === 'SFT' ? 'shift' : m.zmk.slice(1) === 'CTL' ? 'ctrl' : m.zmk.slice(1) === 'ALT' ? 'alt' : 'gui';
  const mac = currentOs() === 'mac';
  return (
    <div className="flex flex-wrap gap-1.5 pb-1">
      {items.map(m => {
        const look = cap(on(m), tone), name = easy ? (plain ? m.easy.replace(/^右 |^Right /, '') : m.easy) : m.zmk;
        return (
          <button key={m.zmk} aria-pressed={on(m)} aria-label={easy ? m.easy : m.zmk} onClick={() => onPick(m)} style={look.style}
            className={`${look.className} flex-col gap-0.5 ${compact ? 'h-12 w-[54px]' : 'h-14 w-16'}`}>
            {easy && mac && <span className="text-lg leading-none">{symbols[kindOf(m)]}</span>}
            <span className={easy && mac ? 'text-[10px]' : 'text-[12px]'} style={on(m) ? undefined : {color: easy && mac ? 'var(--muted)' : undefined}}>{name}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The layers to choose from: the same small mark on each, the number and name the main thing. Up to 8 as cards;
 * more as tiles in 5 columns that scroll inside after 3 rows. The layer being edited is dashed and cannot be picked.
 */
function Layers({head, layers, value, layer, allowCurrent, compact, onPick}: {
  head: string; layers: {id: number; name: string}[]; value: number; layer?: number; allowCurrent?: boolean; compact?: boolean; onPick: (id: number) => void;
}) {
  const many = layers.length > 8;
  const mark = (on: boolean) => (
    <svg className="flex-none" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <rect x="2" y="13" width="16" height="3" rx="1.5" fill="var(--line)" /><rect x="2" y="8.5" width="16" height="3" rx="1.5" fill="var(--line)" />
      <rect x="2" y="4" width="16" height="3" rx="1.5" fill={on ? 'var(--hold-text)' : 'var(--muted)'} />
    </svg>
  );
  const hold = toneColor('hold');
  return (
    <div className="flex flex-col gap-3">
      <Sec tone="hold" extra={<span className="ml-auto text-help font-normal text-muted">{t`${layers.length} 個`}</span>}>{head}</Sec>
      <div className="relative">
        <div className={many ? `grid gap-1.5 overflow-y-auto pt-2.5 pr-1 pb-1 ${compact ? 'max-w-[440px] grid-cols-4' : 'max-w-[600px] grid-cols-5'} max-h-[190px]` : 'flex flex-wrap gap-2 pt-2.5'}>
          {layers.map((l, i) => {
            const on = l.id === value, here = l.id === layer && !allowCurrent && !on;
            return (
              <button key={l.id} disabled={here} aria-pressed={on} onClick={() => onPick(l.id)}
                className={`relative flex items-center text-left ${many ? 'h-[50px] gap-2 rounded-[10px] px-2.5' : 'max-w-44 min-w-[104px] gap-2 rounded-[11px] px-2.5 py-2.5 pr-3'} ${on ? 'border-2' : here ? 'cursor-default border border-dashed border-line' : 'border border-line hover:border-muted'} bg-[var(--key-fill)]`}
                style={on ? {borderColor: hold, background: toneTint('hold'), color: hold} : undefined}>
                {l.id === layer && <span className="absolute -top-2 right-2 rounded-lg border border-line bg-panel px-1.5 text-[9.5px] leading-4 text-muted">{many ? t('いま') : t('いまのレイヤー')}</span>}
                {!many && mark(on)}
                <span className="flex min-w-0 flex-col">
                  <span className={`font-bold leading-tight ${many ? 'text-[15px]' : 'text-base'} ${here ? 'text-muted' : ''}`}>{i}</span>
                  <span className={`truncate text-[10.5px] ${on ? '' : 'text-muted'}`}>{l.name || t('名前なし')}</span>
                </span>
              </button>
            );
          })}
        </div>
        {many && layers.length > (compact ? 12 : 15) && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-7 bg-linear-to-b from-transparent to-panel" />}
      </div>
    </div>
  );
}

const clickIcon = <svg width="20" height="24" viewBox="0 0 20 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="2" y="1.5" width="16" height="21" rx="8" /><path d="M10 1.5v8M2 9.5h16" /><path d="M3 9V8a7 7 0 0 1 7-6.5v8z" fill="currentColor" stroke="none" /></svg>;
const moveIcon = <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2v20M2 12h20" /><path d="M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3" /></svg>;
const scrollIcon = <svg width="26" height="24" viewBox="0 0 26 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><rect x="2" y="1.5" width="14" height="21" rx="7" /><path d="M9 6v4" /><path d="M22 4v16M20 6l2-2 2 2M20 18l2 2 2-2" /></svg>;
