import {useState, type ReactNode} from 'react';
import type {Snapshot} from '@4mplelab/keebline';
import {defaultColors, legendColors, legendOf, type Appearance, type KeyboardColors, type LegendItem} from '../lib/appearance';
import type {Notation} from '../lib/roles';
import {KIND_MARK, KeymapView, type Tile} from './KeymapView';
import {Card, Choice, Page} from './SettingsPages';
import type {Dock} from './KeyEditor';
import {lang, setLang, t} from '../lib/i18n';
import {Checkbox} from './ui/checkbox';
import {Tip} from './ui/tooltip';
import {Label} from './ui/info';
import {handoffEnabled, setHandoffEnabled} from '../lib/viewer-handoff';
import {ChangelogLink, LicenseLink, PrivacyLink} from './SiteFooter';
import {SocialLinks} from './SocialLinks';
import {AiLinkCard} from './AiLinkCard';

interface Props {
  snapshot: Snapshot; hidden: Set<number>; tiles?: Tile[]; outside?: Set<number>; palette?: {case?: [string, string][]; caps?: [string, string][]};
  look: Appearance; onLook: (next: Partial<Appearance>) => void;
  /** The firmware converts US -> JIS itself (zmk-feature-endpoint-layout-shift): キーの文字 is not offered. */
  layoutShift?: boolean;
  colors: KeyboardColors; onColors: (next: KeyboardColors) => void;
  notation: Notation; onNotation: (n: Notation) => void; drawer: ReactNode;
  /** Keymap editing: where the key editor opens (the bottom one only on wide screens), and moving on after a key. */
  dock: Dock; onDock: (d: Dock) => void; advance: boolean; onAdvance: (on: boolean) => void;
}


