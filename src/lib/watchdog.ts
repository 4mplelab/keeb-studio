import type {SettingsClient, SettingsResult} from '@4mplelab/keebline-zmk';
import {t} from './i18n';

/**
 * The incident log of cormoran/zmk-feature-watchdog (subsystem cormoran__watchdog): freezes, crashes and
 * unexplained reboots, kept on each half. source 0 is the half Studio talks to (the central); 1 the first
 * peripheral, whose answer comes later as a notification (DeferredResponse → PeripheralResponse).
 */
export interface Incident {
  /** bootOrdinal: counted by the module only when a record is made (not every start), so it numbers the records. */
  id: number; source: number; type: 0 | 1 | 2; bootOrdinal: number; uptimeS: number;
  freeze?: {channelId: number; queueName: string};
  fatal?: {reason: number; pc: number; lr: number; threadName: string};
  reset?: {causeBits: number};
}
export interface WatchdogStatus {capacity: number; stored: number; droppedSinceBoot: number; recordingStopped: boolean}

/** One request to a half: the central answers at once, a peripheral through the central a moment later. */
async function ask(c: SettingsClient, request: Record<string, unknown>, source: number): Promise<SettingsResult> {
  if (source === 0) return c.call(request);
  let stop = () => {}, id = -1, timer: ReturnType<typeof setTimeout> | undefined, fail = (_: Error) => {};
  const later = new Promise<Record<string, any>>((resolve, reject) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    fail = reject;
    const off = c.subscribe(n => {
      if (n.type !== 'peripheralResponse' || n.value.source !== source || n.value.requestId !== id) return;
      clearTimeout(timer); resolve(n.value.response);
    });
    stop = () => { clearTimeout(timer); off(); };
  });
  try {
    const r = await c.call(request);
    if (r.type !== 'deferred') { stop(); return r; } // answered at once (the demo)
    id = r.value.requestId;
    // Counted from the central's reply, not from the call: the call can wait seconds behind other requests (Bluetooth).
    timer = setTimeout(() => fail(Error(t('もう片方から返事がありません（左右がつながっているか確かめてください）'))), 5000);
    const response = await later;
    const type = response.responseType as string;
    if (type === 'error') throw Error(response.error?.message || t('キーボードが受け付けませんでした'));
    return {type, value: response[type]} as SettingsResult;
  } finally { stop(); }
}

export async function readIncidents(c: SettingsClient, source: number): Promise<Incident[]> {
  const all: Incident[] = [];
  for (let start = 0; ; ) {
    const r = await ask(c, {listIncidents: {startIndex: start, source}}, source);
    const page = r.value as {incidents: Incident[]; total: number};
    all.push(...page.incidents);
    start += page.incidents.length;
    if (!page.incidents.length || start >= page.total) return all;
  }
}

export const readStatus = async (c: SettingsClient, source: number) => (await ask(c, {getStatus: {source}}, source)).value as WatchdogStatus;
export const deleteIncidents = (c: SettingsClient, source: number) => ask(c, {deleteIncidents: {all: true, source}}, source);

const FATAL = (): Record<number, string> => ({0: t('CPU の例外'), 1: t('想定外の割り込み'), 2: t('スタックのあふれ'), 3: t('処理の異常（oops）'), 4: t('処理の異常（panic）')});
const CAUSES = (): [number, string][] => [[1 << 4, t('ウォッチドッグ')], [1 << 8, t('CPU の停止')], [1 << 2, t('電圧の低下')], [1 << 0, t('リセットボタン')], [1 << 1, t('ソフトウェア')], [1 << 3, t('電源を入れた')]];

/** What happened, in words: a title and the detail. */
export function describe(i: Incident): {title: string; detail: string} {
  if (i.type === 0) return {title: t('処理が止まったので再起動した'), detail: t`止まった処理：${i.freeze?.queueName || '—'}`};
  if (i.type === 1) {
    const f = i.fatal;
    return {title: t('エラーで止まったので再起動した'), detail: t`${FATAL()[f?.reason ?? -1] ?? t`エラー ${f?.reason}`}・${f?.threadName || '—'}・PC 0x${(f?.pc ?? 0).toString(16).padStart(8, '0')}`};
  }
  const bits = i.reset?.causeBits ?? 0, names = CAUSES().filter(([b]) => bits & b).map(([, n]) => n);
  return {title: t('原因の分からない再起動'), detail: t`再起動の理由：${names.join('・') || `0x${bits.toString(16)}`}`};
}
