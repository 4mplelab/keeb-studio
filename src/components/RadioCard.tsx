import {useEffect, useState, type ReactNode} from 'react';
import {Loading} from './ui/loading';
import {t} from '../lib/i18n';
import {useAsk} from './Dialog';
import {Card, Muted} from './SettingsPages';
import {Tip} from './ui/tooltip';
import type {Runtime} from '../lib/use-runtime';
import {SOURCE_OTHER, SOURCE_THIS, valueIn, type CustomItem, type CustomStore} from '../lib/custom-store';
import {NAME_MAX_BYTES, TX_LEVELS, nameBytes, strength, strengthLabel, type Link} from '../lib/ble-radio';

/** zmk-feature-ble-radio, read through the app's connection (or the demo's). */
export interface Radio {store: CustomStore; links: () => Promise<Link[]>}

/** The levels from low (the battery lasts) to high (reaches far), as the slider shows them. */
const LOW_TO_HIGH = [...TX_LEVELS].sort((a, b) => a - b);
const dbm = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)} dBm`;
const WEAK = '#C9A227', WEAK_TEXT = '#9A7A10';

/**
 * 電波 on the 接続 page (screen design, 案 A): the halves and the host in a row (the other half, the half the app is
 * connected to, the host), how strong each link is over its line (read every second while shown); the transmit power of
 * both halves as waves and a slider, with advice from the links; and the keyboard's Bluetooth name. The power and the
 * name wait for 「キーボードに保存」.
 */
export function RadioCard({radio, runtime, locked, profiles, halves, defaultName}: {
  radio: Radio; runtime: Runtime; locked: boolean;
  /** The BLE connections' names, by profile index (a host link shows its name). */
  profiles: {index: number; name: string}[];
  /** What the halves are called: the one the app is connected to, and the other one. */
  halves: {central: string; peripheral: string};
  /** The name the firmware was built with (the name setting empty). */
  defaultName: string;
}) {
  const ask = useAsk();
  const [items, setItems] = useState<CustomItem[] | null>(null);
  const [links, setLinks] = useState<Link[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (locked) return;
    radio.store.list().then(setItems, e => setError((e as Error).message));
  }, [radio, locked, runtime.version]);
  // The links, every second while the page is shown.
  useEffect(() => {
    if (locked) return;
    let live = true, timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => radio.links().then(l => { if (live) setLinks(l); }, () => {}).finally(() => { if (live) timer = setTimeout(read, 1000); });
    void read();
    return () => { live = false; clearTimeout(timer); };
  }, [radio, locked]);
  if (locked) return null;

  const pending = (key: string) => runtime.pending('device', `radio:${key}`);
  const txRead = valueIn<number>(items, 'tx_power_dbm');
  const tx = (pending('tx_power_dbm') as number | undefined) ?? txRead;
  const nameRead = valueIn<string>(items, 'name');
  const name = (pending('name') as string | undefined) ?? nameRead;
  const hasOther = !!items?.some(i => i.key === 'tx_power_dbm' && i.source === SOURCE_OTHER);
  const setTx = (v: number) => runtime.stage('device', 'radio:tx_power_dbm', txRead, v, async () => {
    await radio.store.write('tx_power_dbm', SOURCE_THIS, v);
    if (hasOther) await radio.store.write('tx_power_dbm', SOURCE_OTHER, v);
  });
  const setName = (v: string) => runtime.stage('device', 'radio:name', nameRead, v, () => radio.store.write('name', SOURCE_THIS, v));
  const rename = async () => {
    const n = await ask.prompt({title: t('Bluetooth の名前'), body: <>{t('PC やスマホの Bluetooth の一覧に出る名前です。')}<br />{t`英数字で ${NAME_MAX_BYTES} 文字まで（日本語は 5 文字まで）。`}</>, value: name || defaultName, maxLength: NAME_MAX_BYTES, ok: t('名前を変える')});
    if (n === null) return;
    const v = n.trim();
    if (nameBytes(v) > NAME_MAX_BYTES) { setError(t`名前が長すぎます（英数字で ${NAME_MAX_BYTES} 文字、日本語で 5 文字まで）。`); return; }
    setError('');
    setName(v === defaultName ? '' : v);
  };
  const host = links?.find(l => l.kind === 'host'), half = links?.find(l => l.kind === 'half');
  const hostName = host?.profile !== undefined ? profiles.find(p => p.index === host.profile)?.name || t`相手 ${host.profile + 1}` : t('つないでいる相手');
  const showHalf = !!half || hasOther;
  return (
    <Card title={t('電波')} aside={t('Bluetooth のつながり')} info={<div className="flex flex-col gap-2">
      <p>{t('届き具合は、親機が受けている電波の強さです。1 秒ごとに読みます。')}</p>
      <p>{t('送信出力を下げると、電池が少し長持ちします。途切れるときは上げます。')}</p>
    </div>}>
      {error && <p className="text-sm text-accent-text">{error}</p>}
      {/* The links: left half, right half, the host. */}
      <div className="mx-auto flex w-full max-w-[520px] items-center py-3">
        {showHalf && <><Device kind="half" name={halves.peripheral} /><Wire link={half} /></>}
        <Device kind="half" name={halves.central} sub={showHalf ? t('親機') : undefined} />
        <Wire link={host} />
        <Device kind="host" name={host ? hostName : t('つないでいる相手')} />
      </div>
      {!items ? !error && <Loading>{t('読み込んでいます…')}</Loading> : <>
        {tx !== undefined && (
          <Section title={t('送信出力')} aside={hasOther ? t('左右とも同じ') : undefined}>
            <div className="mx-auto flex w-full max-w-[520px] items-center gap-5 py-3">
              <Waves level={LOW_TO_HIGH.indexOf(tx)} />
              <Power value={tx} onPick={setTx} />
            </div>
            <Advice links={[host, half].filter((l): l is Link => !!l && l.rssi !== undefined)} tx={tx} />
          </Section>
        )}
        {name !== undefined && (
          <Section title={t('Bluetooth の名前')}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-medium">{name || defaultName}</span>
              <Tip label={t('名前を変える')}>
                <button aria-label={t('名前を変える')} onClick={() => void rename()}
                  className="flex size-7 items-center justify-center rounded-md border border-line text-muted hover:border-text hover:text-text">
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M11 2.5l2.5 2.5L5 13.5H2.5V11z" /></svg>
                </button>
              </Tip>
              {name && <button className="link text-xs text-muted" onClick={() => setName('')}>{t`「${defaultName}」に戻す`}</button>}
            </div>
            <Muted>{t('PC やスマホの Bluetooth の一覧に出る名前です。USB でつないだときの名前は変わりません。')}<br />
              {t('前に登録した PC やスマホには、前の名前のまま出ることがあります。そのときは、相手側でキーボードを削除して登録し直します。')}</Muted>
          </Section>
        )}
        <Muted>{t('変更は「キーボードに保存」で保存します。')}</Muted>
      </>}
    </Card>
  );
}

function Section({title, aside, children}: {title: string; aside?: string; children: ReactNode}) {
  return (
    <div className="flex flex-col gap-2.5 border-t border-line pt-3.5">
      <div className="flex items-baseline gap-2"><span className="text-[13px] font-bold">{title}</span>{aside && <span className="text-help text-muted">{aside}</span>}</div>
      {children}
    </div>
  );
}

/** A half (a keyboard) or the host (a computer), drawn so they are told apart. */
function Device({kind, name, sub}: {kind: 'half' | 'host'; name: string; sub?: string}) {
  return (
    <span className={`flex w-[88px] flex-none flex-col items-center gap-1 text-center ${kind === 'host' ? 'text-muted' : ''}`}>
      {kind === 'half'
        ? <svg width="50" height="30" viewBox="0 0 54 34" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="2" y="4" width="50" height="26" rx="4" /><path d="M9 12h6M19 12h6M29 12h6M39 12h6M9 20h6M19 20h6M29 20h6M39 20h6" /></svg>
        : <svg width="42" height="30" viewBox="0 0 44 34" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="3" width="38" height="22" rx="2.5" /><path d="M16 31h12M22 25v6" /></svg>}
      <span className={`max-w-full truncate text-[12.5px] ${kind === 'half' ? 'font-bold text-text' : 'text-text'}`}>{name}</span>
      {sub && <span className="-mt-1 text-[10.5px] text-muted">{sub}</span>}
    </span>
  );
}

/** A link between two devices: small bars over the line, how strong in words under it (the dBm at once on hover). */
function Wire({link}: {link?: Link}) {
  const known = link?.rssi !== undefined, level = strength(link?.rssi), weak = known && level <= 1;
  return (
    <Tip label={known ? `${link!.rssi} dBm` : undefined} delay={0}>
      <span className="mb-5 flex min-w-[48px] flex-1 flex-col items-center gap-1">
        <span className="flex h-3.5 items-end gap-[2px]" aria-hidden="true">
          {[1, 2, 3, 4].map(i => (
            <span key={i} style={{height: 2 + i * 3, ...(known && i <= Math.max(level, 1) && weak ? {background: WEAK} : {})}}
              className={`w-1 rounded-[1px] ${known && i <= Math.max(level, 1) ? (weak ? '' : 'bg-text') : 'bg-line'}`} />
          ))}
        </span>
        <span className={`w-full border-t-2 ${known ? (weak ? '' : 'border-text') : 'border-dashed border-line'}`} style={weak ? {borderColor: WEAK} : undefined} />
        <span className="text-[10.5px] whitespace-nowrap" style={{color: weak ? WEAK_TEXT : 'var(--muted)'}}>{known ? strengthLabel(level) : t('つながっていません')}</span>
      </span>
    </Tip>
  );
}

/** The power as waves from a dot (blue, fainter outwards): more rings the higher it is. */
function Waves({level}: {level: number}) {
  return (
    <svg width="64" height="64" viewBox="0 0 74 74" fill="none" className="flex-none" aria-hidden="true">
      {[10, 18, 26, 34].map((r, i) => (
        <circle key={r} cx="37" cy="37" r={r} strokeWidth="1.6"
          style={i < level ? {stroke: 'var(--state-on)', opacity: 1 - i * 0.2} : {stroke: 'var(--line)'}} />
      ))}
      <circle cx="37" cy="37" r="3.5" style={{fill: 'var(--state-on)'}} />
    </svg>
  );
}

/**
 * The power as the app's other sliders (a native range, five steps), over a wedge that grows from faint on the left
 * (the battery lasts) to blue on the right (reaches far); the part above the current level is drawn faint.
 */
function Power({value, onPick}: {value: number; onPick: (v: number) => void}) {
  const at = Math.max(0, LOW_TO_HIGH.indexOf(value)), last = LOW_TO_HIGH.length - 1;
  const [v, setV] = useState(at);
  useEffect(() => setV(at), [at]);
  const commit = (i: number) => { if (LOW_TO_HIGH[i] !== value) onPick(LOW_TO_HIGH[i]); };
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex justify-between text-xs"><span>{t('電池が長持ち')}</span><span>{t('遠くまで届く')}</span></div>
      <svg viewBox="0 0 100 12" preserveAspectRatio="none" className="h-3 w-full" aria-hidden="true">
        <defs>
          <linearGradient id="tx-wedge" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" style={{stopColor: 'var(--state-on)', stopOpacity: 0.15}} />
            <stop offset="1" style={{stopColor: 'var(--state-on)', stopOpacity: 1}} />
          </linearGradient>
          <clipPath id="tx-upto"><rect x="0" y="0" width={v / last * 100} height="12" /></clipPath>
        </defs>
        <polygon points="0,12 100,0 100,12" style={{fill: 'var(--line)'}} />
        <polygon points="0,12 100,0 100,12" fill="url(#tx-wedge)" clipPath="url(#tx-upto)" />
      </svg>
      <input type="range" min={0} max={last} step={1} value={v} aria-label={t('送信出力')} aria-valuetext={dbm(LOW_TO_HIGH[v])}
        className="w-full accent-[var(--state-on)]"
        onChange={e => setV(Number(e.target.value))} onPointerUp={() => commit(v)} onKeyUp={() => commit(v)} />
      <span className="text-help text-muted">{dbm(LOW_TO_HIGH[v])}</span>
    </div>
  );
}

/** What to do with the power, from the weakest link now. */
function Advice({links, tx}: {links: Link[]; tx: number}) {
  if (!links.length) return null;
  const level = Math.min(...links.map(l => strength(l.rssi))), max = Math.max(...TX_LEVELS);
  const [text, weak] = level <= 1
    ? [tx < max ? t('つながりが弱めです。右に上げると途切れにくくなります。') : t('つながりが弱めです。このまま（いちばん右）にしておきます。'), true]
    : level === 2 ? [t('つながりはふつうです。途切れるようなら右に上げます。'), false]
      : [t('つながりは十分です。電池を長持ちさせたいときは、1 つずつ左に下げて、途切れないか確かめます。'), false];
  return <p className={`mx-auto w-full max-w-[520px] rounded-md px-3 py-2 text-xs leading-relaxed ${weak ? '' : 'bg-ground'}`} style={weak ? {background: '#FBF3D6', color: '#6B5200'} : undefined}>{text}</p>;
}
