import { useCallback, useState } from 'react';

/**
 * The student's "Allow academic sources" switch. Off by default: answers come only from their
 * textbooks until they opt in to searching the source library and the web. Remembered per student in this browser;
 * storage can be unavailable (private mode), so it falls back to off.
 */
export function useAllowExternal(userId: string | number | undefined) {
  const key = `arcadia.allowExternal.${userId ?? 'anon'}`;
  const [allowExternal, setState] = useState(() => {
    try { return localStorage.getItem(key) === '1'; } catch { return false; }
  });
  const setAllowExternal = useCallback((next: boolean) => {
    setState(next);
    try { localStorage.setItem(key, next ? '1' : '0'); } catch { /* not remembered; still applies on this page */ }
  }, [key]);
  return [allowExternal, setAllowExternal] as const;
}
