import createContextHook from '@nkzw/create-context-hook';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { auth as authApi, setToken, clearToken, ApiError, type ApiUser, type RegisterData } from '../lib/api';

export type UserRole = 'estudiante' | 'docente' | 'admin';

export interface User {
  id: string;
  nombre: string;
  apellido: string;
  email: string;
  role: UserRole;
  grade?: number;
  groupName?: string;
  schoolId: string;
  schoolName: string;
  schoolType?: 'secundaria' | 'preparatoria';
}

const USER_KEY = 'arcadia.user.v3';

function fromApiUser(u: ApiUser): User {
  return {
    id: u.id,
    nombre: u.nombre,
    apellido: u.apellido,
    email: u.email,
    role: u.role,
    grade: u.grade,
    groupName: u.groupName,
    schoolId: u.schoolId,
    schoolName: u.schoolName,
    schoolType: (u as any).schoolType ?? ((u.grade ?? 0) >= 10 ? 'preparatoria' : 'secundaria'),
  };
}

export const [AuthProvider, useAuth] = createContextHook(() => {
  const qc = useQueryClient();

  const userQuery = useQuery({
    queryKey: ['auth', 'user'],
    queryFn: async (): Promise<User | null> => {
      try {
        const raw = await AsyncStorage.getItem(USER_KEY);
        if (!raw) return null;
        const cached = JSON.parse(raw) as User;
        // Silently refresh from server in background
        authApi.me().then(fresh => {
          const u = fromApiUser(fresh);
          AsyncStorage.setItem(USER_KEY, JSON.stringify(u));
          qc.setQueryData(['auth', 'user'], u);
        }).catch((err: unknown) => {
          // Only an explicit rejection from the server means the session is
          // gone. Treating ANY failure as an expired token logged students out
          // on flaky school wifi — the refresh is a background nicety, and a
          // network blip must not cost them their session.
          const status = err instanceof ApiError ? err.status : 0;
          if (status === 401 || status === 403) {
            AsyncStorage.removeItem(USER_KEY);
            clearToken();
            qc.setQueryData(['auth', 'user'], null);
            return;
          }
          console.warn('[auth] no se pudo refrescar la sesión, se conserva la actual:', err);
        });
        return cached;
      } catch {
        return null;
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  const saveUser = useCallback(async (u: User | null) => {
    if (u) {
      await AsyncStorage.setItem(USER_KEY, JSON.stringify(u));
    } else {
      await AsyncStorage.removeItem(USER_KEY);
    }
    qc.setQueryData(['auth', 'user'], u);
  }, [qc]);

  const loginMutation = useMutation({
    mutationFn: async (payload: { email: string; password: string }) => {
      const res = await authApi.login(payload.email.trim(), payload.password);
      await setToken(res.token);
      const u = fromApiUser(res.user);
      await saveUser(u);
      return u;
    },
  });

  const registerMutation = useMutation({
    mutationFn: async (data: RegisterData) => {
      const res = await authApi.register(data);
      await setToken(res.token);
      const u = fromApiUser(res.user);
      await saveUser(u);
      return u;
    },
  });

  const logout = useCallback(async () => {
    await clearToken();
    await saveUser(null);
  }, [saveUser]);

  return useMemo(
    () => ({
      user: userQuery.data ?? null,
      isLoading: userQuery.isLoading,
      login: loginMutation.mutateAsync,
      loginStatus: loginMutation.status,
      loginError: loginMutation.error as Error | null,
      register: registerMutation.mutateAsync,
      registerStatus: registerMutation.status,
      registerError: registerMutation.error as Error | null,
      logout,
      saveUser,
    }),
    [
      userQuery.data, userQuery.isLoading,
      loginMutation.mutateAsync, loginMutation.status, loginMutation.error,
      registerMutation.mutateAsync, registerMutation.status, registerMutation.error,
      logout, saveUser,
    ],
  );
});
