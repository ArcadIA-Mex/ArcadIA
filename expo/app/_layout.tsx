import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/providers/AuthProvider';
import { LevelThemeProvider } from '@/providers/LevelThemeProvider';
import { LanguageProvider } from '@/providers/LanguageProvider';
import { colors } from '@/constants/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

function AuthGate() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    if (isLoading) return;
    const first = segments[0] as string | undefined;
    const inAuth = first === '(auth)';
    if (!user && !inAuth) {
      router.replace('/(auth)/welcome');
      return;
    }
    if (user) {
      const roleGroup = user.role === 'docente' ? '(teacher)' : user.role === 'admin' ? '(admin)' : '(student)';
      if (first !== roleGroup && (inAuth || !first)) {
        router.replace(`/${roleGroup}/home` as never);
      }
    }
  }, [user, isLoading, segments, router]);

  return null;
}

function RootLayoutNav() {
  return (
    <>
      <AuthGate />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(student)" />
        <Stack.Screen name="(teacher)" />
        <Stack.Screen name="(admin)" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
          <LanguageProvider>
            <AuthProvider>
              <LevelThemeProvider>
                <StatusBar style="light" />
                <RootLayoutNav />
              </LevelThemeProvider>
            </AuthProvider>
          </LanguageProvider>
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
