import {useEffect, useRef, useState, type ReactNode} from 'react';
import type {Snapshot} from '@4mplelab/keebline';
import {ALL_PARTS, collect, parse, preview, restore, type Apply, type Backup, type Part, type Sources} from '../lib/backup';
import {defaultColors} from '../lib/appearance';
import {exportKeyboardHub, fromKeyboardHub, isKeyboardHub, notCarried} from '../lib/keyboard-hub';
import {KeymapView} from './KeymapView';
import {Btn, Card, Muted, Page, Seg} from './SettingsPages';
import {t} from '../lib/i18n';
import {useDark} from '../lib/use-dark';
import {useAsk} from './Dialog';
import {readPresets, writePresets, type Preset} from '../lib/presets';
import {Checkbox} from './ui/checkbox';
import {definitions, matchDefinition, type KeyboardDefinition} from '../lib/definitions';
import {shippedKeymap} from '../lib/shipped-keymap';
import {migrate} from '../lib/migrate';

interface Props {
  sources: Sources | null; apply: Apply; snapshot: Snapshot; hidden: Set<number>; outside?: Set<number>; layer: number;
  colors?: {case?: string; caps?: string}; onAppearance: (a: unknown) => void;
  /** The key labels' layout (外見), written into KeyboardHub files. */
  layout?: 'us' | 'jis';
}

interface Pending {
  backup: Backup; lines: string[]; missing: string[]; from: string; notes?: string[];
  /** Another keyboard's file (migrateFrom): the file as read, and whether keys left as shipped keep this keyboard's. */
  move?: {source: KeyboardDefinition; original: Backup; keep: boolean; kept: number};
}

