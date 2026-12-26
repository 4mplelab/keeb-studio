import {useEffect, useRef, useState} from 'react';
import {angleWith, bowOf, drawn, straightened, ROUNDS, roundsOf, strokesOf, tune, turned, wrongWay, type Axis, type Move, type Tuned} from '../lib/ball-tune';
import {t} from '../lib/i18n';
import {fwSince} from '../lib/fw-since';
import {FwChip} from './FwSince';

/*
 * ボールを転がして自動で調整: up/down strokes, then sideways ones, rolled with the pointer held in the box (pointer lock).
 * What fits is tried on the keyboard at once and kept with 「キーボードに保存」. The straightening is off while it
 * measures (`hold`), as its strength is chosen from the movement without it.
 */
interface Props {
  rotation: number;
  /** One axis is inverted (not both): the firmware mirrors after the turn. */
  mirrored: boolean;
  /** The strength now; undefined when the firmware has no straightening. */
  strength?: number;
  levelName: (strength: number) => string;
  /** Turns the straightening off on the keyboard, or back to what it was. */
  hold: (off: boolean) => Promise<void>;
  onTune: (rotation: number, strength: number | undefined) => void;
  /** What is set now waits for 「キーボードに保存」. */
  unsaved: boolean;
  /** Shows 手動. */
  onByHand: () => void;
}
/** `was`: what was set before the adjustment, to go back to. */
type Was = {rotation: number; strength?: number};
type Result = {kind: 'tuned'; v: Move[]; h: Move[]; found: Tuned; rotation: number; was: Was} | {kind: 'checked'; v: Move[]; h: Move[]; was?: Was};
/** Up/down strokes that bow less than this (%) are as good as straight: hands do not roll straighter. */
const STRAIGHT = 5;
type Run = {axis: Axis; check: boolean; was?: Was; ready: boolean; held: boolean; v: Move[]; h: Move[]};

const main = 'rounded-md border border-text bg-text px-3 py-1.5 text-[12.5px] font-semibold text-ground', other = 'rounded-md border border-line px-3 py-1.5 text-[12.5px] hover:border-text';

