import {Fragment, useEffect, useState, type ReactNode} from 'react';
import {Loading} from './ui/loading';
import {t} from '../lib/i18n';
import {useAsk} from './Dialog';
import {Btn, Card, Muted, Seg} from './SettingsPages';
import {Pick} from './ui/select';
import {Switch} from './ui/switch';
import {Swatch} from './LedPage';
import type {Runtime} from '../lib/use-runtime';
import {SOURCE_OTHER, SOURCE_THIS, valueIn, type CustomItem, type CustomStore, type CustomValue} from '../lib/custom-store';
import {ALKALINE, FADES_MS, FULL_FORGET, FULL_NOW, HALL_DELAYS_MS, NIMH, fullKey} from '../lib/lism-pro';

/**
 * LisM Pro's own settings on the 本体 page (zmk-config-LisMPro, "simplelab__lism_pro"): the case magnet (背面を合わせて切る), the side
 * touch keys and the AAAA (単 6) battery. Settings both halves share are written to both; they wait for 「キーボードに保存」. Taking
 * the battery's 100 % is done at once (the firmware reads the voltage then).
 */
export function ProSettings({store, runtime, locked, halves}: {
  store: CustomStore; runtime: Runtime; locked: boolean;
  /** What the halves are called: the one the app is connected to, and the other one. */
  halves: {central: string; peripheral: string};
}) {
  const ask = useAsk();
  const [items, setItems] = useState<CustomItem[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => store.list().then(i => { setItems(i); setError(''); }, e => setError((e as Error).message));
  useEffect(() => { if (!locked) void load(); }, [store, locked, runtime.version]); // eslint-disable-line react-hooks/exhaustive-deps
  if (locked) return <Card title={t('LisM Pro の設定')}><Muted>{t('変えるには、キーボード側で Studio のロックを解除してください。')}</Muted></Card>;
  if (!items) return <Card title={t('LisM Pro の設定')}>{error ? <Muted>{error}</Muted> : <Loading>{t('読み込んでいます…')}</Loading>}</Card>;

  const sources = [SOURCE_THIS, ...(items.some(i => i.source === SOURCE_OTHER) ? [SOURCE_OTHER] : [])];
  const nameOf = (source: number) => (source === SOURCE_THIS ? halves.central : halves.peripheral);
  const read = <T extends CustomValue>(key: string, source = SOURCE_THIS) => valueIn<T>(items, key, source);
  const value = <T extends CustomValue>(key: string, source = SOURCE_THIS) =>
    (runtime.pending('device', `pro:${key}:${source}`) as T | undefined) ?? read<T>(key, source);
  const set = (key: string, source: number, v: CustomValue) =>
    runtime.stage('device', `pro:${key}:${source}`, read(key, source), v, () => store.write(key, source, v));
  /** A setting both halves share: written to each half that has it. */
  const setBoth = (key: string, v: CustomValue) => { for (const s of sources) if (read(key, s) !== undefined) set(key, s, v); };

  const hall = value<boolean>('hall_sleep'), delay = value<number>('hall_delay_ms'), fade = value<number>('hall_fade_ms'), color = value<number>('hall_color');
  const touchOn = value<boolean>('touch_enabled'), touchWake = value<boolean>('touch_wake');
  const full = async (source: number, request: number) => {
    if (request === FULL_NOW && !(await ask.confirm({title: t`${nameOf(source)}の電池を 100% にしますか？`,
      body: <>{t('いま入っている電池の電圧を、満タン（100%）として覚えます。')}<br />{t('満タンの電池を入れて、少し使ってから押してください（電圧が落ち着くため）。')}</>, ok: t('100% にする')}))) return;
    setBusy(true);
    try {
      // In memory: the firmware acts on it and clears it; the 100 % it takes is saved by the firmware itself.
      await store.write('full_request', source, request, false);
      await new Promise(r => setTimeout(r, 800));
      await load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return <>
    {error && <p className="text-sm text-accent-text">{error}</p>}
    {hall !== undefined && (
      <Card title={t('背面を合わせて切る')} info={<p>{t('左右の背面を合わせると、電源を切ります。離すと起動します。')}<br />{t('USB につないでいる間は切りません。')}</p>}>
        <Rows>
          <Row title={t('使う')}><Switch checked={hall} onCheckedChange={on => setBoth('hall_sleep', on)} /></Row>
          {hall && <>
            {delay !== undefined && <Row title={t('切るまでの時間')} sub={t('背面を合わせてから')}>
              <Pick label={t('切るまでの時間')} value={delay} onPick={v => setBoth('hall_delay_ms', v)}
                options={(HALL_DELAYS_MS.includes(delay) ? HALL_DELAYS_MS : [...HALL_DELAYS_MS, delay].sort((a, b) => a - b)).map(ms => [ms, t`${ms / 1000} 秒`] as const)} />
            </Row>}
            {fade !== undefined && <Row title={t('切るときに LED で知らせる')} sub={t('LED を光らせて、ゆっくり消してから切ります')}>
              <Pick label={t('切るときに LED で知らせる')} value={fade} onPick={v => setBoth('hall_fade_ms', v)}
                options={(FADES_MS.includes(fade) ? FADES_MS : [...FADES_MS, fade].sort((a, b) => a - b)).map(ms => [ms, ms === 0 ? t('知らせない') : t`${ms / 1000} 秒`] as const)} />
            </Row>}
            {color !== undefined && !!fade && <Row title={t('知らせる色')}>
              <Swatch value={color} pwm label={t('知らせる')} onChange={v => setBoth('hall_color', v)} /></Row>}
          </>}
        </Rows>
      </Card>
    )}
    {(touchOn !== undefined || touchWake !== undefined) && (
      <Card title={t('側面のタッチ')}>
        <Rows>
          {touchOn !== undefined && <Row title={t('使う')} sub={t('オフにすると、側面に触れても入力されません（両手とも）')}>
            <Switch checked={touchOn} onCheckedChange={on => set('touch_enabled', SOURCE_THIS, on)} /></Row>}
          {touchWake !== undefined && <Row title={t('眠っているときにタッチで起こす')} sub={t('オフのときは、キーを押すと起きます')}>
            <Switch checked={touchWake} onCheckedChange={on => setBoth('touch_wake', on)} /></Row>}
        </Rows>
      </Card>
    )}
    {read('battery_type') !== undefined && (
      <Card title={t('単 6 電池')} info={<p>{t('電池の種類で、残量の目安の出し方が変わります。')}<br />{t('残量が実際とずれるときは、満タンの電池を入れて「100% にする」を押します。')}</p>}>
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-5 gap-y-3 text-sm">
          {sources.map(source => {
            const type = value<number>('battery_type', source) ?? NIMH, mv = read<number>(fullKey(read<number>('battery_type', source) ?? NIMH), source) ?? 0;
            return (
              <Fragment key={source}>
                <span className="font-medium">{nameOf(source)}</span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <Seg value={type} options={[[ALKALINE, t('アルカリ')], [NIMH, t('ニッケル水素')]]} onPick={v => set('battery_type', source, v)} />
                  <Btn disabled={busy} onClick={() => void full(source, FULL_NOW)}>{t('今を 100% にする')}</Btn>
                  {mv > 0 && <><span className="text-help text-muted">{t`満タン ${(mv / 1000).toFixed(2)} V（覚えた値）`}</span>
                    <Btn disabled={busy} onClick={() => void full(source, FULL_FORGET)}>{t('元に戻す')}</Btn></>}
                </span>
              </Fragment>
            );
          })}
        </div>
        <Muted>{t('LiPo の電池基板のときは使いません。種類の変更は「キーボードに保存」で保存します。')}</Muted>
      </Card>
    )}
  </>;
}

function Rows({children}: {children: ReactNode}) { return <div className="flex flex-col">{children}</div>; }
function Row({title, sub, children}: {title: string; sub?: string; children: ReactNode}) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line py-2.5 first:border-t-0">
      <div className="flex flex-col gap-0.5"><span className="text-sm font-medium">{title}</span>{sub && <span className="text-help text-muted">{sub}</span>}</div>
      {children}
    </div>
  );
}
