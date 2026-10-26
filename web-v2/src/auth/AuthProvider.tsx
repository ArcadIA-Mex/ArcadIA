import type { ReactNode } from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiUser, RegisterData } from '@/api';
import { ApiError, auth as authApi, setUnauthorizedHandler, tokenStore } from '@/api';
import { setMonitoringRole } from '@/lib/monitoring';
import { MVP_MODE } from '@/lib/env';

export type User = ApiUser & { schoolType: 'secundaria' | 'preparatoria' };

const USER_KEY = 'arcadia.user.v3';
const USER_QUERY = ['auth', 'user'] as const;

function fromApiUser(u: ApiUser): User {
  const withType = u as ApiUser & { schoolType?: User['schoolType'] };
  return { ...u, schoolType: withType.schoolType ?? ((u.grade ?? 0) >= 10 ? 'preparatoria' : 'secundaria') };
}

function readCachedUser(): User | null {
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(u: User | null) {
  try {
    if (u) window.localStorage.setItem(USER_KEY, JSON.stringify(u));
    else window.localStorage.removeItem(USER_KEY);
  } catch {
    // Session still works for this tab.
  }
}

interface AuthValue {
  user: User | null;
  isLoading: boolean;
  error: boolean;
  retry: () => void;
  login: (email: string, password: string) => Promise<User>;
  register: (data: RegisterData) => Promise<User>;
  completeSession: (token: string) => Promise<User>;
  logout: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();

  const setUser = useCallback(
    (u: User | null) => {
      writeCachedUser(u);
      qc.setQueryData(USER_QUERY, u);
    },
    [qc],
  );

  const clearPrivateQueries = useCallback(() => {
    void qc.cancelQueries({ predicate: (q) => q.queryKey[0] !== USER_QUERY[0] });
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== USER_QUERY[0] });
  }, [qc]);

  const userQuery = useQuery({
    queryKey: USER_QUERY,
    queryFn: async (): Promise<User | null> => {
      const sessionToken = tokenStore.get();
      if (!sessionToken) {
        writeCachedUser(null);
        return null;
      }
      const cached = readCachedUser();
      const refresh = authApi.me().then((fresh) => {
        if (tokenStore.get() !== sessionToken) return null;
        const u = fromApiUser(fresh);
        writeCachedUser(u);
        return u;
      });
      if (!cached) {
        // No cached profile: we must know the role before rendering.
        try {
          return await refresh;
        } catch (err) {
          // The client may already have cleared this session through its 401 handler.
          if (!tokenStore.get()) return null;
          if (tokenStore.get() === sessionToken && err instanceof ApiError && (err.status === 401 || err.status === 403 || err.status === 404)) {
            tokenStore.clear();
            return null;
          }
          throw err;
        }
      }
      // Show the cached profile immediately (a hard refresh must not bounce to login)
      // and refresh in the background.
      refresh
        .then((u) => { if (tokenStore.get() === sessionToken) qc.setQueryData(USER_QUERY, u); })
        .catch((err: unknown) => {
          // Only an explicit rejection ends the session; flaky school wifi must not.
          if (tokenStore.get() === sessionToken && err instanceof ApiError && (err.status === 401 || err.status === 403 || err.status === 404)) {
            tokenStore.clear();
            setUser(null);
          }
        });
      return cached;
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const logout = useCallback(() => {
    if (MVP_MODE && tokenStore.get()) void authApi.logout().catch(() => undefined);
    tokenStore.clear();
    setUser(null);
    clearPrivateQueries();
  }, [clearPrivateQueries, setUser]);

  // Any 401 on an authenticated request, or a logout in another tab, ends the session here.
  useEffect(() => {
    setUnauthorizedHandler(logout);
    const unsubscribe = tokenStore.subscribe((token, fromOtherTab) => {
      if (!token || fromOtherTab) {
        clearPrivateQueries();
        setUser(null);
      }
      if (token && fromOtherTab) {
        void qc.invalidateQueries({ queryKey: USER_QUERY });
      }
    });
    return () => {
      setUnauthorizedHandler(null);
      unsubscribe();
    };
  }, [clearPrivateQueries, logout, qc, setUser]);

  const loginMutation = useMutation({
    mutationFn: async ({ email, password }: { email: string; password: string }) => {
      const res = await authApi.login(email.trim(), password);
      clearPrivateQueries();
      tokenStore.set(res.token);
      const u = fromApiUser(res.user);
      setUser(u);
      return u;
    },
  });

  const registerMutation = useMutation({
    mutationFn: async (data: RegisterData) => {
      const res = await authApi.register({ ...data, email: data.email.trim(), code: data.code.trim() });
      clearPrivateQueries();
      tokenStore.set(res.token);
      const u = fromApiUser(res.user);
      setUser(u);
      return u;
    },
  });

  const completeSession = useCallback(async (token: string) => {
    tokenStore.set(token);
    const u = fromApiUser(await authApi.me());
    setUser(u);
    return u;
  }, [setUser]);

  // Error reports carry the role (never the name or email).
  const role = userQuery.data?.role ?? null;
  useEffect(() => setMonitoringRole(role), [role]);

  const { mutateAsync: loginAsync } = loginMutation;
  const { mutateAsync: registerAsync } = registerMutation;

  const value = useMemo<AuthValue>(
    () => ({
      user: userQuery.data ?? null,
      isLoading: userQuery.isPending,
      error: userQuery.isError,
      retry: () => { void userQuery.refetch(); },
      login: (email, password) => loginAsync({ email, password }),
      register: (data) => registerAsync(data),
      completeSession,
      logout,
    }),
    [userQuery.data, userQuery.isPending, userQuery.isError, userQuery.refetch, loginAsync, registerAsync, completeSession, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
