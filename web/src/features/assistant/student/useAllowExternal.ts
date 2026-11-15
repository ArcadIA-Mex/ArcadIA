import { useCallback, useState } from 'react';

/**
 * The "Allow academic sources" switch: when on, answers the textbooks can't give also search the
 * source library and then the open web. Remembered per user in this browser. Students start with it
 * off (textbooks only until they opt in); teachers start with it on (`defaultOn`). If storage is
 * unavailable (private mode), the default applies.
 */
export function useAllowExternal(userId: string | number | undefined, defaultOn = false) {
  const key = `arcadia.allowExternal.${userId ?? 'anon'}`;
  const [allowExternal, setState] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? defaultOn : saved === '1';
    } catch { return defaultOn; }
  });
  const setAllowExternal = useCallback((next: boolean) => {
    setState(next);
    try { localStorage.setItem(key, next ? '1' : '0'); } catch { /* not remembered; still applies on this page */ }
  }, [key]);
  return [allowExternal, setAllowExternal] as const;
}
