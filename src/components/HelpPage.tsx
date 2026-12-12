import {useEffect, type ReactNode} from 'react';
import {t} from '../lib/i18n';
import {useDark} from '../lib/use-dark';
import {applyTheme, type Appearance} from '../lib/appearance';
import {ExternalIcon} from './ExternalIcon';
import {app} from '../lib/app-config';

/** Opens this app's help in a new tab (the ? in the headers): the page being worked on stays as it is. */
export const openHelp = () => window.open(`${import.meta.env.BASE_URL}help`, '_blank', 'noopener');
/** Whether this page load is the help page (main.tsx shows HelpPage instead of the app). */
export const isHelpPath = () => location.pathname.replace(import.meta.env.BASE_URL, '').replace(/\/$/, '') === 'help';

/** The ? icon of the headers. */
export function HelpButton({className = ''}: {className?: string}) {
  return (
    <button onClick={openHelp} aria-label={t('Keeb Studio の使い方（別のタブで開く）')} title={t('Keeb Studio の使い方（別のタブで開く）')}
      className={`flex h-8 w-[34px] items-center justify-center rounded-md text-muted hover:bg-ground hover:text-text ${className}`}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" /><path d="M9.6 9.3a2.5 2.5 0 014.9.7c0 1.7-2.5 2.3-2.5 3.8" /><path d="M12 17.2h.01" />
      </svg>
    </button>
  );
}

/**
 * How to use this app, as a page of its own (BASE/help, opened in a new tab): a list of sections on the left,
 * each section a few short paragraphs with a screenshot from the demo (public/help, in light and dark). The
 * keyboards' own guides (building and using the hardware) stay links of their own.
 */
