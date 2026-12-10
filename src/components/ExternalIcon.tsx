import {mdiOpenInNew} from '@mdi/js';

/** The mark after a link that opens another site in a new tab (Material Design Icons: open-in-new). */
export function ExternalIcon({size = 13, className = ''}: {size?: number; className?: string}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={`inline-block flex-none ${className}`}>
      <path d={mdiOpenInNew} fill="currentColor" />
    </svg>
  );
}
