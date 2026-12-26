import {useEffect, useState, type ReactNode} from 'react';
import type {CustomStore} from '../lib/custom-store';
import type {SettingsSources, Stage} from '../lib/backup-settings';
import {t} from '../lib/i18n';
import {BallTune} from './BallTune';
import {FwChip} from './FwSince';
import {fwSince} from '../lib/fw-since';

/*
 * 縦の動きをまっすぐにする: how much of the sideways wobble zmk-input-processor-straighten takes out of near-vertical
 * movements (custom settings simplelab__straighten; the key is the processor's name, central or periph, both on the
 * half the app is connected to). For the 19 mm ball, whose up/down strokes come out as an arc. Tried at once (in
 * memory) and kept with 「キーボードに保存」. Where the firmware does not have it, the version that brings it.
 * Where the firmware can turn the ball (`rotation`), it is part of 動く向きの調整: 自動 (BallTune: roll the ball, and both
 * are set) or 手動 (回す角度 and the like, given as `children`, and this).
 */
const SOURCE = 0;
const LEVELS: [number, string][] = [[0, t('オフ')], [40, t('弱')], [60, t('中')], [80, t('強')]];

export function BallStraighten({store, name, stage, pending, version, rotation, mirrored = false, onRotate, unsaved, children}: {store: CustomStore | null; name: string; stage?: Stage; pending?: SettingsSources['pending']; version?: number; rotation?: number; mirrored?: boolean; onRotate?: (degrees: number) => void;
  /** The trackball's settings (the turn among them) wait for 「キーボードに保存」. */
  unsaved?: boolean;
  /** The turn's own controls, shown under 手動. */
  children?: ReactNode}) {
  const id = `straighten:${name}`;
  const [saved, setSaved] = useState<number | undefined>(undefined);
  const [v, setV] = useState(0);
  const [byHand, setByHand] = useState(false);
  useEffect(() => {
    if (!store) return;
    let on = true;
    store.list().then(items => {
      const x = items.find(i => i.key === name && i.source === SOURCE)?.value;
      if (on && typeof x === 'number') { setSaved(x); setV((pending?.('device', id) as number | undefined) ?? x); }
    }, () => {});
    return () => { on = false; };
  }, [store, name, version]);
  const there = !!store && saved !== undefined;
  // (Nothing until it is read; without it, what the firmware does have.)
  if (!there && (store || rotation === undefined)) return null;
  const apply = (x: number) => {
    setV(x);
    void store!.write(name, SOURCE, x, false); // tried at once
    stage?.('device', id, saved, x, {store: 'straighten', key: name, source: SOURCE});
  };
  const straighten = there && (
    <div className="flex flex-col gap-2 border-t border-line py-2.5">
      <div className="flex flex-col gap-0.5"><b className="text-[13px] font-medium">{t('縦の動きをまっすぐにする')}</b>
        <span className="text-[11px] text-muted">{t('上下に転がしたときの横のぶれを小さくします。強くするほど、縦に近い斜めには動かしにくくなります')}</span></div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('縦の動きをまっすぐにする')}>
        {LEVELS.map(([x, label]) => (
          <button key={x} aria-pressed={v === x} onClick={() => v !== x && apply(x)}
            className={`rounded-md border px-3 py-1 text-[12px] ${v === x ? 'border-text bg-text text-ground' : 'border-line bg-panel hover:border-text'}`}>{label}</button>
        ))}
      </div>
    </div>
  );
  // A firmware without it: the version that brings it, as for the other settings.
  const later = !store && fwSince('ball-straighten') && (
    <div className="flex items-center justify-between gap-4 border-t border-line py-2.5">
      <div className="flex flex-col gap-0.5"><b className="text-[13px] font-medium text-muted">{t('縦の動きをまっすぐにする')}</b>
        <span className="text-[11px] text-muted">{t('上下に転がしたときの横のぶれを小さくします。')}</span></div>
      <FwChip feature="ball-straighten" />
    </div>
  );
  // A firmware that cannot turn the ball: only this one, as a row of the card.
  if (rotation === undefined || !onRotate) return straighten;
  return (
    <div className="flex flex-col gap-2.5 border-t border-line py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-col gap-0.5"><b className="text-[13px] font-medium">{t('動く向きの調整')}</b>
          <span className="text-[11px] text-muted">{t('ボールを転がした向きに、矢印がまっすぐ動くように合わせます')}</span></div>
        <div className="flex rounded-md border border-line p-0.5" role="group" aria-label={t('調整のしかた')}>
          {([[false, t('自動')], [true, t('手動')]] as const).map(([x, label]) => (
            <button key={label} aria-pressed={byHand === x} onClick={() => setByHand(x)}
              className={`rounded px-3 py-1 text-[12px] ${byHand === x ? 'bg-text font-semibold text-ground' : 'text-muted hover:text-text'}`}>{label}</button>
          ))}
        </div>
      </div>
      {/* Kept while the other is shown: its result, and the way back from it. */}
      <div hidden={byHand}>
        <BallTune rotation={rotation} mirrored={mirrored} strength={there ? v : undefined} levelName={x => LEVELS.find(l => l[0] === x)?.[1] ?? `${x}%`}
          unsaved={!!unsaved || pending?.('device', id) !== undefined} onByHand={() => setByHand(true)}
          hold={async off => { await store?.write(name, SOURCE, off ? 0 : v, false); }}
          onTune={(degrees, strength) => { if (degrees !== rotation) onRotate(degrees); if (there && strength !== undefined && strength !== v) apply(strength); }} />
      </div>
      {byHand && <div>{children}{straighten || later}</div>}
    </div>
  );
}