/** 外見 (screen design): the keyboard's colours for the drawing, and how the app looks. Kept in this browser. */
export function AppearancePage(p: Props) {
  const cases = p.palette?.case ?? defaultColors.case, caps = p.palette?.caps ?? defaultColors.caps;
  return (
    <Page title={t('設定')} lead={<>{t('このアプリの言語と見た目、キーボードの図の見た目です。')}<br />{t('キーボードの設定は変わりません（このブラウザに保存）。')}</>}>
      <Card title={t('キーボードの色')}>
        <div className="rounded-lg bg-ground p-4" aria-label={t('選んだ色の見本')}>
          <KeymapView snapshot={p.snapshot} layer={0} hidden={p.hidden} tiles={p.tiles} colors={p.colors} outside={p.outside} />
        </div>
        <Swatches title={t('ケース')} list={cases} value={p.colors.case} onPick={c => p.onColors({case: c})} />
        <Swatches title={t('キーキャップ')} list={caps} value={p.colors.caps} onPick={c => p.onColors({caps: c})} />
        <span className="text-help text-muted">{t('ショップの色名から選べます。「元に戻す」で、アプリの色に合わせた表示に戻ります。')}</span>
        <button className="self-start rounded-md border border-line px-3 py-1.5 text-xs hover:border-text" onClick={() => p.onColors({case: undefined, caps: undefined})}>{t('元に戻す')}</button>
      </Card>
      <LegendCard look={p.look} onLook={p.onLook} outside={!!p.outside?.size} />
      <Card title={t('アプリ')}>
        <div className="grid grid-cols-[180px_minmax(0,1fr)] items-center gap-x-5 gap-y-4 text-sm max-sm:grid-cols-1">
          <span>{t('言語')}</span><Choice label={t('言語')} value={lang} options={[['ja', '日本語'], ['en', 'English']]} onPick={setLang} />
          <span>{t('テーマ')}</span><Choice label={t('テーマ')} value={p.look.theme} options={[['light', t('ライト')], ['dark', t('ダーク')], ['os', t('OS に合わせる')]]} onPick={theme => p.onLook({theme})} />
          <Label info={t('修飾キーの名前（Mac は ⌘・⌥、Windows は Win・Alt、Linux は Super・Alt）と、トラックパッドの OS ごとの操作に使います。「つないでいる接続先に合わせる」は、キーボードが判定した OS を使います（判定できないときはこのパソコンの OS）。')}>{t('使用する OS')}</Label><Choice label={t('使用する OS')} value={p.look.os} options={[['auto', t('つないでいる接続先に合わせる')], ['mac', 'Mac'], ['windows', 'Windows'], ['linux', 'Linux']]} onPick={os => p.onLook({os})} />
          <Label info={t('画面が切り替わるときや、メニューが開くときの動きです。「OS に合わせる」では、Mac の「視差効果を減らす」など、OS で動きを減らす設定がオンのときだけオフになります。')}>{t('アニメーション')}</Label>
          <Choice label={t('アニメーション')} value={p.look.motion} options={[['os', t('OS に合わせる')], ['full', t('オン')], ['reduce', t('オフ')]]} onPick={motion => p.onLook({motion})} />
          {/* A firmware that converts US -> JIS itself keeps the keymap in US: the choice is set per connection (接続) instead. */}
          {!p.layoutShift && <>
            <Label info={t('パソコンの入力の設定に合わせます。JIS 配列では、記号のキーに日本語キーボードで入力される文字を表示します。')}>{t('キーの文字')}</Label><Choice label={t('キーの文字')} value={p.look.layout} options={[['us', t('US 配列')], ['jis', t('JIS 配列')]]} onPick={layout => p.onLook({layout})} />
          </>}
          <Label info={t('キーマップやコンボの画面の図の大きさです。画面が狭いときは、入る大きさに縮みます。')}>{t('キーボードの大きさ')}</Label><Choice label={t('キーボードの大きさ')} value={p.look.size} options={[['s', t('小')], ['m', t('中')], ['l', t('大')]]} onPick={size => p.onLook({size})} />
          <span>{t('キーの表示')}</span><span className="text-[13px]">{p.drawer}</span>
        </div>
      </Card>
      <Card title={t('キーマップの編集')}>
        <div className="grid grid-cols-[180px_minmax(0,1fr)] items-center gap-x-5 gap-y-4 text-sm max-sm:grid-cols-1">
          <Label info={t('&mt LSHIFT A のような、ZMK の設定ファイルの書き方で表示します。画面の上の「表示」でも切り替えられます。')}>{t('キーの表記')}</Label>
          <label className="flex items-center gap-2 text-[13px]"><Checkbox checked={p.notation === 'zmk'} onCheckedChange={v => p.onNotation(v === true ? 'zmk' : 'easy')} />{t('キーの役割を ZMK のコードで表示')}</label>
          <Label info={t('フローティングは動かせる窓（角をドラッグして大きさも変えられます）、ダイアログは画面の中央に開きます。幅の狭い画面では、フローティングの代わりにキーボードの下に出ます。')}>{t('編集パネル')}</Label><Choice label={t('編集パネル')} value={p.dock} options={[['bottom', t('キーボードの下')], ['float', t('フローティング')], ['dialog', t('ダイアログ')]]} onPick={p.onDock} />
          <span>{t('割り当てたあと')}</span>
          <label className="flex items-center gap-2 text-[13px]"><Checkbox checked={p.advance} onCheckedChange={v => p.onAdvance(v === true)} />{t('次のキーを選ぶ')}</label>
        </div>
      </Card>
      <ViewerHandoff />
      <AiLinkCard />
      {/* This app's release notes and the fine print, as on the start screen's footer. Kept quiet, at the very end.
          The links are made for the footer's columns (self-start); in this row they are centred on the icons. */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-help text-muted *:self-center">
        <ChangelogLink /><LicenseLink /><PrivacyLink />
        <SocialLinks className="-ml-2" />
      </div>
    </Page>
  );
}

function Swatches({title, list, value, onPick}: {title: string; list: [string, string][]; value?: string; onPick: (c: string) => void}) {
  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-sm font-medium">{title}</span>
      <div className="flex flex-wrap items-center gap-3">
        {list.map(([name, hex]) => (
          <Tip key={hex} label={name}><button aria-label={name} onClick={() => onPick(hex)} style={{background: hex}}
            className={`size-[34px] rounded-full border border-[#BDBDBD] ${value?.toLowerCase() === hex.toLowerCase() ? 'shadow-[0_0_0_3px_var(--panel),0_0_0_5px_var(--text)]' : ''}`} /></Tip>
        ))}
        <label className="flex items-center gap-1.5 text-help text-muted">{t('ほかの色')} <input type="color" value={value ?? list[0]?.[1] ?? '#FFFFFF'} onChange={e => onPick(e.target.value)} aria-label={t`${title}の色を選ぶ`} /></label>
      </div>
    </div>
  );
}