/** バックアップ (screen design): save to a file, restore from one (after a preview), presets, and keymap images. */
export function BackupPage(p: Props) {
  const ask = useAsk();
  const device = p.snapshot.deviceName;
  const [parts, setParts] = useState<Set<Part>>(new Set(ALL_PARTS));
  const [busy, setBusy] = useState('');
  // Errors in red; what was done (保存しました, 戻しました) in the normal text colour.
  const [message, setMessage] = useState(''), [failed, setFailed] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  // Another keyboard's backup this one can take (keyboard.json migrateFrom: LisM → LisM Pro).
  const here = definitions.find(d => d.id === p.sources?.definitionId);
  const movable = (b: Backup) => { const from = definitions.find(d => d.id === b.keyboard.id) ?? matchDefinition(b.keyboard.deviceName); return from && here?.migrateFrom?.includes(from.id) ? from : null; };
  const moved = (original: Backup, from: KeyboardDefinition, keep: boolean, name: string): Pending => {
    // The old keyboard's socket keys also count as unchanged when &none or the module's default.
    const socket = (layer: number, position: number) => from.slots.filter(x => x.positions.includes(position)).flatMap(x => {
      const d = x.defaults?.[String(layer)]?.[String(position)];
      return [{behavior: 'none', param1: 0, param2: 0}, ...(d ? [{behavior: d.alias, param1: d.param1, param2: d.param2}] : [])];
    });
    const palette = {case: (here?.colors?.case ?? defaultColors.case).map(([, c]) => c), caps: (here?.colors?.caps ?? defaultColors.caps).map(([, c]) => c)};
    const {backup, kept} = migrate(original, p.sources!, {keep, defaults: shippedKeymap(from), socket, palette});
    return {backup, ...preview(backup, p.sources!), from: name, move: {source: from, original, keep, kept}};
  };
  const [format, setFormat] = useState<'own' | 'hub'>('own');
  const [presets, setPresets] = useState(() => readPresets(device));
  const [scope, setScope] = useState<'all' | 'one'>('all');
  const [kind, setKind] = useState<'png' | 'svg'>('png');
  const drawings = useRef<HTMLDivElement>(null);
  const blocked = !p.sources ? (p.snapshot.demo ? t('デモでは使えません。') : t('変えるには、キーボード側で Studio のロックを解除してください。')) : null;

  const run = async (label: string, f: () => Promise<void>) => { setBusy(label); setMessage(''); setFailed(false); try { await f(); } catch (e) { setMessage((e as Error).message); setFailed(true); } finally { setBusy(''); } };
  const download = (name: string, blob: Blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  // The local date (toISOString is UTC: before 9:00 in Japan it would say yesterday).
  const now = new Date(), stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`, fileName = `${device}-${stamp}.json`;

  const hubName = `${device}-${stamp}.keymap.json`;
  const save = () => run(t('保存中…'), async () => {
    if (format === 'hub') {
      const doc = await exportKeyboardHub(p.sources!, `${device} ${stamp}`, p.layout ?? 'us');
      download(hubName, new Blob([JSON.stringify(doc, null, 2)], {type: 'application/json'}));
      setMessage(t`${hubName} を保存しました。`);
      return;
    }
    const b = await collect(p.sources!, parts);
    download(fileName, new Blob([JSON.stringify(b, null, 1)], {type: 'application/json'}));
    setMessage(t`${fileName} を保存しました。`);
  });
  const open = (file: File) => run(t('読み込み中…'), async () => {
    const text = await file.text();
    // A KeyboardHub keymap (DYA Studio's "ファイルに保存", Abyss): turned into a backup of this keyboard.
    let json: unknown = null; try { json = JSON.parse(text); } catch { /* parse() explains */ }
    if (isKeyboardHub(json)) {
      const {backup, notes} = fromKeyboardHub(json, p.sources!);
      setPending({backup, ...preview(backup, p.sources!), from: file.name, notes: [...notCarried(), ...(notes.length ? [t`この FW にない動作は戻しません：${notes.join('、')}`] : [])]});
      return;
    }
    const b = parse(text);
    const from = b.keyboard.deviceName !== device ? movable(b) : null;
    if (from) { setPending(moved(b, from, true, file.name)); return; }
    if (b.keyboard.deviceName !== device) throw Error(t`別の機種のファイルです（${b.keyboard.deviceName}）。${device} のファイルを選んでください。`);
    setPending({backup: b, ...preview(b, p.sources!), from: file.name});
  });
  const confirm = () => pending && run(t('戻しています…'), async () => {
    await restore(pending.backup, p.sources!, p.apply);
    if (pending.backup.appearance) p.onAppearance(pending.backup.appearance);
    setPending(null);
    setMessage(t('戻しました。画面の右上の「キーボードに保存」で確定します。') + (pending.backup.sockets?.length ? t('付けるモジュールが変わるときは、保存したあと左右の電源を入れ直すと切り替わります。') : ''));
  });

  const addPreset = () => run(t('作成中…'), async () => {
    const name = await ask.prompt({title: t('プリセットの名前'), body: t('いまの設定（キーマップ・コンボなど・判定時間・モジュール）に名前を付けて、このブラウザに残します。'), value: t`プリセット ${presets.length + 1}`, ok: t('作成')});
    if (!name) return;
    const list = [...presets.filter(x => x.name !== name), {name, at: new Date().toISOString(), backup: await collect(p.sources!, new Set(['keymap', 'runtime', 'timing', 'modules']))}];
    if (!writePresets(device, list)) throw Error(t('ブラウザに保存できませんでした（容量がいっぱいです）'));
    setPresets(list);
  });
  const usePreset = (x: Preset) => { setPending({backup: x.backup, ...preview(x.backup, p.sources!), from: t`プリセット「${x.name}」`}); };
  const overwrite = (x: Preset) => run(t('上書き中…'), async () => {
    if (!(await ask.confirm({title: t`プリセット「${x.name}」を、いまの設定で上書きしますか？`, ok: t('上書きする')}))) return;
    const list = presets.map(y => (y === x ? {...y, at: new Date().toISOString()} : y));
    const i = presets.indexOf(x);
    list[i] = {...list[i], backup: await collect(p.sources!, new Set(['keymap', 'runtime', 'timing', 'modules']))};
    writePresets(device, list); setPresets(list);
  });
  const rename = async (x: Preset) => { const name = await ask.prompt({title: t('新しい名前'), value: x.name, ok: t('名前を変える')}); if (!name) return; const list = presets.map(y => (y === x ? {...y, name} : y)); writePresets(device, list); setPresets(list); };
  const remove = async (x: Preset) => { if (!(await ask.confirm({title: t`プリセット「${x.name}」を削除しますか？`, ok: t('削除する'), danger: true}))) return; const list = presets.filter(y => y !== x); writePresets(device, list); setPresets(list); };

  const exportImage = () => run(t('書き出し中…'), async () => {
    const svgs = [...(drawings.current?.querySelectorAll('svg[data-layer]') ?? [])] as SVGSVGElement[];
    const chosen = scope === 'all' ? svgs : svgs.filter(s => Number(s.dataset.layer) === p.layer);
    const {svg, width, height} = compose(chosen, p.snapshot);
    if (kind === 'svg') { download(`${device}-keymap.svg`, new Blob([svg], {type: 'image/svg+xml'})); return; }
    const img = new Image(), url = URL.createObjectURL(new Blob([svg], {type: 'image/svg+xml'}));
    await new Promise((ok, ng) => { img.onload = ok; img.onerror = () => ng(Error(t('画像を作れませんでした'))); img.src = url; });
    const canvas = document.createElement('canvas'); canvas.width = width * 2; canvas.height = height * 2;
    const ctx = canvas.getContext('2d')!; ctx.scale(2, 2); ctx.drawImage(img, 0, 0, width, height); URL.revokeObjectURL(url);
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'));
    if (blob) download(`${device}-keymap.png`, blob);
  });

  const toggle = (x: Part) => setParts(s => { const n = new Set(s); if (n.has(x)) n.delete(x); else n.add(x); return n; });
  return (
    <Page title={t('バックアップ')}>
      {(message || busy) && <p className={`text-sm ${busy ? 'text-muted' : failed ? 'text-accent-text' : 'text-text'}`}>{busy || message}</p>}
      {pending && (
        <section className="flex flex-col gap-3 rounded-lg border border-text bg-panel px-4 py-5 sm:px-7 sm:py-6">
          <h2 className="text-base font-bold">{t`${pending.from} から戻す前に確認してください`}</h2>
          {pending.move && (() => { const m = pending.move, from = m.source.name, to = here?.name ?? device; return (
            <div className="flex flex-col gap-2">
              <p className="text-sm">{t`${from} のファイルを、${to} に移します。`}</p>
              <Seg value={m.keep ? 'keep' : 'all'} options={[['keep', t('変えたキーだけ移す')], ['all', t`すべて ${from} のとおりにする`]]}
                onPick={v => setPending(moved(m.original, m.source, v === 'keep', pending.from))} />
              <Muted>{m.keep ? <>{t`${from} の初期のままのキーは、${to} の初期の割り当てを残します（スクロールの向き・電池の切り替え・ロック解除など）。`}{m.kept > 0 && <><br />{t`${to} のまま残すキー：${m.kept} か所`}</>}</> : t`キーの割り当てを、すべて ${from} のとおりにします。`}<br />{t`${to} にしかないキー・レイヤーは、いまのままです。`}</Muted>
            </div>
          ); })()}
          <ul className="list-disc pl-5 text-sm leading-relaxed">{pending.lines.map(l => <li key={l}>{l}</li>)}</ul>
          {pending.missing.length > 0 && <Muted>{t('この FW にない動作は戻しません：')}{pending.missing.join('、')}</Muted>}
          {p.sources?.sockets?.some(x => x.missing && pending.backup.sockets?.some(y => y.slot === x.slot)) && <Muted>{t('つながっていない側があるので、その側のモジュールの種類は戻しません。')}</Muted>}
          {pending.notes?.map(n => <Muted key={n}>{n}</Muted>)}
          <Muted>{t('戻すまではキーボードは変わりません。戻したあとも、キーマップ・コンボなどは「キーボードに保存」を押すまで確定しません。')}</Muted>
          <div className="flex gap-2.5"><Btn disabled={!!busy} onClick={() => void confirm()}>{t('戻す')}</Btn><Btn onClick={() => setPending(null)}>{t('やめる')}</Btn></div>
        </section>
      )}
      <MigrationGuide />
      <div className="flex flex-wrap gap-5">
        <Card title={t('ファイルに保存')} grow>
          <Muted>{t('キーボードに入っている設定を、このパソコンにファイルで保存します。')}</Muted>
          {blocked ? <Muted>{blocked}</Muted> : <>
            <Seg value={format} options={[['own', t('このアプリの形式')], ['hub', t('DYA Studio などと共通の形式')]]} onPick={setFormat} />
            {format === 'hub' ? <Muted>{t('KeyboardHub 形式（keymap.json）です。DYA Studio の「キーマップ保存/共有」→「ファイルから反映」や Abyss で読めます。キーマップ・コンボ・マクロ・モジュールの設定が入ります（タップダンスと判定時間は入りません）。')}</Muted> : (
            <div className="flex flex-col gap-2 text-sm">
              {([['keymap', t('キーマップ（レイヤーを含む）')], ['runtime', t('コンボ・マクロ・タップダンス')], ['timing', t('判定時間')], ['modules', t('モジュール（付けているモジュール・ポインター・動く向き・エンコーダーと感度）')], ['connection', t('接続の設定・電波（BLE の登録は入りません）')], ['device', t('省電力・LED・本体の設定（LisM Pro）')], ['appearance', t('設定の画面（見た目・キーボードの色・ボールの大きさ・エンコーダーの押し込みの有無。このブラウザの設定）')]] as [Part, string][]).map(([id, label]) => (
                <label key={id} className="flex items-center gap-2"><Checkbox checked={parts.has(id)} onCheckedChange={() => toggle(id)} /> {label}</label>
              ))}
            </div>
            )}
            <Primary disabled={!!busy || (format === 'own' && !parts.size)} onClick={() => void save()}>{t('保存する（')}{format === 'hub' ? hubName : fileName}）</Primary>
          </>}
        </Card>
        <Card title={t('ファイルから戻す')} grow>
          {blocked ? <Muted>{blocked}</Muted> : (
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-[1.5px] border-dashed border-line p-7 text-[13px] text-muted"
              onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void open(f); }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" /></svg>
              {t('ファイルをここに置くか、押して選ぶ')}
              <input type="file" accept=".json" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void open(f); e.target.value = ''; }} />
            </label>
          )}
          <Muted>{t('戻す前に、いまの設定との違いを見せます。戻すまではキーボードは変わりません。別の機種のファイルは使えません。')}<br />
            {here?.migrateFrom?.length ? <>{t`${here.migrateFrom.map(id => definitions.find(d => d.id === id)?.name ?? id).join('、')} のファイルは、${here.name} に移せます。`}<br /></> : null}{t('DYA Studio の「キーマップ保存/共有」→「ファイルに保存」で作った keymap.json も読めます（移行用）。')}</Muted>
        </Card>
      </div>
      <Card title={t('プリセット')} aside={t('設定の組み合わせに名前を付けて、このブラウザに残します')}>
        {blocked ? <Muted>{blocked}</Muted> : <>
          {presets.length === 0 && <Muted>{t('まだありません。')}</Muted>}
          {presets.map(x => (
            <div key={x.name} className="flex flex-wrap items-center gap-3 rounded-md border border-line bg-panel px-3.5 py-3">
              <span className="font-medium">{x.name}</span><span className="text-help text-muted">{new Date(x.at).toLocaleDateString('ja-JP', {month: 'long', day: 'numeric'})}</span>
              <span className="ml-auto flex flex-wrap gap-2">
                <Btn onClick={() => usePreset(x)}>{t('このプリセットに切り替える…')}</Btn><Btn onClick={() => void overwrite(x)}>{t('いまの設定で上書き')}</Btn>
                <Btn onClick={() => void rename(x)}>{t('名前を変える')}</Btn><Btn danger onClick={() => void remove(x)}>{t('削除')}</Btn>
              </span>
            </div>
          ))}
          <Btn add disabled={!!busy} onClick={() => void addPreset()}>{t('＋ いまの設定をプリセットにする')}</Btn>
          <Muted>{t('切り替える前に差分を見せます。切り替えたあとは、ほかの変更と同じく「キーボードに保存」で確定します。')}</Muted>
        </>}
      </Card>
      <Card title={t('キーマップを画像に書き出す')}>
        <div className="flex flex-wrap items-center gap-2.5 text-sm">
          <Seg value={scope} options={[['all', t('すべてのレイヤー')], ['one', t('表示中のレイヤー')]]} onPick={setScope} />
          <Seg value={kind} options={[['png', 'PNG'], ['svg', 'SVG']]} onPick={setKind} />
          <Primary disabled={!!busy} onClick={() => void exportImage()}>{t('書き出す')}</Primary>
        </div>
        <Muted>{t('表示は、キーマップの画面と同じ表記・keymap-drawer の設定を使います。')}</Muted>
        <div ref={drawings} aria-hidden="true" className="pointer-events-none fixed top-0 -left-[3000px] w-[1000px]">
          {p.snapshot.layers.map((l, i) => <div key={l.id} className="h-[400px]"><KeymapView snapshot={p.snapshot} layer={i} hidden={p.hidden} colors={p.colors} outside={p.outside} /></div>)}
        </div>
      </Card>
    </Page>
  );
}

function Primary({disabled, onClick, children}: {disabled?: boolean; onClick: () => void; children: ReactNode}) {
  return <button disabled={disabled} onClick={onClick} className="self-start rounded-md bg-text px-4 py-[9px] text-[13px] font-medium text-ground disabled:opacity-40">{children}</button>;
}

/** One SVG with every chosen layer under its name, CSS variables replaced by their current values. */
function compose(svgs: SVGSVGElement[], snapshot: Snapshot) {
  const width = 1000, each = 400, title = 36, height = svgs.length * (each + title) + 20;
  const vars = getComputedStyle(document.documentElement);
  const resolve = (s: string) => s.replace(/var\((--[\w-]+)(?:,[^)]*)?\)/g, (_, v) => vars.getPropertyValue(v).trim() || '#000');
  const bg = vars.getPropertyValue('--ground').trim(), fg = vars.getPropertyValue('--text').trim();
  const body = svgs.map((s, i) => {
    const y = i * (each + title) + 10, name = snapshot.layers[Number(s.dataset.layer)]?.name ?? '';
    const inner = resolve(s.innerHTML), vb = s.getAttribute('viewBox') ?? '0 0 100 100';
    return `<text x="20" y="${y + 24}" font-size="18" font-family="sans-serif" fill="${fg}">${Number(s.dataset.layer)} ${escape(name)}</text>`
      + `<svg x="0" y="${y + title}" width="${width}" height="${each}" viewBox="${vb}">${inner}</svg>`;
  }).join('');
  return {width, height, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${bg}"/>${body}</svg>`};
}
const escape = (s: string) => s.replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]!));

