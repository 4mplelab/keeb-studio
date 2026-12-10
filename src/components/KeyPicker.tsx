import {useMemo, useState} from 'react';
import {categories, keyLabel} from '../lib/key-categories';
import {searchKeycodes} from '../lib/keycodes';
import {t} from '../lib/i18n';

/** Key picker of the screen design: category tabs, a search box and key caps. Picking applies at once. */
export function KeyPicker({value, onPick, heading, compact}: {value: number; onPick: (usage: number) => void; heading?: string; compact?: boolean}) {
  const usage = value & 0xffffff;
  const [cat, setCat] = useState(() => Math.max(0, categories.findIndex(c => c.keys.some(k => k.value === usage))));
  const [query, setQuery] = useState('');
  const keys = useMemo(() => query.trim()
    ? searchKeycodes(query, 40).map(k => ({value: k.value, label: keyLabel(k.value), name: k.names.join(' / ')}))
    : categories[cat].keys, [cat, query]);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {heading && <h3 className="text-sm font-bold">{heading}：<span className="font-mono">{keyLabel(usage)}</span></h3>}
        <input aria-label={t('キーを探す')} placeholder={t('キーを探す')} value={query} onChange={e => setQuery(e.target.value)}
          className="w-44 rounded border border-line bg-ground px-3 py-1.5 text-sm" />
      </div>
      {!query.trim() && (
        <div className="flex flex-wrap gap-1.5">
          {categories.map((c, i) => (
            <button key={c.name} onClick={() => setCat(i)}
              className={`rounded-full border px-3 py-1 text-xs ${i === cat ? 'border-text bg-text text-ground' : 'border-line hover:border-text'}`}>{c.name}</button>
          ))}
        </div>
      )}
      <div className={`flex flex-wrap gap-1.5 overflow-y-auto ${compact ? 'max-h-32' : 'max-h-56'}`}>
        {keys.map(k => (
          <button key={k.value} title={k.name} onClick={() => onPick(k.value)}
            className={`flex h-9 min-w-10 items-center justify-center rounded-md border px-2 text-sm font-medium ${k.value === (value >>> 0) || k.value === usage ? 'border-text bg-text text-ground' : 'border-line bg-panel hover:border-text'}`}>
            {k.label}
          </button>
        ))}
        {keys.length === 0 && <span className="text-sm text-muted">{t('見つかりません')}</span>}
      </div>
    </div>
  );
}
