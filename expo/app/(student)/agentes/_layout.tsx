import { Stack, useNavigation } from 'expo-router';
import React, { useEffect } from 'react';
import { colors } from '@/constants/theme';

export default function AgentesLayout() {
  const navigation = useNavigation();

  useEffect(() => {
    const parent = navigation.getParent();
    if (!parent) return;
    const unsubscribe = parent.addListener('tabPress' as any, () => {
      if (navigation.canGoBack()) {
        navigation.popToTop();
      }
    });
    return unsubscribe;
  }, [navigation]);

  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