export function HelpPage() {
  // The app's theme, as chosen on its other pages (kept in this browser).
  useEffect(() => {
    try { applyTheme((JSON.parse(localStorage.getItem('appearance') || '{}') as Partial<Appearance>).theme ?? 'os'); } catch { applyTheme('os'); }
    document.title = `${t('使い方')} · ${app.name}`;
  }, []);
  const list = sections(), guide = app.links.find(l => /4mplelab\.github\.io/.test(l.url));
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-panel/85 px-5 backdrop-blur-md sm:px-8">
        <a href={import.meta.env.BASE_URL} className="flex items-center gap-3">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={28} height={28} className="size-7" />
          <span className="text-[17px] font-bold">{app.name}</span>
        </a>
        <span className="border-l border-line pl-3 text-[15px] font-bold">{t('使い方')}</span>
        {guide && <a href={guide.url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-[13px]">{t(guide.label)}<ExternalIcon /></a>}
      </header>
      <div className="mx-auto flex w-full max-w-[1120px] flex-1 gap-10 px-5 sm:px-8">
        <nav aria-label={t('目次')} className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-[200px] flex-none flex-col gap-0.5 overflow-y-auto py-8 md:flex">
          {list.map(s => <a key={s.id} href={`#${s.id}`} className="rounded-md px-3 py-2 text-[13px] text-muted hover:bg-ground hover:text-text">{s.title}</a>)}
        </nav>
        <main className="flex min-w-0 max-w-[720px] flex-1 flex-col gap-12 py-10">
          <div className="flex flex-col gap-2">
            <h1 className="text-[24px] leading-tight font-bold tracking-[-0.01em]">{t('Keeb Studio の使い方')}</h1>
            <p className="text-help leading-relaxed text-muted">{t('画面ごとの使い方です。アプリの画面はそのまま、このタブで読めます。')}</p>
          </div>
          {list.map(s => (
            <section key={s.id} id={s.id} className="flex scroll-mt-20 flex-col gap-3 text-[13px] leading-[1.8]">
              <h2 className="text-[17px] font-bold">{s.title}</h2>
              {s.body}
            </section>
          ))}
        </main>
      </div>
    </div>
  );
}

/** A screenshot from the demo, in the app's theme. */
function Shot({name, alt}: {name: string; alt: string}) {
  const dark = useDark();
  return <img src={`${import.meta.env.BASE_URL}help/${dark ? 'dark' : 'light'}/${name}.jpg`} alt={alt} loading="lazy" className="mt-1 w-full rounded-lg border border-line" />;
}
const Points = ({items}: {items: ReactNode[]}) => <ul className="flex list-disc flex-col gap-1.5 pl-5">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;
const Note = ({children}: {children: ReactNode}) => <p className="text-help leading-relaxed text-muted">{children}</p>;

function sections(): {id: string; title: string; body: ReactNode}[] {
  return [
    {id: 'about', title: t('はじめに'), body: <>
      <p>{t('Keeb Studio は、4mple Lab のキーボード（LisM など）の設定を、ブラウザから変えるアプリです。')}<br />{t('キーマップ・コンボ・判定時間・LED などを、FW を書き換えずに変えられます。')}</p>
      <Note>{t('Chrome か Edge で使えます（キーボードとは Web Serial・Web Bluetooth でつなぎます）。')}</Note>
      <Shot name="start" alt={t('はじめの画面')} />
    </>},
    {id: 'connect', title: t('つなぐ'), body: <>
      <Points items={[
        <><b>{t('USB でつなぐ')}</b>：{t('ケーブルでつないで押します。読み込みが速く、ロックを解除しなくてもつながります。')}</>,
        <><b>{t('BLE でつなぐ')}</b>：{t('先にキーボードでロックを解除します（はじめの画面の図のキーを押す）。解除しないと、接続の一覧にキーボードが出ません。')}</>,
        <><b>{t('キーボードなしで試す')}</b>：{t('見本のキーボード（デモ）で、すべての画面を試せます。保存しても何も書き込みません。')}</>,
      ]} />
      <p>{t('つないだときは「ロック中」で、見ることはできますが変えられません。')}<br />{t('キーボードの「Studio 解除」のキーを押すと変えられるようになります。押し方は、ヘッダーの「ロック中」の i で見られます。')}</p>
    </>},
    {id: 'screen', title: t('画面の見かた'), body: <>
      <Shot name="keymap" alt={t('キーマップの画面')} />
      <Points items={[
        <><b>{t('ヘッダーの左')}</b>：{t('キーボードの名前、接続のアイコン（押すと、つなぎ直す・切断）、左右の電池残量。')}</>,
        <><b>{t('ヘッダーの右')}</b>：{t('元に戻す・やり直す、「表示」（キーの書き方と OS）、「キーボードに保存」、? （この使い方）、お知らせ。')}</>,
        <><b>{t('左のメニュー')}</b>：{t('設定する画面を選びます。狭い画面では、左上の ≡ から開きます。')}</>,
      ]} />
    </>},
    {id: 'save', title: t('保存のしくみ'), body: <>
      <p>{t('変更すると、ヘッダーの「キーボードに保存」に変更の数が出ます。')}<br />{t('押すと確定し、キーボードの電源を切っても残るようになります。')}</p>
      <Shot name="save" alt={t('ヘッダーの保存ボタン')} />
      <Points items={[
        t('キーマップ・判定時間などは、変えるとすぐキーボードに送られます。保存する前に、実際に打って試せます。'),
        t('LED は、保存するまで画面の中だけで変わります。「LED で確かめる」で、保存する前に試せます。'),
        t('「取り消し」で、保存してある状態に戻ります。保存しないまま電源を切っても、元に戻ります。'),
      ]} />
    </>},
    {id: 'keymap', title: t('キーマップ'), body: <>
      <p>{t('上のレイヤーを選び、図のキーを押すと、下でそのキーの役割を選べます。')}<br />{t('PC のキーボードで打っても割り当てられます。Esc で選択を外します。')}</p>
      <Shot name="keymap-edit" alt={t('キーの役割を選ぶ')} />
      <Points items={[
        t('役割は「文字・記号を入力」「長押しで別のキー」「レイヤーを切り替え」などから選びます。BLE の接続先や LED などは「そのほかの動作」にあります。'),
        t('レイヤーの名前を押すと、名前の変更・並べ替え・削除ができます。＋ で追加します。'),
        t('「試し打ち」の欄に打つと、いまの割り当てを確かめられます。'),
        t('「プリセット」で、いまの設定に名前を付けてこのブラウザに残し、あとで戻せます。'),
      ]} />
    </>},
    {id: 'combo', title: t('コンボ・マクロ'), body: <>
      <Points items={[
        <><b>{t('コンボ')}</b>：{t('決まったキーを同時に押すと、別のキーになります。')}</>,
        <><b>{t('マクロ')}</b>：{t('1 つのキーで、決まった順番にキーを押します。')}</>,
        <><b>{t('タップダンス')}</b>：{t('同じキーを続けて押した回数で、動作を変えます。')}</>,
      ]} />
      <Note>{t('マクロとタップダンスは、作ったあとで図のキーに割り当てます。')}</Note>
      <Shot name="combo" alt={t('コンボの画面')} />
    </>},
    {id: 'timing', title: t('判定時間'), body: <>
      <p>{t('長押しや同時押しと判断するまでの時間です。')}<br />{t('「文字のつもりが修飾キーになる」などの誤判定が多いときに調整します。変えるとすぐ反映されるので、下の欄で打って試しながら決められます。')}</p>
      <Shot name="timing" alt={t('判定時間の画面')} />
    </>},
    {id: 'module', title: t('モジュール・トラックパッド'), body: <>
      <p>{t('モジュール（トラックボール・エンコーダーなど）を付け替えたら、「モジュール」で付けたものを選んで保存し、その側を再起動します。')}<br />{t('トラックパッドのある機種は、「トラックパッド」でジェスチャーや速さを変えられます。')}</p>
    </>},
    {id: 'connection', title: t('接続'), body: <>
      <p>{t('BLE の接続先ごとに、名前・最初のレイヤー・OS を決められます。左右のつながりも確かめられます。')}<br />{t('ここでの操作は、すぐキーボードに反映されます。')}</p>
      <Points items={[
        <><b>{t('配列')}</b>：{t('JIS 設定の PC につなぐ接続先は「JIS」にします。キーマップは US のままで、記号がずれずに入力できます（対応した FW のとき）。')}</>,
        <><b>{t('Ctrl の入れ替え')}</b>：{t('Ctrl と Cmd（Windows では Win）を入れ替えます。入れ替わるキーは (i) で確かめられます。')}</>,
        <><b>{t('ヘッダーの JIS / US')}</b>：{t('いまの配列です。押すと一時的に切り替えられます。接続先を切り替えると元に戻ります。')}</>,
      ]} />
      <Shot name="connection" alt={t('接続の画面（配列と Ctrl の入れ替え）')} />
      <Shot name="layout-status" alt={t('ヘッダーの JIS / US を押したところ')} />
      <p>{t('キーでも切り替えられます。キーマップでキーを選び、役割の「配列・OS」から選びます。キーでの切り替えも一時的です。')}</p>
      <Shot name="keymap-layout" alt={t('キーの役割「配列・OS」')} />
    </>},
    {id: 'device', title: t('本体'), body: <>
      <Points items={[
        <><b>FW</b>：{t('いまの版と最新の版を比べ、新しい版があれば知らせます。「更新のしかた」に書き込みの手順があります。')}</>,
        <><b>{t('省電力')}</b>：{t('操作しないときに省電力にする・眠るまでの時間です。')}</>,
        <><b>{t('不具合の記録')}</b>：{t('キーボードが固まったり、エラーで止まったりして再起動したときの記録です（左右それぞれ）。')}</>,
      ]} />
      <Shot name="device" alt={t('本体の画面')} />
    </>},
    {id: 'led', title: 'LED', body: <>
      <p>{t('LED で知らせること（電池残量・接続・充電中・レイヤー・Caps Lock など）と、その色・明るさ・時間を決めます。')}<br />{t('変更は「保存」でキーボードに送ります。各カードの「LED で確かめる」で、保存する前に左右の LED で試せます。')}</p>
      <Shot name="led" alt={t('LED の画面')} />
      <Points items={[
        t('電池残量は、バーの区間か下の凡例を押すと、色と区切りの % を変えられます。バーのつまみを動かしても区切りを変えられます。'),
        t('キーの割り当てで「そのほかの動作」→「LED」を選ぶと、押したときに電池残量や接続状態を出すキーを作れます。'),
      ]} />
    </>},
    {id: 'backup', title: t('バックアップ'), body: <>
      <p>{t('いまの設定（キーマップ・コンボ・判定時間・モジュールなど）をファイルに保存し、あとで読み込んで戻せます。')}<br />{t('設定が消える FW に更新するときは、ここの手順で引き継ぎます。')}</p>
    </>},
    {id: 'settings', title: t('設定'), body: <>
      <p>{t('このアプリの言語・明るさ（テーマ）・キーボードの図の大きさや配列（US・JIS）などです。')}<br />{t('このブラウザに保存され、キーボードの設定は変わりません。')}</p>
    </>},
    {id: 'trouble', title: t('うまくいかないとき'), body: <>
      <Points items={[
        <><b>{t('BLE の一覧にキーボードが出ない')}</b>：{t('キーボードでロックを解除してから、もう一度「BLE でつなぐ」を押してください。ほかのアプリ（ZMK Studio など）とつながっていると出ないことがあります。')}</>,
        <><b>{t('設定を変えられない')}</b>：{t('「ロック中」です。キーボードの「Studio 解除」のキーを押してください。')}</>,
        <><b>{t('Chirakey と一緒に使う')}</b>：{t('「設定」の「Chirakey との連携」をオンにすると、つなぐときに Chirakey から接続を譲ってもらい、切断したら Chirakey に戻します。はじめてのとき、Chrome が「ローカルネットワークへのアクセス」の許可を求めます。')}</>,
        <><b>{t('途中で切れて、はじめの画面に戻る')}</b>：{t('もう一度つないでください。何度も起きるときは、「本体」の「不具合の記録」に記録が残っていないか確かめてください。')}</>,
        <><b>{t('「この FW では変えられません」と出る')}</b>：{t('その機能のない古い FW です。「本体」の「更新のしかた」で FW を更新してください。')}</>,
      ]} />
    </>},
  ];
}
