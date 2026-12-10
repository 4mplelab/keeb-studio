import type {KeyStyle} from '@4mplelab/keebline-render/key-svg';

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Key look from the current colour tokens (light or dark). */
export function keyStyle(): KeyStyle {
  const text = css('--text'), muted = css('--muted');
  return {
    padding: 6, radius: 8, colorByFunction: false, categoryColors: {},
    keyFill: css('--key-fill'), keyOpacity: 1, keyStroke: css('--key-stroke'), strokeWidth: 1.5,
    tap: {position: 'center', size: 27, color: text, opacity: 1},
    // The hold label sits above the tap label, in the colour picked in 設定 (blue by default; red is the app's accent).
    hold: {position: 'top', size: 15, color: css('--hold-text'), opacity: 0.9},
    shifted: {position: 'bottom', size: 12, color: muted, opacity: 0.9},
    inheritedColor: muted, inheritedOpacity: 0.45, font: 'system', compositeMode: 'actions',
    pressedFill: css('--accent'), pressedStroke: css('--accent'),
    background: css('--ground'), backgroundOpacity: 1,
  };
}
