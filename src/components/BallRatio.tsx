import {useEffect, useRef, useState} from 'react';
import type {CustomStore} from '../lib/custom-store';
import type {SettingsSources, Stage} from '../lib/backup-settings';
import {t} from '../lib/i18n';
import {fwSince} from '../lib/fw-since';
import {FwChip} from './FwSince';

/*
 * 縦と横の速さ (screen design 案 C, 2026-12-20): the trackball sensor's Y speed against X (the driver's custom setting
 * simplelab__paw3222 / y_percent), for a sensor mounted at a slant that reads one axis short. No numbers: a picture
 * of the ball whose up/down arrows grow with it, a slider from 「縦を遅く」 to 「縦を速く」, and 「ボールを転がして測る」,
 * which compares the sideways and up/down movement of circles rolled with the ball and sets it so they match.
 * Tried at once (in memory) and kept with 「キーボードに保存」.
 */
const KEY = 'y_percent', MIN = 17, MAX = 600;
const clamp = (v: number) => Math.max(MIN, Math.min(MAX, Math.round(v)));
// The slider moves on a log scale with 同じ in the middle: as far to 縦を 2 倍 as to 横を 2 倍.
const toPos = (v: number) => Math.log(v / MIN) / Math.log(MAX / MIN);
const fromPos = (x: number) => clamp(MIN * Math.pow(MAX / MIN, x));

export function BallRatio({store, source, stage, pending, version}: {store: CustomStore | null; source: number; stage?: Stage;
  /** The value kept for 「キーボードに保存」 (Runtime.pending): shown over the keyboard's (a try that got lost is still saved). */
  pending?: SettingsSources['pending'];
  /** Counts 保存 and 破棄 (Runtime.version): the value is read again, as 破棄 puts the saved one back. */
  version?: number}) {
  const [saved, setSaved] = useState<number | undefined>(undefined);
  const [v, setV] = useState(100);
  const [measuring, setMeasuring] = useState(false);
  useEffect(() => {
    if (!store) return;
    store.list().then(items => { const x = items.find(i => i.key === KEY && i.source === source)?.value; if (typeof x === 'number') { setSaved(x); setV((pending?.('device', `paw:${KEY}:${source}`) as number | undefined) ?? x); } }, () => {});
  }, [store, source, version]);
  if (!store) {
    // An older firmware: the version that brings it (else nothing, as before).
    return fwSince('ball-ratio') ? (
      <Card><div className="flex justify-end"><FwChip feature="ball-ratio" /></div></Card>
    ) : null;
  }
  if (saved === undefined) return null;
  const apply = (next: number) => {
    const x = clamp(next);
    setV(x);
    void store.write(KEY, source, x, false); // tried at once
    stage?.('device', `paw:${KEY}:${source}`, saved, x, () => store.write(KEY, source, x), was => store.write(KEY, source, was as number, false));
  };
  return (
    <Card>
      <div className="flex items-center gap-4">
        <BallArrows ratio={v / 100} />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Slider value={v} onCommit={apply} />
          <div className="relative h-4 text-[11px] text-muted">
            <span className="absolute left-0">{t('横を速く')}</span>
            <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{left: `calc(8px + (100% - 16px) * ${toPos(100)})`}}>{t('同じ')}</span>
            <span className="absolute right-0">{t('縦を速く')}</span>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="rounded-md border border-text bg-text px-3 py-1.5 text-[12.5px] font-semibold text-ground" onClick={() => setMeasuring(m => !m)}>{measuring ? t('測るのをやめる') : t('ボールを転がして測る')}</button>
        {v !== 100 && <button className="rounded-md border border-line px-3 py-1.5 text-[12.5px] hover:border-text" onClick={() => apply(100)}>{t('同じに戻す')}</button>}
      </div>
      {measuring && <Measure onMatch={ratio => { apply(v * ratio); setMeasuring(false); }} />}
    </Card>
  );
}

/** A part of the trackball's ポインター card: a row like the others (a line above), its name and what it is for. */
function Card({children}: {children: React.ReactNode}) {
  return (
    <div className="flex flex-col gap-3 border-t border-line py-2.5">
      <div className="flex flex-col gap-0.5"><b className="text-[13px] font-medium">{t('縦と横の速さ')}</b><span className="text-[11px] text-muted">{t('同じだけ転がしても、縦と横で動きの大きさが違うときに合わせます')}</span></div>
      {children}
    </div>
  );
}

