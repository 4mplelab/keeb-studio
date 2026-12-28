import type {ReactNode} from 'react';

/** A turning ring: something is being read. Slower for people who asked for less motion (.spinner). */
export function Spinner({className = 'size-3.5'}: {className?: string}) {
  return (
    <svg viewBox="0 0 16 16" fill="none" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className={`spinner flex-none ${className}`}>
      <circle cx="8" cy="8" r="6" stroke="currentColor" opacity="0.25" />
      <path d="M8 2a6 6 0 016 6" stroke="var(--state-on)" />
    </svg>
  );
}

/** What is being read or waited for, in the place where it will appear. */
export function Loading({children, className = 'text-[13px]'}: {children: ReactNode; className?: string}) {
  return <span role="status" className={`flex items-center gap-2 text-muted ${className}`}><Spinner />{children}</span>;
}

/**
 * A part that cannot be used until something is read (`text`: what; null = it can): faint, not reacting, with the text
 * over its middle (of its upper part when it is taller than half the window: on phones the halves are stacked). What is inside keeps its place, so nothing moves when it begins or ends.
 */
export function Waiting({text, children}: {text: string | null; children: ReactNode}) {
  return (
    <div className="relative">
      <div inert={!!text} className={`transition-opacity duration-200 ${text ? 'opacity-40' : ''}`}>{children}</div>
      {text && (
        <div className="absolute inset-x-0 top-0 z-10 flex h-full max-h-[50dvh] animate-fade-in items-center justify-center px-4">
          <Loading className="rounded-full border border-line bg-panel px-5 py-2.5 text-sm shadow-lg">{text}</Loading>
        </div>
      )}
    </div>
  );
}
