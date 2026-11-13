import { useState } from 'react';

/**
 * The student's "Allow external sources" switch. Off by default: answers come
 * only from their textbooks until they opt in. Remembered per user in this
 * browser; storage can be unavailable (private mode), so it falls back to off.
 */
export function useAllowExternal(userId: string | number | undefined) {
  const key = `arcadia.allowExternal.${userId ?? 'anon'}`;
  const [allowExternal, setState] = useState(() => {
    try { return localStorage.getItem(key) === '1'; } catch { return false; }
  });
  const setAllowExternal = (next: boolean) => {
    setState(next);
    try { localStorage.setItem(key, next ? '1' : '0'); } catch { /* not remembered; still applies to this page */ }
  };
  return [allowExternal, setAllowExternal] as const;
}
