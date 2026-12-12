import {useEffect, useState} from 'react';

export type HostLayout = 'us' | 'jis';

/**
 * The layout of this computer's keyboard input (Chrome / Edge: navigator.keyboard.getLayoutMap). The key right of P
 * types [ on US and @ on JIS. Null when the browser cannot tell or it is neither. It is this computer only: a keyboard
 * typing into another device (BLE) is not known.
 */
export async function readHostLayout(): Promise<HostLayout | null> {
  try {
    const map = await (navigator as Navigator & {keyboard?: {getLayoutMap?: () => Promise<Map<string, string>>}}).keyboard?.getLayoutMap?.();
    const key = map?.get('BracketLeft');
    return key === '@' ? 'jis' : key === '[' ? 'us' : null;
  } catch { return null; }
}

/** readHostLayout, read again when the window comes back (the setting may have been changed meanwhile). */
export function useHostLayout(): HostLayout | null {
  const [layout, setLayout] = useState<HostLayout | null>(null);
  useEffect(() => {
    const read = () => void readHostLayout().then(setLayout);
    read();
    addEventListener('focus', read);
    return () => removeEventListener('focus', read);
  }, []);
  return layout;
}
