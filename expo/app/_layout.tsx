import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { Ionicons } from '@expo/vector-icons';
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
      if (first !== roleGroup) {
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
  // Preload the Ionicons font so the icons render on web builds (Cloudflare Pages).
  // On native this load is automatic, but on web Expo serves the .ttf separately
  // and the first render can race with the font fetch — producing blank "tofu" boxes.
  // useFonts blocks rendering until the font is ready, which fixes the empty-circle issue.
  const [fontsLoaded] = useFonts(Ionicons.font);

  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
          <LanguageProvider>
            <AuthProvider>
              <LevelThemeProvider>
                <StatusBar style="dark" />
                <RootLayoutNav />
              </LevelThemeProvider>
            </AuthProvider>
          </LanguageProvider>
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
