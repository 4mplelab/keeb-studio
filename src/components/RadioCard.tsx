import {useEffect, useState, type ReactNode} from 'react';
import {t} from '../lib/i18n';
import {useAsk} from './Dialog';
import {Btn, Card, Muted, Seg} from './SettingsPages';
import type {Runtime} from '../lib/use-runtime';
import {SOURCE_OTHER, SOURCE_THIS, valueIn, type CustomItem, type CustomStore} from '../lib/custom-store';
import {NAME_MAX_BYTES, TX_LEVELS, nameBytes, strength, strengthLabel, type Link} from '../lib/ble-radio';

/** zmk-feature-ble-radio, read through the app's connection (or the demo's). */
export interface Radio {store: CustomStore; links: () => Promise<Link[]>}

/**
 * 電波 on the 接続 page: how strong the links are (a picture, read every second while shown), the transmit power of
 * both halves, and the keyboard's BLE name. The power and the name wait for 「キーボードに保存」.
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
  const rename = async () => {
    const n = await ask.prompt({title: t('キーボードの名前'), body: <>{t('PC やスマホの Bluetooth の一覧に出る名前です。')}<br />{t`英数字で ${NAME_MAX_BYTES} 文字まで（日本語は 5 文字まで）。`}</>, value: name ?? '', maxLength: NAME_MAX_BYTES, ok: t('名前を変える')});
    if (n === null) return;
    const v = n.trim();
    if (nameBytes(v) > NAME_MAX_BYTES) { setError(t`名前が長すぎます（英数字で ${NAME_MAX_BYTES} 文字、日本語で 5 文字まで）。`); return; }
    setError('');
    runtime.stage('device', 'radio:name', nameRead, v, () => radio.store.write('name', SOURCE_THIS, v));
  };
  const host = links?.find(l => l.kind === 'host'), half = links?.find(l => l.kind === 'half');
  const hostName = host ? (host.profile !== undefined ? profiles.find(p => p.index === host.profile)?.name || t`相手 ${host.profile + 1}` : t('つないでいる相手')) : t('つないでいる相手');
  return (
    <Card title={t('電波')} info={<div className="flex flex-col gap-2">
      <p>{t('届き具合は、親機が受けている電波の強さです（dBm。0 に近いほど強い）。1 秒ごとに読みます。')}</p>
      <p>{t('送信出力を下げると、電池が少し長持ちします。途切れるときは上げます。')}</p>
    </div>}>
      {error && <p className="text-sm text-accent-text">{error}</p>}
      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
        <Node>{hostName}</Node>
        <Wire link={host} />
        <Node strong>{halves.central}</Node>
        {(half || hasOther) && <><Wire link={half} /><Node>{halves.peripheral}</Node></>}
      </div>
      {!items ? <Muted>{t('読み込んでいます…')}</Muted> : <>
        {tx !== undefined && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className="w-28">{t('送信出力')}</span>
            <Seg value={tx} options={TX_LEVELS.map(v => [v, `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)} dBm`] as [number, string])} onPick={setTx} />
            <span className="text-help text-muted">{hasOther ? t('左右とも同じにします') : ''}</span>
          </div>
        )}
        {name !== undefined && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className="w-28">{t('キーボードの名前')}</span>
            <span className="font-medium">{name || defaultName}</span>
            <Btn onClick={() => void rename()}>{t('名前を変える')}</Btn>
            {name && <Btn onClick={() => runtime.stage('device', 'radio:name', nameRead, '', () => radio.store.write('name', SOURCE_THIS, ''))}>{t`「${defaultName}」に戻す`}</Btn>}
          </div>
        )}
        <Muted>{t('名前を変えても、前に登録した PC やスマホには前の名前のまま出ることがあります。そのときは、相手側でキーボードを削除して登録し直します。')}<br />{t('変更は「キーボードに保存」で保存します。')}</Muted>
      </>}
    </Card>
  );
}

function Node({strong, children}: {strong?: boolean; children: ReactNode}) {
  return <span className={`flex-none self-center rounded-md border px-3 py-1.5 text-[13px] ${strong ? 'border-text font-medium' : 'border-line'}`}>{children}</span>;
}

/** A link between two boxes: its bars, how strong in words, and the dBm. */
function Wire({link}: {link?: Link}) {
  const level = strength(link?.rssi), weak = level <= 1;
  return (
    <span className="flex min-w-0 flex-1 flex-col items-center gap-1 py-1">
      <span className="flex items-end gap-[3px]" aria-hidden="true">
        {[0, 1, 2, 3, 4].map(i => (
          <span key={i} style={{height: 8 + i * 5}} className={`w-[7px] rounded-sm ${link?.rssi === undefined ? 'bg-line' : i <= level ? (weak ? 'bg-[#C9A227]' : 'bg-text') : 'bg-line'}`} />
        ))}
      </span>
      <span className="h-px w-full bg-line max-sm:hidden" />
      <span className={`text-help ${weak && link?.rssi !== undefined ? 'text-[#9A7A10]' : 'text-muted'}`}>
        {link?.rssi === undefined ? t('つながっていません') : `${strengthLabel(level)} ・ ${link.rssi} dBm`}
      </span>
    </span>
  );
}
