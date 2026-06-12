import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { Ionicons } from '@expo/vector-icons';
import { Platform } from 'react-native';
import { AuthProvider, useAuth } from '@/providers/AuthProvider';
import { LevelThemeProvider } from '@/providers/LevelThemeProvider';
import { LanguageProvider } from '@/providers/LanguageProvider';
import { SchoolTypeProvider, useSchoolType } from '@/providers/SchoolTypeProvider';
import { colors } from '@/constants/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

function AuthGate() {
  const { user, isLoading } = useAuth();
  const { schoolType, isLoaded: schoolTypeLoaded } = useSchoolType();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    if (isLoading || !schoolTypeLoaded) return;
    const first = segments[0] as string | undefined;
    const inAuth = first === '(auth)';
    if (!user && !inAuth) {
      if (!schoolType) {
        router.replace('/(auth)/welcome');
      } else if (schoolType === 'preparatoria') {
        router.replace('/(auth)/highschoollogin');
      } else {
        router.replace('/(auth)/middleschoollogin');
      }
      return;
    }
    if (!user && inAuth) {
      const page = segments[1] as string | undefined;
      const loginPages = ['welcome', 'highschoollogin', 'middleschoollogin'];
      if (!schoolType && !loginPages.includes(page ?? '')) {
        router.replace('/(auth)/welcome');
      }
      return;
    }
    if (user) {
      const roleGroup = user.role === 'docente' ? '(teacher)' : user.role === 'admin' ? '(admin)' : '(student)';
      if (first !== roleGroup) {
        router.replace(`/${roleGroup}/home` as never);
      }
    }
  }, [user, isLoading, schoolType, schoolTypeLoaded, segments, router]);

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
  // On web, Rork's SPA catch-all intercepts the hashed .ttf URL and returns index.html,
  // which Chrome's OTS rejects ("invalid sfntVersion: 0x3C3F786D" = HTML bytes, not a font).
  // Load from CDN on web so Chrome always receives a valid font file.
  // On native the font is bundled automatically, so no change there.
  const fontSource = Platform.OS === 'web'
    ? { Ionicons: 'https://cdn.jsdelivr.net/npm/@expo/vector-icons@15/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf' }
    : Ionicons.font;
  const [fontsLoaded] = useFonts(fontSource);

  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
          <LanguageProvider>
            <SchoolTypeProvider>
            <AuthProvider>
              <LevelThemeProvider>
                <StatusBar style="dark" />
                <RootLayoutNav />
              </LevelThemeProvider>
            </AuthProvider>
            </SchoolTypeProvider>
          </LanguageProvider>
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
