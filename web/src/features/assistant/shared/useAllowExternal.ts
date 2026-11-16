import { useCallback, useState } from 'react';

const saved = (key: string, defaultOn: boolean) => {
  try {
    const value = localStorage.getItem(key);
    return value === null ? defaultOn : value === '1';
  } catch { return defaultOn; }
};

/**
 * The "Allow academic sources" switch: when on, answers the textbooks can't give also search the
 * source library and then the open web. Remembered per user in this browser. Students start with it
 * off (textbooks only until they opt in); teachers start with it on (`defaultOn`). If storage is
 * unavailable (private mode), the default applies.
 *
 * The saved value is read again whenever the user changes: read once, the first render (before the
 * user loaded, so `anon`) decided the switch, and a student who had turned it on saw it off and sent
 * `false`; after switching accounts, the second user got the first user's setting.
 */
export function useAllowExternal(userId: string | number | undefined, defaultOn = false) {
  const key = `arcadia.allowExternal.${userId ?? 'anon'}`;
  const [state, setState] = useState(() => ({ key, on: saved(key, defaultOn) }));
  let current = state;
  if (state.key !== key) {
    // React's pattern for state derived from a prop: set during render, before anything is shown.
    current = { key, on: saved(key, defaultOn) };
    setState(current);
  }
  const setAllowExternal = useCallback((next: boolean) => {
    setState({ key, on: next });
    try { localStorage.setItem(key, next ? '1' : '0'); } catch { /* not remembered; still applies on this page */ }
  }, [key]);
  return [current.on, setAllowExternal] as const;
}
