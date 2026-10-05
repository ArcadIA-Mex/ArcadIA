/**
 * localStorage for per-browser conveniences (unsent drafts, "already asked" flags). It never
 * throws: storage can be blocked or full, and losing these values must not break a screen.
 */
export const storage = {
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  getJson<T>(key: string): T | null {
    const raw = storage.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Not saved; the value is only a convenience.
    }
  },
  remove(...keys: string[]) {
    try {
      for (const key of keys) window.localStorage.removeItem(key);
    } catch {
      // Nothing to clean up.
    }
  },
};
