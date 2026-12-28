import {useCallback, useEffect, useState} from 'react';
import {Loading} from './ui/loading';
import type {SettingsClient} from '@4mplelab/keebline-zmk';
import type {KeyboardDefinition} from '../lib/definitions';
import {deleteIncidents, describe, readIncidents, type Incident} from '../lib/watchdog';
import {t} from '../lib/i18n';
import {NeedsFw} from './FwSince';
import {Btn, Card, Muted} from './SettingsPages';
import {useAsk} from './Dialog';

/**
 * 不具合の記録 (in 本体): what each half recorded when it froze, crashed or rebooted for no clear reason
 * (zmk-feature-watchdog). Read when shown; a new one appears as it is recorded. The demo has a sample record.
 */
export function WatchdogCard({client, halves, locked}: {client: SettingsClient | null; halves: KeyboardDefinition['halves'] | undefined; locked: boolean}) {
  // The half Studio talks to answers as source 0, the other one as 1.
  const sides = [halves?.find(h => h.role === 'central'), halves?.find(h => h.role === 'peripheral')].filter(Boolean)
    .map((h, source) => ({source, label: h!.label}));
  if (!sides.length) sides.push({source: 0, label: t('本体')});
  const [lists, setLists] = useState<(Incident[] | string | null)[]>([]);
  const ask = useAsk();
  const load = useCallback(async () => {
    if (!client || locked) return;
    const next: (Incident[] | string | null)[] = [];
    for (const s of sides) { // one after the other: the other half's answer comes through this one
      try { next[s.source] = await readIncidents(client, s.source); } catch (e) { next[s.source] = (e as Error).message; }
      setLists([...next]);
    }
  }, [client, locked, sides.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  useEffect(() => client?.subscribe(n => { if (n.type === 'incidentRecorded') void load(); }), [client, load]);

  const clear = async (source: number, label: string) => {
    if (!client || !(await ask.confirm({title: t`${label}の記録をすべて消しますか？`, body: t('消した記録は元に戻せません。'), ok: t('消す'), danger: true}))) return;
    try { await deleteIncidents(client, source); } catch (e) { setLists(l => Object.assign([...l], {[source]: (e as Error).message})); return; }
    void load();
  };

  const info = t('キーボードが固まったり、エラーで止まったりして再起動したときの記録です。キーボードに残ります（左右それぞれ）。接続が切れるなどの不具合を調べるときに使います。');
  return (
    <Card title={t('不具合の記録')} info={info}>
      {locked ? <Muted>{t('見るには、キーボード側で Studio のロックを解除してください。')}</Muted>
        : !client ? <NeedsFw feature="watchdog" what={t('この FW では見られません。')} fallback={t('この FW では見られません（zmk-feature-watchdog が必要です）。')} />
        : <div className="flex flex-col gap-4">
          {sides.map(s => {
            const list = lists[s.source];
            return (
              <div key={s.source} className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[13px] font-medium">{s.label}</span>
                  {Array.isArray(list) && <span className="text-help text-muted">{list.length ? t`${list.length} 件` : t('記録はありません')}</span>}
                  {Array.isArray(list) && list.length > 0 && <span className="ml-auto"><Btn onClick={() => void clear(s.source, s.label)}>{t('記録を消す')}</Btn></span>}
                </div>
                {list === undefined || list === null ? <Loading>{t('読み込んでいます…')}</Loading>
                  : typeof list === 'string' ? <span className="text-help text-accent-text">{list}</span>
                  : list.length > 0 && (
                    <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
                      {[...list].sort((a, b) => b.bootOrdinal - a.bootOrdinal || b.id - a.id).map(i => {
                        const d = describe(i);
                        return (
                          <li key={i.id} className="grid grid-cols-[200px_minmax(0,1fr)] gap-x-5 gap-y-0.5 px-3.5 py-2.5 text-[13px] max-sm:grid-cols-1">
                            <span className="text-help text-muted">{t`${i.bootOrdinal} 件目・起動から ${minutes(i.uptimeS)}`}</span>
                            <span className="flex flex-col gap-0.5"><span>{d.title}</span><span className="font-mono text-help text-muted">{d.detail}</span></span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
              </div>
            );
          })}
        </div>}
    </Card>
  );
}

const minutes = (s: number) => (s < 60 ? t`${s} 秒` : s < 3600 ? t`${Math.floor(s / 60)} 分` : t`${Math.floor(s / 3600)} 時間 ${Math.floor(s % 3600 / 60)} 分`);