/** Chirakey との連携 (lib/viewer-handoff): kept in this browser. */
function ViewerHandoff() {
  const [on, setOn] = useState(handoffEnabled);
  return (
    <Card title={t('Chirakey との連携')}>
      <div className="grid grid-cols-[180px_minmax(0,1fr)] items-start gap-x-5 gap-y-4 text-sm max-sm:grid-cols-1">
        <Label info={t('Chirakey（押したキーを表示するアプリ）を使っているとき、キーボードにつなぐ前に Chirakey から接続を譲ってもらい、切断したら Chirakey に戻します。拡張機能はいりません。')}>{t('接続の受け渡し')}</Label>
        <span className="flex flex-col gap-1">
          <label className="flex items-center gap-2 text-[13px]"><Checkbox checked={on} onCheckedChange={v => { setHandoffEnabled(v === true); setOn(v === true); }} />{t('Chirakey と接続を受け渡す')}</label>
          <span className="text-help leading-relaxed text-muted">{t('はじめてつなぐとき、Chrome が「ローカルネットワークへのアクセス」の許可を求めます。許可してください。')}<br />{t('許可しなかったときは、サイトの設定（アドレスバーの左のアイコン）から変えられます。')}</span>
        </span>
      </div>
    </Card>
  );
}

/**
 * 凡例の色: what the keymap marks in colour, each with a sample of its mark, the app's colours (lighter in dark) and
 * a colour of its own. Side touch only for a keyboard that has it.
 */
function LegendCard({look, onLook, outside}: {look: Appearance; onLook: (next: Partial<Appearance>) => void; outside: boolean}) {
  const items: [LegendItem, string, ReactNode][] = [
    ['hold', t('長押しの文字'), <span className="text-[13px] font-semibold" style={{color: 'var(--hold-text)'}}>Shift</span>],
    ['combo', t('コンボ'), <span className="rounded border-2 border-[var(--combo-text)] px-1 text-[11px] font-bold text-[var(--combo-text)]">(</span>],
    ['macro', t('マクロ'), <span className="text-[15px] font-bold" style={{color: 'var(--macro-text)'}}>{KIND_MARK.macro}</span>],
    ['tapdance', t('タップダンス'), <span className="text-[18px] leading-none font-bold" style={{color: 'var(--tapdance-text)'}}>{KIND_MARK.tapdance}</span>],
    ...(outside ? [['outside', t('側面のタッチ'), <span className="inline-block h-[16px] w-[8px] rounded-sm border-2" style={{borderColor: 'var(--outside-text)'}} />] as [LegendItem, string, ReactNode]] : []),
  ];
  const pick = (item: LegendItem, c: string) => onLook({legend: {...look.legend, [item]: c}});
  // A colour of the app as #rrggbb (for the picker's start), in the theme shown now.
  const hexOf = (c: string) => c.startsWith('#') ? c : getComputedStyle(document.documentElement).getPropertyValue(`--legend-${c}`).trim() || '#000000';
  return (
    <Card title={t('凡例の色')} info={t('キーマップの図と、その下の凡例で色を付けているものの色です。暗いテーマでは、用意した色は少し明るくなります。')}>
      <div className="grid grid-cols-[150px_minmax(0,1fr)] items-center gap-x-5 gap-y-4 text-sm max-sm:grid-cols-1 max-sm:gap-y-2">
        {items.map(([item, name, sample]) => { const now = legendOf(look, item); return (
          <div key={item} className="contents">
            <span className="flex items-center gap-2.5"><span className="flex w-9 justify-center">{sample}</span>{name}</span>
            <div className="flex flex-wrap items-center gap-2.5 max-sm:mb-2">
              {legendColors.map(([id, label]) => (
                <Tip key={id} label={label}><button aria-label={t`${name}：${label}`} aria-pressed={now === id} onClick={() => pick(item, id)} style={{background: `var(--legend-${id})`}}
                  className={`size-7 rounded-full ${now === id ? 'shadow-[0_0_0_3px_var(--panel),0_0_0_5px_var(--text)]' : ''}`} /></Tip>
              ))}
              <label className={`flex items-center gap-1.5 rounded-full py-0.5 pr-1 pl-2.5 text-help ${now.startsWith('#') ? 'text-text ring-2 ring-text' : 'text-muted'}`}>{t('ほかの色')}
                <input type="color" value={hexOf(now)} onChange={e => pick(item, e.target.value)} aria-label={t`${name}の色を選ぶ`} className="h-6 w-8 cursor-pointer bg-transparent" /></label>
            </div>
          </div>
        ); })}
      </div>
      <button className="self-start rounded-md border border-line px-3 py-1.5 text-xs hover:border-text" onClick={() => onLook({legend: undefined, hold: undefined})}>{t('元に戻す')}</button>
    </Card>
  );
}
