import {useCallback, useEffect, useState} from 'react';
import type {SettingsClient} from '@4mplelab/keebline-zmk';
import {JIS_MAP, LAYOUT_SHIFT_CHANGED, SWAP_MAP, has, readLayoutShift, savedNow, setCurrentLayoutShift, swapLabel, withMap, type LayoutShiftState} from '../lib/layout-shift';
import type {Os} from '../lib/os';
import type {HostLayout} from '../lib/host-layout';
import {t} from '../lib/i18n';
import {Popover, PopoverContent, PopoverTrigger} from './ui/popover';
import {Switch} from './ui/switch';
import {Tip} from './ui/tooltip';

const detectedOf = (os: Os) => (os === 'mac' ? 3 : os === 'windows' ? 2 : 4);

/**
 * In the header (screen design: いまの状態): the layout the keyboard converts to now (JIS / US), and a popover to
 * change it until the next connection switch. Kept settings are per connection, on the 接続 page.
 * Nothing shows when the firmware has no zmk-feature-endpoint-layout-shift; while Studio is locked (it cannot be
 * read), a disabled chip shows that it is there.
 */
export function LayoutShiftStatus({client, locked, os, host, onState, onConnection}: {client: SettingsClient | null; locked: boolean; os: Os;
  /** This computer's own layout, when the browser can tell: a warning when the keyboard converts for the other one. */
  host: HostLayout | null; onState?: (state: LayoutShiftState | null) => void; onConnection: () => void}) {
  const [state, setState] = useState<LayoutShiftState | null>(null);
  useEffect(() => onState?.(state), [state, onState]);
  const read = useCallback(() => { if (client) readLayoutShift(client).then(setState, () => setState(null)); }, [client]);
  useEffect(() => {
    if (!client) { setState(null); return; }
    read();
    // A toggle key or a connection switch changes it on the keyboard: read again now and then.
    const id = setInterval(read, 20000);
    addEventListener('focus', read);
    addEventListener(LAYOUT_SHIFT_CHANGED, read); // changed on the 接続 page
    return () => { clearInterval(id); removeEventListener('focus', read); removeEventListener(LAYOUT_SHIFT_CHANGED, read); };
  }, [client, read]);
  if (locked) return (
    <span aria-disabled="true" title={t('Studio のロックを解除すると、いまの配列を見たり変えたりできます。')}
      className="mr-1 flex h-8 cursor-not-allowed items-center gap-1.5 rounded-md border border-line px-2.5 text-xs text-muted opacity-60">
      <span className="size-1.5 rounded-full bg-muted" />US/JIS
    </span>
  );
  if (!client || !state || !state.maps.length) return null;
  const jis = has(state, state.current, JIS_MAP), temporary = state.current !== savedNow(state);
  const change = (map: string, on: boolean) => setCurrentLayoutShift(client, withMap(state, state.current, map, on)).then(setState, () => read());
  const label = (jis ? 'JIS' : 'US') + (temporary ? t('（一時）') : '');
  const mismatch = !!host && (host === 'jis') !== jis;
  const dot = mismatch ? 'bg-[#D9930D]' : temporary ? 'bg-[#C9A227]' : jis ? 'bg-state-on shadow-[0_0_6px_var(--state-on)]' : 'bg-muted';
  // On hover, what the dot's colour means, with the connection's name: the setting is kept per connection.
  const endpoint = state.endpoints.find(e => e.index === state.active), where = !endpoint ? '' : endpoint.isUsb ? 'USB' : `BLE ${endpoint.bleProfileIndex + 1}`;
  const tip = mismatch ? t`この PC は ${host === 'jis' ? 'JIS' : 'US'} ですが、この接続先（${where}）は ${jis ? 'JIS' : 'US'} です。記号がずれます。押すと直し方が出ます。`
    : temporary ? t`一時的に ${jis ? 'JIS' : 'US'} にしています。接続先を切り替えると戻ります。`
    : jis ? t`この接続先（${where}）は、JIS に変換して送っています。` : t`この接続先（${where}）は、US のまま送っています。`;
  return (
    <Popover onOpenChange={open => open && read()}>
      <Tip label={tip} side="bottom">
        <PopoverTrigger aria-label={t`いまの配列：${label}`}
          className="mr-1 flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-xs hover:border-text data-[state=open]:border-text data-[state=open]:bg-ground">
          <span className={`size-1.5 rounded-full ${dot}`} />{label}
        </PopoverTrigger>
      </Tip>
      <PopoverContent className="flex w-[min(320px,calc(100vw-32px))] flex-col gap-4">
        <span className="text-sm font-bold">{t('いまの状態')}</span>
        <div className="flex items-center gap-3 text-[13px]">
          <span className="w-12 text-muted">{t('配列')}</span>
          <div className="flex overflow-hidden rounded-md border border-line text-xs" role="radiogroup" aria-label={t('配列')}>
            {([['us', 'US'], ['jis', 'JIS']] as const).map(([v, name]) => (
              <button key={v} role="radio" aria-checked={(v === 'jis') === jis} onClick={() => (v === 'jis') !== jis && void change(JIS_MAP, v === 'jis')}
                className={`min-w-12 px-3 py-[7px] ${(v === 'jis') === jis ? 'bg-text text-ground' : 'bg-panel hover:bg-ground'}`}>{name}</button>
            ))}
          </div>
        </div>
        {state.maps.includes(SWAP_MAP) && (
          <label className="flex items-center gap-2 text-[13px]">
            <Switch checked={has(state, state.current, SWAP_MAP)} onCheckedChange={on => void change(SWAP_MAP, on)} />
            {swapLabel(detectedOf(os))}
          </label>
        )}
        {mismatch && <p className="rounded-md border border-dashed border-[#D9930D] px-2.5 py-2 text-help leading-relaxed">{layoutMismatchText(host!, jis)}</p>}
        {!host && jis && <p className="text-help leading-relaxed text-muted">{t('PC の入力が US の設定だと、JIS では記号が図と違う文字で出ます（@ が [ になるなど）。')}</p>}
        <p className="text-help leading-relaxed text-muted">{t('ここでの変更は一時的です。')}<br />{t('接続先を切り替えると、元に戻ります。')}</p>
        <div className="flex flex-col gap-1 border-t border-line pt-3">
          <span className="text-help text-muted">{t('いつもこの設定で使うなら')}</span>
          <button className="link-go self-start text-[13px]" onClick={onConnection}>{t('接続のページで、接続先ごとに設定する')} →</button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** This computer's layout differs from what the keyboard converts for: symbols come out unlike the drawing. */
export const layoutMismatchText = (host: HostLayout, jis: boolean) => host === 'us' && jis
  ? t('この PC の入力は US 配列です。キーボードは JIS に変換しているので、記号が図と違う文字で出ます（@ が [ になるなど）。US に戻すか、PC を JIS にしてください。')
  : t('この PC の入力は JIS 配列です。キーボードは US のまま送っているので、記号が図と違う文字で出ます（@ が " になるなど）。JIS にするか、PC を US にしてください。');
