import {useState, type ReactNode} from 'react';
import {useDark} from '../lib/use-dark';

/** The pieces the help pages are written with. */

/** A screenshot from the demo, in the app's theme (public/help/<theme>/<name>.jpg, made by scripts/help-shots.mjs). */
export function Shot({name, alt}: {name: string; alt: string}) {
  const dark = useDark();
  return <img src={`${import.meta.env.BASE_URL}help/${dark ? 'dark' : 'light'}/${name}.jpg`} alt={alt} loading="lazy" className="mt-1 w-full rounded-lg border border-line" />;
}
/** A list of points, one row each in a bordered box (an <Item> row: its name, then what it is). */
export const Points = ({items}: {items: ReactNode[]}) => (
  <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
    {items.map((x, i) => <li key={i} className="px-4 py-3 leading-relaxed">{x}</li>)}
  </ul>
);
/** Steps to follow, numbered (when they need no titles; else <Step>). */
export const Steps = ({items}: {items: ReactNode[]}) => (
  <ol className="flex flex-col gap-2.5">
    {items.map((x, i) => (
      <li key={i} className="grid grid-cols-[28px_1fr] items-start gap-x-3.5">
        <span className="flex size-7 items-center justify-center rounded-md border border-line bg-panel font-mono text-[12px] font-bold">{i + 1}</span>
        <span className="pt-0.5">{x}</span>
      </li>
    ))}
  </ol>
);
/** A note in smaller, quieter text, set off by a line. */
export const Note = ({children}: {children: ReactNode}) => <p className="border-l-2 border-line pl-3 text-help leading-relaxed text-muted">{children}</p>;
/** A point with its name: the name on the left (above on narrow screens), what it is beside it. */
export const Item = ({name, children}: {name: ReactNode; children: ReactNode}) => (
  <span className="flex flex-col gap-0.5 sm:flex-row sm:gap-5">
    <b className="flex-none sm:w-44">{name}</b>
    <span className="min-w-0">{children}</span>
  </span>
);
/** A link to another help page (or a section of one: "keymap#roles"). */
export const To = ({page, children}: {page: string; children: ReactNode}) => (
  <a href={`${import.meta.env.BASE_URL}help/${page}`}>{children}</a>
);
/** Something the reader must not miss (yellow, as the app's notices): the first-time device choice and the like. */
export const Important = ({children}: {children: ReactNode}) => (
  <div className="glow glow-warn flex gap-2.5 rounded-md px-3.5 py-3 leading-relaxed">
    <span aria-hidden="true" className="mt-[3px] flex size-[16px] flex-none items-center justify-center rounded-full border-[1.5px] border-current text-[10px] leading-none font-bold">!</span>
    <div className="flex flex-col gap-1.5">{children}</div>
  </div>
);

/** Steps that differ by version: one tab each, the first shown (the newest way first). */
export function Tabs({items}: {items: {label: string; body: ReactNode}[]}) {
  const [at, setAt] = useState(0);
  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" className="flex flex-wrap gap-1 self-start rounded-lg border border-line bg-ground p-1">
        {items.map((x, i) => (
          <button key={x.label} role="tab" aria-selected={i === at} onClick={() => setAt(i)}
            className={`rounded-md px-3.5 py-1.5 text-[13px] ${i === at ? 'bg-panel font-bold text-text shadow-sm' : 'text-muted hover:text-text'}`}>{x.label}</button>
        ))}
      </div>
      <div role="tabpanel" className="flex flex-col gap-4">{items[at].body}</div>
    </div>
  );
}

/** The whole way at a glance, as numbered cards in a row (the 4mple Lab site's 「流れ」); `time`: about how long. */
export const Flow = ({items}: {items: {title: string; sub?: string; time?: string}[]}) => (
  <ol className="grid gap-2.5 sm:grid-flow-col sm:auto-cols-fr">
    {items.map((x, i) => (
      <li key={i} className="flex flex-col gap-1 rounded-lg border border-line bg-panel px-4 py-3.5">
        <span className="flex size-5 items-center justify-center rounded bg-text font-mono text-[11px] font-bold text-ground">{i + 1}</span>
        <b className="mt-1 text-[13px] leading-snug">{x.title}</b>
        {x.sub && <span className="text-help leading-snug text-muted">{x.sub}</span>}
        {x.time && <span className="mt-auto pt-1 font-mono text-[12px] text-text">{x.time}</span>}
      </li>
    ))}
  </ol>
);

/** One numbered step: its title beside the number, what to do under it (on a line down from the number). */
export const Step = ({n, title, children}: {n: number; title: string; children?: ReactNode}) => (
  <div className="grid grid-cols-[28px_1fr] gap-x-3.5">
    <span className="flex size-7 items-center justify-center rounded-md border border-line bg-panel font-mono text-[12px] font-bold">{n}</span>
    <h4 className="self-center text-[15px] font-bold">{title}</h4>
    <span className="mx-auto mt-1 w-px bg-line" />
    <div className="flex min-w-0 flex-col gap-3 pt-1 pb-3">{children}</div>
  </div>
);

/** A reference figure (time, size): small label, then the figure. */
export const Figure = ({label, children}: {label: string; children: ReactNode}) => (
  <div className="flex flex-col gap-0.5 rounded-lg border border-dashed border-line px-4 py-3">
    <span className="text-[11px] font-bold tracking-[0.12em] text-muted">{label}</span>
    <span className="text-[13px] leading-relaxed">{children}</span>
  </div>
);
