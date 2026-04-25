import createContextHook from '@nkzw/create-context-hook';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

export type UserRole = 'estudiante' | 'docente' | 'director';
export type Level = 'Primaria' | 'Secundaria' | 'Prepa';
export type GradeNumber = 1 | 2 | 3;

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  level?: Level;
  grade?: GradeNumber;
  schoolName?: string;
  schoolCode?: string;
  avatarUrl?: string;
  streakDays: number;
  promptsUsedToday: number;
  promptsLimit: number;
  subject?: string;
}

const STORAGE_KEY = 'arcadia.user.v2';

export const [AuthProvider, useAuth] = createContextHook(() => {
  const qc = useQueryClient();

  const userQuery = useQuery({
    queryKey: ['auth', 'user'],
    queryFn: async (): Promise<User | null> => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        return JSON.parse(raw) as User;
      } catch (e) {
        console.log('[auth] load error', e);
        return null;
      }
    },
  });

  const saveUser = useCallback(async (u: User | null) => {
    if (u) {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(u));
    } else {
      await AsyncStorage.removeItem(STORAGE_KEY);
    }
    qc.setQueryData(['auth', 'user'], u);
  }, [qc]);

  const loginMutation = useMutation({
    mutationFn: async (payload: { email: string; password: string }) => {
      console.log('[auth] login', payload.email);
      await new Promise((r) => setTimeout(r, 500));
      const existing = await AsyncStorage.getItem(STORAGE_KEY);
      if (existing) {
        const u = JSON.parse(existing) as User;
        if (u.email.toLowerCase() === payload.email.toLowerCase()) return u;
      }
      const email = payload.email.toLowerCase();
      const inferredRole: UserRole = email.includes('director') || email.includes('admin')
        ? 'director'
        : email.includes('docente') || email.includes('prof') || email.includes('maestro')
          ? 'docente'
          : 'estudiante';
      const inferredGrade: GradeNumber = email.includes('1er') || email.includes('sec1') ? 1 : email.includes('3er') || email.includes('sec3') ? 3 : 2;
      const u: User = {
        id: 'u_' + Date.now(),
        name: payload.email.split('@')[0].replace(/\./g, ' '),
        email: payload.email,
        role: inferredRole,
        level: 'Secundaria',
        grade: inferredGrade,
        schoolName: 'Escuela Secundaria Técnica 42',
        streakDays: 12,
        promptsUsedToday: 3,
        promptsLimit: 20,
        subject: 'Saberes y Pensamiento Científico',
      };
      await saveUser(u);
      return u;
    },
  });

  const signupMutation = useMutation({
    mutationFn: async (u: Omit<User, 'id' | 'streakDays' | 'promptsUsedToday' | 'promptsLimit'>) => {
      const full: User = {
        ...u,
        id: 'u_' + Date.now(),
        streakDays: 0,
        promptsUsedToday: 0,
        promptsLimit: u.role === 'estudiante' ? 20 : 100,
      };
      await saveUser(full);
      return full;
    },
  });

  const logout = useCallback(async () => {
    await saveUser(null);
  }, [saveUser]);

  const incrementPrompts = useCallback(async () => {
    const u = userQuery.data;
    if (!u) return;
    const updated: User = { ...u, promptsUsedToday: u.promptsUsedToday + 1 };
    await saveUser(updated);
  }, [userQuery.data, saveUser]);

  return useMemo(
    () => ({
      user: userQuery.data ?? null,
      isLoading: userQuery.isLoading,
      login: loginMutation.mutateAsync,
      loginStatus: loginMutation.status,
      signup: signupMutation.mutateAsync,
      signupStatus: signupMutation.status,
      logout,
      incrementPrompts,
      saveUser,
    }),
    [userQuery.data, userQuery.isLoading, loginMutation.mutateAsync, loginMutation.status, signupMutation.mutateAsync, signupMutation.status, logout, incrementPrompts, saveUser],
  );
});
