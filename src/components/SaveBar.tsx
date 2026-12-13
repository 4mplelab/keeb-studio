import {useEffect, useState} from 'react';
import {Dialog, DialogClose, DialogContent, DialogTitle} from './ui/dialog';
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger} from './ui/dropdown-menu';
import type {Change} from '../lib/use-editor';
import {t} from '../lib/i18n';

/**
 * Saving, in the header: one split button that is always there.
 *   保存 — enabled (dark red, with the unsaved count beside the word) only while something is unsaved;
 *          "✓ 保存しました" for a moment after saving.
 *   ▾    — the changes (diff) and discard, only while something is unsaved.
 */
export function SaveBar({changes, layerChanges, unsaved, fromKeyboard = false, busy, saving = false, justSaved, describe, onSave, onDiscard}: {
  changes: Change[]; layerChanges: string[]; unsaved: boolean;
  /** The keyboard had unsaved keymap changes when it was read (a reconnection, Studio locked and unlocked): not in the list. */
  fromKeyboard?: boolean;
  /** busy: something is being written (a key, a layer move…), so it cannot be pressed; saving: it is saving. */
  busy: boolean; saving?: boolean; describe: (c: Change) => {where: string; before: string; after: string};
  /** Just saved: the button says so for a moment. */
  justSaved?: boolean;
  onSave: () => void; onDiscard: () => void;
}) {
  const [diff, setDiff] = useState(false);
  const [menu, setMenu] = useState(false);
  const count = changes.length + layerChanges.length;
  const can = unsaved && !busy;
  useEffect(() => { if (!unsaved) setMenu(false); }, [unsaved]);
  // One button to the eye: the colour (and the frame when it cannot be pressed) is on the pair, no line between.
  // Just saved: the success green of the app's chips (使用中, 前回つないだキーボード).
  const done = justSaved && !unsaved;
  const tone = can ? 'bg-accent text-white' : done ? 'glow glow-ok' : 'border border-line bg-panel text-muted';
  return (
    <>
      <div className={`relative flex h-8 rounded-md transition-colors duration-300 ${tone}`}>
        <button disabled={!can} onClick={onSave} title={t('キーボードに保存')}
          className={`flex items-center gap-1.5 whitespace-nowrap rounded-l-md pr-1.5 pl-3 text-[13px] font-bold ${justSaved ? 'disabled:opacity-100' : 'disabled:opacity-60'}`}>
          {justSaved && !unsaved ? <span className="flex items-center gap-1.5 font-normal"><svg width="13" height="13" viewBox="0 0 12 12" aria-hidden="true"><path className="check-draw" d="M2 6.5l2.6 2.5L10 3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>{t('保存しました')}</span>
            : saving ? t('保存しています…')
              : <><span className="xl:hidden">{t('保存')}</span><span className="hidden xl:inline">{t('キーボードに保存')}</span></>}
          {can && count > 0 && (
            <span aria-label={t`未保存 ${count} 件`} className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-white px-1 text-[11px] font-bold text-accent">{count}</span>
          )}
        </button>
        <DropdownMenu open={menu} onOpenChange={setMenu}>
          <DropdownMenuTrigger asChild>
            <button disabled={!can} aria-label={t('変更を見る・破棄')} className="flex w-7 items-center justify-center rounded-r-md disabled:opacity-60">
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="min-w-[240px]">
            <DropdownMenuItem disabled={!count && !fromKeyboard} onSelect={() => setDiff(true)}>{count ? t`変更を見る（${count} 件）` : t('変更を見る')}</DropdownMenuItem>
            <DropdownMenuItem onSelect={onDiscard}>
              <span className="text-accent-text">{t('破棄')}</span><span className="text-help text-muted">{t('保存していない変更を取り消します')}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Dialog open={diff} onOpenChange={setDiff}>
        <DialogContent aria-describedby={undefined} onOpenAutoFocus={e => e.preventDefault()} className="max-h-[80vh] max-w-xl overflow-y-auto">
          <div className="mb-3 flex items-center justify-between"><DialogTitle>{count ? t`保存していない変更（${count} 件）` : t('保存していない変更')}</DialogTitle>
            <DialogClose aria-label={t('閉じる')} className="flex size-7 items-center justify-center rounded-md text-muted hover:bg-ground hover:text-text">×</DialogClose></div>
          {fromKeyboard && <p className="mb-3 text-sm leading-relaxed text-muted">{t('キーボードに、この画面で変えていない未保存の変更があります（ここには出ません）。保存するとそのまま書き込みます。破棄すると、最後に保存した状態に戻ります。')}</p>}
          {layerChanges.length > 0 && <ul className="mb-3 list-disc pl-5 text-sm">{layerChanges.map(t => <li key={t}>{t}</li>)}</ul>}
          {changes.length > 0 && <table className="w-full text-sm">
            <thead><tr className="text-left text-muted"><th className="py-1 font-normal">{t('場所')}</th><th className="font-normal">{t('前')}</th><th className="font-normal">{t('後')}</th></tr></thead>
            <tbody>{changes.map(c => { const d = describe(c); return (
              <tr key={`${c.layerId}:${c.position}`} className="border-t border-line"><td className="py-1.5">{d.where}</td><td className="text-muted">{d.before}</td><td className="font-medium">{d.after}</td></tr>
            ); })}</tbody>
          </table>}
          <div className="mt-4 flex justify-end gap-2.5">
            <button disabled={!unsaved || busy} onClick={() => { setDiff(false); onDiscard(); }} className="rounded-md border border-line px-4 py-2 text-[13px] hover:border-text disabled:opacity-40">{t('破棄')}</button>
            <button disabled={!unsaved || busy} onClick={() => { setDiff(false); onSave(); }} className="rounded-md bg-accent px-4 py-2 text-[13px] font-bold text-white disabled:opacity-40">{t('キーボードに保存')}</button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