/** The ball with arrows: the faster axis's arrows longer (in the accent colour), the other ones as they are. */
function BallArrows({ratio}: {ratio: number}) {
  const grow = (r: number) => Math.max(14, Math.min(34, 14 * Math.sqrt(r) * 1.15));
  const up = ratio >= 1 ? grow(ratio) : 14, side = ratio < 1 ? grow(1 / ratio) : 14;
  const upColor = ratio > 1.02 ? 'var(--state-on)' : 'var(--muted)', sideColor = ratio < 0.98 ? 'var(--state-on)' : 'var(--muted)';
  return (
    <svg width="72" height="72" viewBox="0 0 120 120" fill="none" aria-hidden="true" className="flex-none">
      <circle cx="60" cy="60" r="20" stroke="currentColor" strokeWidth="2" />
      <path d={`M60 38V${38 - up}M60 82v${up}`} stroke={upColor} strokeWidth="3" strokeLinecap="round" />
      <path d={`M54 ${44 - up}l6-6 6 6M54 ${76 + up}l6 6 6-6`} stroke={upColor} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d={`M38 60H${38 - side}M82 60h${side}`} stroke={sideColor} strokeWidth="3" strokeLinecap="round" />
      <path d={`M${44 - side} 54l-6 6 6 6M${76 + side} 54l6 6-6 6`} stroke={sideColor} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The slider, sent when let go (not while dragging). */
function Slider({value, onCommit}: {value: number; onCommit: (v: number) => void}) {
  const [pos, setPos] = useState(toPos(value));
  useEffect(() => setPos(toPos(value)), [value]);
  const commit = () => { const x = fromPos(pos); if (x !== value) onCommit(x); };
  return (
    <div className="relative">
      <input type="range" min={0} max={1} step={0.005} value={pos} aria-label={t('縦の速さ')} className="w-full accent-[var(--text)]"
        onChange={e => setPos(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} />
      {/* 横と同じ */}
      <span aria-hidden="true" className="pointer-events-none absolute -bottom-0.5 h-1.5 w-px bg-muted" style={{left: `calc(8px + (100% - 16px) * ${toPos(100)})`}} />
    </div>
  );
}

/**
 * Rolling circles with the ball while the pointer is held in the box (pointer lock): the path is drawn, and the
 * sideways against up/down movement says how much faster up/down should be for the circles to be round.
 */
function Measure({onMatch}: {onMatch: (ratio: number) => void}) {
  const box = useRef<HTMLDivElement>(null);
  const [path, setPath] = useState<[number, number][]>([]);
  const [on, setOn] = useState(false);
  const sum = useRef({x: 0, y: 0, n: 0});
  useEffect(() => {
    const move = (e: MouseEvent) => {
      if (document.pointerLockElement !== box.current) return;
      sum.current.x += Math.abs(e.movementX); sum.current.y += Math.abs(e.movementY); sum.current.n++;
      setPath(p => { const [x, y] = p[p.length - 1] ?? [0, 0]; return [...p.slice(-1500), [x + e.movementX, y + e.movementY]]; });
    };
    const lock = () => setOn(document.pointerLockElement === box.current);
    addEventListener('mousemove', move); document.addEventListener('pointerlockchange', lock);
    return () => { removeEventListener('mousemove', move); document.removeEventListener('pointerlockchange', lock); if (document.pointerLockElement === box.current) document.exitPointerLock(); };
  }, []);
  const start = () => { sum.current = {x: 0, y: 0, n: 0}; setPath([]); void box.current?.requestPointerLock(); };
  const enough = sum.current.n > 60 && sum.current.x + sum.current.y > 400;
  const ratio = enough && sum.current.y > 0 ? sum.current.x / sum.current.y : 1;
  // The path scaled into the box, with the round shape it should have. Circles drawn by hand drift (they never
  // close): each point is taken from the middle of the moves around it, so the shape stays in place.
  const centered = path.map((_, i) => {
    const from = Math.max(0, i - 60), to = Math.min(path.length, i + 61), n = to - from;
    let cx = 0, cy = 0; for (let j = from; j < to; j++) { cx += path[j][0]; cy += path[j][1]; }
    return [path[i][0] - cx / n, path[i][1] - cy / n] as [number, number];
  }).slice(-600);
  const xs = centered.map(p => p[0]), ys = centered.map(p => p[1]);
  const w = Math.max(1, Math.max(...xs, 0) - Math.min(...xs, 0)), h = Math.max(1, Math.max(...ys, 0) - Math.min(...ys, 0)), k = Math.min(200 / w, 120 / h);
  const pts = centered.map(([x, y]) => `${110 + x * k},${75 + y * k}`).join(' ');
  const verdict = !enough ? null : ratio > 1.12 ? t('横に長い形です。縦の動きが遅いようです。') : ratio < 0.89 ? t('縦に長い形です。横の動きが遅いようです。') : t('ほぼ円です。そろっています。');
  return (
    <div className="flex flex-col gap-2.5">
      <div ref={box} role="button" tabIndex={0} onClick={() => !on && start()} onKeyDown={e => e.key === 'Enter' && !on && start()}
        className={`relative flex h-[170px] cursor-pointer items-center justify-center rounded-[10px] border border-dashed ${on ? 'border-[var(--state-on)]' : 'border-line'} bg-[var(--key-fill)]`}>
        <span className="absolute top-2 left-2.5 text-[10.5px] font-semibold text-[var(--state-on)]">
          {on ? t('ボールで大きな円を何回か描いてください（Esc で終わる）') : path.length ? t('もう一度測るには、ここを押します') : t('ここを押してから、ボールで大きな円を何回か描きます')}
        </span>
        <svg width="220" height="150" viewBox="0 0 220 150" fill="none" aria-hidden="true">
          <circle cx="110" cy="75" r="60" stroke="var(--muted)" strokeWidth="1.2" strokeDasharray="4 4" opacity=".6" />
          {centered.length > 1 && <polyline points={pts} stroke="var(--state-on)" strokeWidth="2" strokeLinejoin="round" />}
        </svg>
      </div>
      {verdict && <p className="m-0 text-[13px]">{verdict}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {enough && Math.abs(ratio - 1) > 0.05 && <button className="rounded-md border border-text bg-text px-3 py-1.5 text-[12.5px] font-semibold text-ground" onClick={() => { if (document.pointerLockElement) document.exitPointerLock(); onMatch(ratio); }}>{t('縦と横の速さをそろえる')}</button>}
        <span className="text-help text-muted">{t('青い線：いま転がした形。点線：ねらいの円。そろえたあと、もう一度描くと円に近づきます。')}</span>
      </div>
    </div>
  );
}
