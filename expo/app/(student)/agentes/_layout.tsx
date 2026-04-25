import { Stack } from 'expo-router';
import React from 'react';
import { colors } from '@/constants/theme';

export default function AgentesLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