export function BallTune(p: Props) {
  const box = useRef<HTMLButtonElement>(null), props = useRef(p); props.current = p;
  const [axis, setAxis] = useState<Axis | null>(null), [count, setCount] = useState(0), [line, setLine] = useState<[number, number][]>([]);
  const [result, setResult] = useState<Result | null>(null), [error, setError] = useState('');
  // The measurement under way. `ready`: the straightening is off by now; movements before that do not count.
  const run = useRef<Run | null>(null);

  /** The end of it, however it comes: the straightening is put back (then what was found is set over it). */
  const finish = async (done?: () => void, why = '') => {
    const r = run.current;
    if (!r) return;
    run.current = null; setAxis(null); setLine([]);
    if (document.pointerLockElement === box.current) document.exitPointerLock();
    try { if (r.held) await props.current.hold(false); } catch { why ||= t('「縦の動きをまっすぐにする」を元に戻せませんでした。もう一度選ぶか、キーボードの電源を入れ直してください。'); }
    setError(why);
    done?.();
  };
  const finishRef = useRef(finish); finishRef.current = finish;

  useEffect(() => {
    const move = (e: MouseEvent) => {
      const r = run.current;
      if (!r?.ready || document.pointerLockElement !== box.current) return;
      const d = r[r.axis];
      d.push([e.timeStamp, e.movementX, e.movementY]);
      setLine(l => { const [x, y] = l[l.length - 1] ?? [0, 0]; return [...l.slice(-250), [x + e.movementX, y + e.movementY]]; });
      if (r.axis === 'v' && wrongWay(d)) return void finishRef.current(undefined, t('上下に転がしても、横に大きく動いています。先に「手動」で、だいたいの向きを合わせてください。'));
      if (d.length % 5) return;
      const n = roundsOf(d, r.axis);
      setCount(n);
      if (n < ROUNDS[r.axis]) return;
      if (r.axis === 'v') { r.axis = 'h'; setAxis('h'); setCount(0); setLine([]); return; }
      const {v, h, check, was} = r, {rotation, mirrored, strength, onTune} = props.current;
      if (check) return void finishRef.current(() => setResult({kind: 'checked', v, h, was}));
      const found = tune(v, h, strength !== undefined);
      if (!found) return void finishRef.current(undefined, t('動きがばらついていて、合わせられませんでした。まっすぐ往復させて、もう一度測ってください。'));
      const next = angleWith(rotation, found.turn, mirrored);
      void finishRef.current(() => { onTune(next, strength === undefined ? undefined : found.strength); setResult({kind: 'tuned', v, h, found, rotation: next, was: {rotation, strength}}); });
    };
    const lock = () => { if (run.current && document.pointerLockElement !== box.current) void finishRef.current(); };
    addEventListener('mousemove', move); document.addEventListener('pointerlockchange', lock);
    return () => { removeEventListener('mousemove', move); document.removeEventListener('pointerlockchange', lock); void finishRef.current(); };
  }, []);

  const start = async (check: boolean) => {
    if (run.current) return;
    const el = box.current!, r: Run = {axis: 'v', check, was: check ? result?.was : undefined, ready: false, held: false, v: [], h: []};
    run.current = r;
    setError(''); setResult(null); setCount(0); setLine([]); setAxis('v');
    try {
      // As the ball reports it, without the computer's pointer acceleration where the browser can.
      try { await el.requestPointerLock({unadjustedMovement: true}); } catch { await el.requestPointerLock(); }
    } catch { return void finish(undefined, t('測り始められませんでした。もう一度押してください。')); }
    if (run.current !== r) return;
    try { if (!check && props.current.strength) { r.held = true; await props.current.hold(true); } }
    catch { return void finish(undefined, t('キーボードに送れませんでした。つながっているか確かめて、もう一度押してください。')); }
    r.ready = true;
  };

  const tuned = result?.kind === 'tuned' ? result : null;
  const bow = result?.kind === 'checked' ? bowOf(result.v, 'v') : 0, straight = bow <= STRAIGHT;
  // This firmware cannot straighten, a later one can.
  const lacks = p.strength === undefined && !!fwSince('ball-straighten');
  const back = (was: Was) => (was.rotation !== p.rotation || was.strength !== p.strength) &&
    <button type="button" className={other} onClick={() => { p.onTune(was.rotation, was.strength); setResult(null); }}>{t('調整前に戻す')}</button>;
  return (
    <div className="flex flex-col gap-2.5">
      <button ref={box} type="button" onClick={() => void start(false)}
        className={`relative flex h-[190px] w-full items-center justify-center overflow-hidden rounded-[10px] border border-dashed bg-[var(--key-fill)] px-4 text-[12.5px] ${axis ? 'border-[var(--state-on)]' : 'border-line hover:border-text'}`}>
        {axis ? <>
          <span className="absolute inset-x-2.5 top-2 flex justify-between gap-3 text-left font-semibold text-[var(--state-on)]">
            <span>{axis === 'v' ? t('1/2：ボールを上下に、ふだんの速さで往復させてください') : t('2/2：次は、左右に往復させてください')}</span>
            <span className="tabular-nums">{t`${Math.min(count, ROUNDS[axis])}/${ROUNDS[axis]} 往復`}</span>
          </span>
          <Trace line={line} />
          <span className="absolute bottom-2 left-2.5 text-[11px] text-muted">{t('Esc でやめる')}</span>
        </> : tuned ? <Pair v={tuned.v} after={straightened(turned(tuned.v, tuned.found.turn), tuned.found.strength)} />
          : result ? <Strokes d={result.v} label={t('いまの上下の動き')} />
          : <span className="font-semibold text-[var(--state-on)]">{t('ここを押して、ボールを転がすと自動で調整します')}</span>}
      </button>
      {error && <p className="m-0 text-[12.5px] text-warn">{error}</p>}
      {tuned && <>
        <Said head={t`回す角度を ${tuned.rotation}° にしました。` + (p.strength !== undefined ? t`「縦の動きをまっすぐにする」は「${p.levelName(tuned.found.strength)}」です。` : '')}
          sub={t`上下の曲がり：${tuned.found.before.toFixed(0)}% → ${tuned.found.after.toFixed(0)}%（計算）`} next={t('次は、もう一度転がして、実際の動きを確かめます。')} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={main} onClick={() => void start(true)}>{t('転がして確かめる')}</button>
          {back(tuned.was)}
        </div>
      </>}
      {result?.kind === 'checked' && <>
        <Said ok={straight} head={straight ? t('まっすぐ動いています。') : t('まだ少し曲がっています。')} sub={t`上下の曲がり：${bow.toFixed(0)}%、左右の曲がり：${bowOf(result.h, 'h').toFixed(0)}%（小さいほどまっすぐ）`}
          next={!straight && lacks ? t('「縦の動きをまっすぐにする」が使える FW にすると、上下の曲がりをさらに小さくできます。') : !straight ? t('もう一度自動で調整するか、「手動」で合わせてください。') : p.unsaved ? t('画面の上の「キーボードに保存」を押すと、この設定が残ります。') : t('この設定は保存済みです。これで完了です。')} />
        <div className="flex flex-wrap items-center gap-2">
          {!straight && lacks && <FwChip feature="ball-straighten" />}
          {!straight && <button type="button" className={main} onClick={() => void start(false)}>{t('もう一度調整する')}</button>}
          {!straight && <button type="button" className={other} onClick={p.onByHand}>{t('手動で合わせる')}</button>}
          <button type="button" className={other} onClick={() => void start(true)}>{t('もう一度確かめる')}</button>
          {result.was && back(result.was)}
        </div>
      </>}
    </div>
  );
}

