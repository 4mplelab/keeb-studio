import {useEffect, useState} from 'react';

/** Whether the app is dark now (its own theme, or the OS's), following changes. For screenshots in both themes. */
export function useDark() {
  const get = () => document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  const [dark, setDark] = useState(get);
  useEffect(() => {
    const on = () => setDark(get()), m = matchMedia('(prefers-color-scheme: dark)');
    addEventListener('theme-change', on); m.addEventListener('change', on);
    return () => { removeEventListener('theme-change', on); m.removeEventListener('change', on); };
  }, []);
  return dark;
}