/** The app's current light / dark look (the 外見 choice, else the OS), following changes. */

/**
 * FW を更新するとき: carrying the settings over a firmware update that clears them (settings_reset),
 * with screenshots of this page (public/guide, taken from the demo in light and dark).
 */
function MigrationGuide() {
  const dark = useDark();
  const img = (name: string, alt: string, wide = false) => (
    <img src={`${import.meta.env.BASE_URL}guide/${dark ? 'dark' : 'light'}/${name}.png`} alt={alt} loading="lazy"
      className={`mt-2 rounded-md border border-line ${wide ? 'w-full' : 'w-full max-w-[420px]'}`} />
  );
  const steps: [ReactNode, ReactNode?][] = [
    [<>{t('いまの FW のまま、このページの「ファイルに保存」で保存します。')}<br />{t('項目はチェックを入れたままで大丈夫です。')}</>, img('1-save', t('ファイルに保存'))],
    [<>{t('左右とも、先に設定を消す FW（名前に settings-reset が付いた .uf2）を書き込みます。')}<br />{t('そのあと、新しい FW を書き込みます。')}<br />
      <span className="text-help text-muted">{t('書き込み方は「本体」ページの「更新のしかた」にあります。')}</span></>],
    [<>{t('キーボードにつなぎ直し、このページの「ファイルから戻す」に、1 で保存したファイルを置きます。')}</>, img('2-restore-drop', t('ファイルから戻す'))],
    [<>{t('戻す内容が出るので、確かめて「戻す」を押します。')}</>, img('3-restore-confirm', t('戻す前の確認'), true)],
    [<>{t('画面の右上の保存ボタンを押して、キーボードに保存します。')}</>, img('4-save-bar', t('キーボードに保存'))],
    [<>{t('BLE の登録（ペアリング情報）は戻りません。')}<br />{t('相手の機器でキーボードを削除してから、登録し直してください。')}</>],
  ];
  return (
    <details className="surface rounded-lg border border-line bg-panel px-4 py-4 sm:px-7">
      <summary className="cursor-pointer text-[15px] font-bold">{t('FW を更新するとき（設定を引き継ぐ）')}</summary>
      {/* Who needs this: only an update whose release notes say the settings are cleared. */}
      <div className="glow glow-warn mt-3 rounded-md px-4 py-3 text-[13px] leading-relaxed">
        <strong>{t('リリースノートに「設定が消える」とある版に更新するときの手順です。')}</strong><br />
        {t('その版をそのまま書き込むと、キーマップ・コンボ・BLE の登録などの設定がすべて消えます。')}<br />
        {t('ほかの版の更新では、この手順はいりません。')}
      </div>
      <p className="pt-2 text-help leading-relaxed text-muted">{t('4mple Keeb Studio だけでできます（DYA Studio など、ほかのアプリは使いません）。')}</p>
      <ol className="flex flex-col gap-5 pt-4">
        {steps.map(([text, pic], i) => (
          <li key={i} className="flex gap-3">
            <span className="flex size-[22px] flex-none items-center justify-center rounded-full bg-text text-[11px] font-bold text-ground">{i + 1}</span>
            <div className="min-w-0 flex-1 text-[13px] leading-relaxed">{text}{pic}</div>
          </li>
        ))}
      </ol>
      <p className="pt-4 text-help leading-relaxed text-muted">{t('長押しの細かい設定（flavor など）は、前の FW にない設定なので、新しい FW の初期値から始まります。')}</p>
    </details>
  );
}