/** What came of it, and what to do next. */
function Said({ok, head, sub, next}: {ok?: boolean; head: string; sub: string; next: string}) {
  return (
    <div className="flex flex-col gap-0.5 text-[13px]" role="status">
      <b className={`font-semibold ${ok ? 'chip-ok text-[var(--chip)]' : ''}`}>{head}</b>
      <span className="text-help text-muted">{sub}</span>
      <span>{next}</span>
    </div>
  );
}

/** The path being rolled, scaled into the box. */
function Trace({line}: {line: [number, number][]}) {
  const xs = line.map(q => q[0]), ys = line.map(q => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(1, Math.max(...xs) - x0), h = Math.max(1, Math.max(...ys) - y0), k = Math.min(280 / w, 120 / h, 1);
  return (
    <svg width="300" height="130" viewBox="0 0 300 130" fill="none" aria-hidden="true">
      {line.length > 1 && <polyline points={line.map(q => `${150 + (q[0] - x0 - w / 2) * k},${65 + (q[1] - y0 - h / 2) * k}`).join(' ')} stroke="var(--state-on)" strokeWidth="2" strokeLinejoin="round" />}
    </svg>
  );
}
function Pair({v, after}: {v: Move[]; after: Move[]}) {
  const s = strokesOf(v, 'v');
  return <span className="flex w-full justify-around"><Strokes d={v} strokes={s} label={t('調整前')} /><Strokes d={after} strokes={s} label={t('調整後（計算）')} /></span>;
}
/** The up/down strokes laid over each other, against a straight dotted line. */
function Strokes({d, strokes, label}: {d: Move[]; strokes?: [number, number][]; label: string}) {
  const lines = drawn(d, 'v', strokes), k = 65 / Math.max(1, ...lines.flat().map(q => Math.abs(q[1])));
  return (
    <span className="flex flex-col items-center gap-1 text-[11px] text-muted">{label}
      <svg width="130" height="140" viewBox="-65 -70 130 140" fill="none" aria-hidden="true">
        <path d="M0-68V68" stroke="var(--muted)" strokeDasharray="4 4" opacity=".6" />
        {lines.map((l, i) => <polyline key={i} points={l.map(q => `${(q[0] * k).toFixed(1)},${(q[1] * k).toFixed(1)}`).join(' ')} stroke="var(--state-on)" strokeWidth="1.3" opacity=".6" />)}
      </svg>
    </span>
  );
}
