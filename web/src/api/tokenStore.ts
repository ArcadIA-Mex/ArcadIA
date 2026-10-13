/**
 * Bearer token storage for the browser.
 *
 * Same localStorage key as the Expo web app (`arcadia.token`) so existing e2e
 * helpers keep working. Kept in memory too so a blocked storage (private mode)
 * still allows a session for the life of the tab.
 */
const TOKEN_KEY = 'arcadia.token';

let memoryToken: string | null = null;
type Listener = (token: string | null, fromOtherTab: boolean) => void;
const listeners = new Set<Listener>();

function read(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export const tokenStore = {
  get(): string | null {
    return memoryToken ?? read();
  },
  set(token: string): void {
    memoryToken = token;
    try {
      window.localStorage.setItem(TOKEN_KEY, token);
    } catch {
      // Memory-only session.
    }
    listeners.forEach((l) => l(token, false));
  },
  clear(): void {
    memoryToken = null;
    try {
      window.localStorage.removeItem(TOKEN_KEY);
    } catch {
      // Nothing persisted.
    }
    listeners.forEach((l) => l(null, false));
  },
  /** Called when the token changes in this tab or another one. */
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

// Another tab logged in or out.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== TOKEN_KEY) return;
    memoryToken = e.newValue;
    listeners.forEach((l) => l(e.newValue, true));
  });
}
