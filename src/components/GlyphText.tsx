import {glyphs} from '@4mplelab/keebline-render/glyphs';

/** Text with keymap-drawer's icon codes ($$mdi:keyboard-esc$$) drawn as the icons, as on the keys. */
export function GlyphText({text}: {text: string}) {
  const parts = text.split(/(\$\$mdi:[a-z0-9-]+\$\$)/);
  return <>{parts.map((s, i) => {
    const path = /^\$\$(mdi:[a-z0-9-]+)\$\$$/.exec(s)?.[1];
    const d = path ? (glyphs as Record<string, string>)[path] : undefined;
    if (!path) return s;
    // An icon this build does not have: its name rather than the code.
    if (!d) return path.slice(4);
    return <svg key={i} viewBox="0 0 24 24" aria-hidden="true" className="inline-block size-[1.15em] -translate-y-[0.1em] align-middle"><path d={d} fill="currentColor" /></svg>;
  })}</>;
}
