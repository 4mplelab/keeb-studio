import type {ReactNode} from 'react';
import {useDark} from '../lib/use-dark';

/** The pieces the help pages are written with. */

/** A screenshot from the demo, in the app's theme (public/help/<theme>/<name>.jpg, made by scripts/help-shots.mjs). */
export function Shot({name, alt}: {name: string; alt: string}) {
  const dark = useDark();
  return <img src={`${import.meta.env.BASE_URL}help/${dark ? 'dark' : 'light'}/${name}.jpg`} alt={alt} loading="lazy" className="mt-1 w-full rounded-lg border border-line" />;
}
/** A list of points: 「name」：what it is. */
export const Points = ({items}: {items: ReactNode[]}) => <ul className="flex list-disc flex-col gap-1.5 pl-5">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;
/** Steps to follow, numbered. */
export const Steps = ({items}: {items: ReactNode[]}) => <ol className="flex list-decimal flex-col gap-1.5 pl-5">{items.map((x, i) => <li key={i}>{x}</li>)}</ol>;
/** A note in smaller, quieter text. */
export const Note = ({children}: {children: ReactNode}) => <p className="text-help leading-relaxed text-muted">{children}</p>;
/** A point with its name in bold: <Item name="…">what it is</Item>. */
export const Item = ({name, children}: {name: ReactNode; children: ReactNode}) => <><b>{name}</b>：{children}</>;
/** A link to another help page (or a section of one: "keymap#roles"). */
export const To = ({page, children}: {page: string; children: ReactNode}) => (
  <a href={`${import.meta.env.BASE_URL}help/${page}`}>{children}</a>
);
