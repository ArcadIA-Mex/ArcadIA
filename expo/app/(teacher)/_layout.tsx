import { Stack } from 'expo-router';
import React from 'react';
import { AppShell } from '@/components/AppShell';

export default function TeacherLayout() {
  return (
    <AppShell role="teacher">
      <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />
    </AppShell>
  );
}
