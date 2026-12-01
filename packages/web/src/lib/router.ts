import { useEffect, useState } from 'react';

const BASE = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
const listeners = new Set<() => void>();

export const siteBase = () => location.origin + BASE;
export function withBase(path: string) {
  const clean = path.startsWith('/') ? path : '/' + path;
  return BASE + clean;
}
function stripBase(pathname: string) {
  if (!BASE) return pathname || '/';
  if (pathname === BASE) return '/';
  if (pathname.startsWith(BASE + '/')) return pathname.slice(BASE.length) || '/';
  return pathname || '/';
}

export function navigate(path: string, replace = false) {
  history[replace ? 'replaceState' : 'pushState'](null, '', withBase(path));
  listeners.forEach(f => f());
  window.scrollTo({ top: 0 });
}
export function usePath() {
  const [path, setPath] = useState(() => stripBase(location.pathname));
  useEffect(() => {
    const f = () => setPath(stripBase(location.pathname));
    listeners.add(f); addEventListener('popstate', f);
    return () => { listeners.delete(f); removeEventListener('popstate', f); };
  }, []);
  return path;
}
