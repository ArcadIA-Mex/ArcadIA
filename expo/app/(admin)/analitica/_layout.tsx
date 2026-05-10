import { Stack } from 'expo-router';
import React from 'react';
import { colors } from '@/constants/theme';

export default function AnaliticaLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
