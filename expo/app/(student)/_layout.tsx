import { Stack } from 'expo-router';
import React from 'react';
import { AppShell } from '@/components/AppShell';
import { LevelThemeProvider } from '@/providers/LevelThemeProvider';

export default function StudentLayout() {
  return (
    <LevelThemeProvider>
      <AppShell role="student">
        <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />
      </AppShell>
    </LevelThemeProvider>
  );
}
