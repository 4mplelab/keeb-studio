import {useState} from 'react';
import {preview, restore, type Apply, type Sources} from '../lib/backup';
import {readPresets} from '../lib/presets';
import {t} from '../lib/i18n';
import {useAsk} from './Dialog';
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger} from './ui/dropdown-menu';

/**
 * 「プリセット ▾」on the keymap: pick a preset, see what changes, and switch to it — the same preview and restore
 * as the バックアップ page, where presets are made and managed. Nothing is saved to the keyboard until the save bar.
 */
export function PresetMenu({sources, apply, onAppearance, onManage, onError}: {
  sources: Sources | null; apply: Apply; onAppearance: (a: unknown) => void; onManage: () => void; onError: (message: string) => void;
}) {
  const [presets, setPresets] = useState<ReturnType<typeof readPresets>>([]);
  const ask = useAsk();

  const pick = async (i: number) => {
    const x = presets[i];
    if (!x || !sources) return;
    const {lines, missing} = preview(x.backup, sources);
    const ok = await ask.confirm({
      title: t`プリセット「${x.name}」に切り替えますか？`, ok: t('切り替える'),
      body: <>
        <ul className="list-disc pl-5">{lines.map(l => <li key={l}>{l}</li>)}</ul>
        {missing.length > 0 && <p className="mt-2">{t('この FW にない動作は戻しません：')}{missing.join('、')}</p>}
        <p className="mt-2">{t('キーマップ・コンボなどは「キーボードに保存」を押すまで確定しません。')}</p>
      </>,
    });
    if (!ok) return;
    try {
      await restore(x.backup, sources, apply);
      if (x.backup.appearance) onAppearance(x.backup.appearance);
    } catch (e) { onError((e as Error).message); }
  };

  return (
    // The presets are read when the menu opens (they live in this browser and change on the バックアップ page).
    <DropdownMenu onOpenChange={o => { if (o && sources) setPresets(readPresets(sources.deviceName)); }}>
      <DropdownMenuTrigger asChild>
        <button disabled={!sources} className="rounded-md border border-line bg-panel px-3 py-[7px] text-[13px] hover:border-text disabled:opacity-40">{t('プリセット ▾')}</button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-[220px]">
        {presets.length === 0 && <span className="block px-2.5 py-2 text-muted">{t('まだありません。')}</span>}
        {presets.map((x, i) => <DropdownMenuItem key={x.name} onSelect={() => void pick(i)}>{x.name}</DropdownMenuItem>)}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onManage} className="text-muted data-[highlighted]:text-text">{t('プリセットを作る・管理する…')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
