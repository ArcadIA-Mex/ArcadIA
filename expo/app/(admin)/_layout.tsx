import { Stack } from 'expo-router';
import React from 'react';
import { AppShell } from '@/components/AppShell';

export default function AdminLayout() {
  return (
    <AppShell role="admin">
      <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />
    </AppShell>
  );
}
