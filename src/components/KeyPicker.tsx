import {useMemo, useState, type ReactNode} from 'react';
import {categories, keyLabel, type CategoryId} from '../lib/key-categories';
import {searchKeycodes} from '../lib/keycodes';
import {t} from '../lib/i18n';
import {cap, tile} from './keycap';

/** Each kind's picture on its tile: the arrows and F keys as text, Enter・空白 and メディア as drawings. */
const glyphs: Record<CategoryId, ReactNode> = {
  chars: 'Aa', nums: '123', syms: '#&?', arrows: '← →', fn: 'F1', jp: 'あ',
  space: <svg width="28" height="20" viewBox="0 0 30 22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 3v7H8" /><path d="M11 7l-3 3 3 3" /><path d="M5 18v2h20v-2" /></svg>,
  media: <svg width="28" height="20" viewBox="0 0 30 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M5 8h4l6-5v16l-6-5H5z" /><path d="M19 8a4 4 0 0 1 0 6" /><path d="M22 5a8.5 8.5 0 0 1 0 12" /></svg>,
};

/**
 * Key picker of the screen design: the kinds as tiles with a picture, a search box (over every kind), then the keys as
 * key caps. Picking applies at once. `compact`: a narrow panel (4 tiles a row, short names, smaller keys).
 */
export function KeyPicker({value, onPick, heading, compact}: {value: number; onPick: (usage: number) => void; heading?: ReactNode; compact?: boolean}) {
  const usage = value & 0xffffff;
  const [cat, setCat] = useState(() => Math.max(0, categories.findIndex(c => c.keys.some(k => k.value === usage))));
  const [query, setQuery] = useState('');
  const searching = !!query.trim();
  const keys = useMemo(() => searching
    ? searchKeycodes(query, 40).map(k => ({value: k.value, label: keyLabel(k.value), name: k.names.join(' / ')}))
    : categories[cat].keys, [cat, query, searching]);
  return (
    <div className="flex flex-col gap-3">
      {heading}
      <div className={compact ? 'grid max-w-[440px] grid-cols-4 gap-1.5' : 'flex flex-wrap gap-2'}>
        {categories.map((c, i) => (
          <button key={c.id} aria-pressed={!searching && i === cat} onClick={() => { setCat(i); setQuery(''); }}
            className={`${tile(!searching && i === cat)} ${compact ? 'h-[52px]' : 'h-[66px] w-[78px]'}`}>
            <span className={`flex h-6 items-center font-bold tracking-[0.3px] ${compact ? 'text-sm' : 'text-[17px]'}`}>{glyphs[c.id]}</span>
            <span className={`text-[10.5px] ${!searching && i === cat ? 'font-semibold' : ''}`}>{compact ? c.short : c.name}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className={`flex h-[34px] items-center gap-2 rounded-lg border border-line bg-[var(--key-fill)] px-2.5 text-muted ${compact ? 'w-full max-w-[440px]' : 'w-[260px]'}`}>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="6" cy="6" r="4.2" /><path d="M9.2 9.2L12.5 12.5" /></svg>
          <input aria-label={t('キーを探す')} placeholder={t('キーを探す（例：esc、音量）')} value={query} onChange={e => setQuery(e.target.value)}
            className="w-full min-w-0 bg-transparent text-sm text-text outline-none" />
        </label>
        {searching && <span className="text-help text-muted">{t('すべての種類から探しています')}</span>}
      </div>
      {/* Room below for the key caps' drop. */}
      <div className={`flex flex-wrap gap-1.5 overflow-y-auto pb-1 ${compact ? 'max-h-40' : 'max-h-60'}`}>
        {keys.map(k => {
          const on = k.value === (value >>> 0) || k.value === usage, look = cap(on);
          return (
            <button key={k.value} title={k.name} aria-pressed={on} onClick={() => onPick(k.value)} style={look.style}
              className={`${look.className} ${compact ? 'h-[34px] min-w-[35px] px-1.5 text-[12.5px]' : 'h-10 min-w-10 px-2.5 text-[13.5px]'}`}>
              {k.label}
            </button>
          );
        })}
        {keys.length === 0 && <span className="text-sm text-muted">{t('見つかりません')}</span>}
      </div>
    </div>
  );
}
