import {useEffect, useRef, useState} from 'react';
import {Pick} from './ui/select';
import {t} from '../lib/i18n';
import {Tip} from './ui/tooltip';

interface Props {
  layers: {id: number; name: string}[]; current: number; onSelect: (index: number) => void;
  /** Absent: this keyboard (or the demo) cannot change layers right now. */
  edit?: {
    /** maxName: a name's limit in bytes (so at most that many characters; a longer one in bytes is refused with why). */
    canAdd: boolean; maxName: number; busy: boolean;
    uses: (layerId: number) => number;
    onAdd: () => void; onRename: (id: number, name: string) => void; onMove: (from: number, to: number) => void; onRemove: (index: number) => void;
  };
  loading?: boolean;
}

/** Layer pills (screen design) with add, and for the current layer: rename, move and delete. */
export function LayerBar({layers, current, onSelect, edit, loading}: Props) {
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const box = useRef<HTMLDivElement>(null), small = useRef<HTMLDivElement>(null);
  useEffect(() => { setMenu(false); setRenaming(false); setConfirm(false); }, [current, layers.length]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (![box.current, small.current].some(b => b?.contains(e.target as Node))) { setMenu(false); setConfirm(false); } };
    addEventListener('mousedown', close);
    return () => removeEventListener('mousedown', close);
  }, [menu]);
  const layer = layers[current];
  const item = 'block w-full rounded px-3 py-1.5 text-left text-[13px] hover:bg-ground disabled:opacity-40';
  const l = layer;
  /** The current layer's menu: rename, move, delete (with a confirmation). */
  const menuOf = (i: number) => edit && (
            <div role="menu" className="absolute left-0 top-full z-20 mt-1 w-56 rounded-md border border-line bg-panel p-1 shadow-lg">
                {!confirm ? <>
                  <button role="menuitem" className={item} onClick={() => { setMenu(false); setRenaming(true); }}>{t('名前を変更')}</button>
                  <button role="menuitem" className={item} disabled={i === 0 || edit.busy} onClick={() => { setMenu(false); edit.onMove(i, i - 1); onSelect(i - 1); }}>{t('左へ移動')}</button>
                  <button role="menuitem" className={item} disabled={i === layers.length - 1 || edit.busy} onClick={() => { setMenu(false); edit.onMove(i, i + 1); onSelect(i + 1); }}>{t('右へ移動')}</button>
                  <button role="menuitem" className={`${item} text-accent-text`} disabled={layers.length <= 1 || edit.busy} onClick={() => setConfirm(true)}>{t('削除…')}</button>
                </> : (
                  <div className="flex flex-col gap-2 p-2 text-[13px]">
                    <span>{t`「${layer?.name || i}」を削除しますか？`}{edit.uses(l.id) ? t`このレイヤーを使うキーが ${edit.uses(l.id)} 個あります（そのキーは働かなくなります）。` : ''}{t('元に戻す（⌘Z）か、保存する前なら破棄で戻せます。')}</span>
                    <div className="flex gap-2">
                      <button className="rounded bg-accent px-3 py-1 text-white" onClick={() => { setMenu(false); setConfirm(false); edit.onRemove(i); onSelect(Math.max(0, i - 1)); }}>{t('削除する')}</button>
                      <button className="rounded border border-line px-3 py-1" onClick={() => setConfirm(false)}>{t('やめる')}</button>
                    </div>
                  </div>
                )}
              </div>
  );
  const renameForm = (wide: boolean) => edit && l && (
    <form onSubmit={e => { e.preventDefault(); const v = new FormData(e.currentTarget).get('name'); edit.onRename(l.id, String(v ?? '').trim()); setRenaming(false); }} className={wide ? 'min-w-0 flex-1' : ''}>
      <input name="name" autoFocus defaultValue={l.name} maxLength={edit.maxName || undefined} aria-label={t('レイヤーの名前')}
        onBlur={e => { edit.onRename(l.id, e.target.value.trim()); setRenaming(false); }}
        onKeyDown={e => { if (e.key === 'Escape') setRenaming(false); }}
        className={`${wide ? 'w-full rounded-md' : 'w-36 rounded-full'} border border-text bg-panel px-3.5 py-1.5 text-[13px]`} />
    </form>
  );
  // Its place is kept while it cannot be used yet (still loading, locked), so the row does not move when it appears.
  const add = <Tip label={edit ? edit?.canAdd ? t('レイヤーを追加') : t('これ以上追加できません（FW の上限）') : null}><span className="inline-flex"><button className={`add rounded-full border border-line bg-panel px-3.5 py-1.5 text-[13px] disabled:opacity-40 ${edit ? '' : 'invisible'}`} aria-label={t('レイヤーを追加')}
    disabled={!edit?.canAdd || edit.busy} onClick={edit?.onAdd} tabIndex={edit ? undefined : -1}>＋</button></span></Tip>;
  return (
    <>
    {/* Small screens: a select instead of a row of pills, with the layer menu behind ⋯. */}
    <div ref={small} className="relative flex w-full items-center gap-2 sm:hidden">
      <span className="text-[13px] text-muted">{t('レイヤー')}</span>
      {renaming && edit ? renameForm(true) : (
        <Pick label={t('レイヤー')} value={current} onPick={onSelect} className="min-w-0 flex-1"
          options={layers.map((x, n) => [n, `${n} ${x.name || t('（名前なし）')}`] as const)} />
      )}
      {edit && <button aria-label={t('レイヤーの操作')} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(m => !m)}
        className="rounded-md border border-line bg-panel px-2.5 py-1.5 text-[13px]">⋯</button>}
      {add}
      {menu && edit && <div className="absolute right-0 top-full z-20 w-56">{menuOf(current)}</div>}
    </div>
    <div className="hidden flex-wrap items-center gap-2 sm:flex">
      <span className="mr-1 text-[13px] text-muted">{t('レイヤー')}</span>
      {layers.map((l, i) => i === current && renaming && edit ? (
        <div key={l.id}>{renameForm(false)}</div>
      ) : (
        <div key={l.id} ref={i === current ? box : undefined} className="relative">
          <button onClick={() => (i === current && edit ? setMenu(m => !m) : onSelect(i))} onDoubleClick={() => edit && i === current && setRenaming(true)}
            className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] ${i === current ? 'border-text bg-text text-ground' : 'border-line bg-panel'}`}
            aria-haspopup={i === current && edit ? 'menu' : undefined} aria-expanded={i === current && edit ? menu : undefined}>
            <span className="font-mono text-[11px] opacity-70">{i}</span>{l.name || t('（名前なし）')}{i === current && edit && <span className="text-[10px] opacity-70">▾</span>}
          </button>
          {i === current && menu && edit && menuOf(i)}
        </div>
      ))}
      {add}
      {loading && <span className="text-help text-muted">{t('ほかのレイヤーを読み込み中…')}</span>}
    </div>
    </>
  );
}
