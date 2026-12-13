import {useState, type ReactNode} from 'react';
import type {Snapshot} from '@4mplelab/keebline';
import {defaultColors, holdColors, type Appearance, type KeyboardColors} from '../lib/appearance';
import type {Notation} from '../lib/roles';
import {KeymapView, type Tile} from './KeymapView';
import {Card, Choice, Page} from './SettingsPages';
import type {Dock} from './KeyEditor';
import {lang, setLang, t} from '../lib/i18n';
import {Checkbox} from './ui/checkbox';
import {Tip} from './ui/tooltip';
import {Label} from './ui/info';
import {handoffEnabled, setHandoffEnabled} from '../lib/viewer-handoff';
import {PrivacyLink} from './PrivacyPage';
import {SocialLinks} from './SocialLinks';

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
        {/* The label above a key's letter when holding it does something else (&lt's layer, &mt's modifier). */}
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Label info={t('長押ししたときの動作（レイヤーや修飾キー）を、キーの上に表示する文字の色です。')}>{t('長押しの文字')}</Label>
          <Choice label={t('長押しの文字')} value={p.look.hold ?? 'blue'} options={holdColors} onPick={hold => p.onLook({hold})} />
        </div>
        <span className="text-help text-muted">{t('ショップの色名から選べます。「元に戻す」で、アプリの色に合わせた表示に戻ります。')}</span>
        <button className="self-start rounded-md border border-line px-3 py-1.5 text-xs hover:border-text" onClick={() => p.onColors({case: undefined, caps: undefined})}>{t('元に戻す')}</button>
      </Card>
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
      {/* The third-party software in this site (made at build time, keebline/scripts/license-notices.mjs). Kept quiet, at the very end. */}
      <a href={`${import.meta.env.BASE_URL}licenses.txt`} target="_blank" rel="noreferrer" className="self-start text-help text-muted hover:text-text hover:underline">Open source licenses</a>
      <PrivacyLink className="self-start text-help text-muted" />
      {/* The source on GitHub and X, as on the start screen's footer. */}
      <SocialLinks className="-ml-2 self-start" />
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
