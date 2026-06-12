import { Stack, useFocusEffect, useNavigation } from 'expo-router';
import React, { useCallback } from 'react';
import { colors } from '@/constants/theme';

export default function ExplorarLayout() {
  const navigation = useNavigation();

  // When this tab gains focus, pop back to the catalog index if we're inside a subject page.
  // This prevents home→subject navigation from leaving a stale route in the explorar stack.
  useFocusEffect(
    useCallback(() => {
      const state = navigation.getState() as any;
      if ((state?.routes?.length ?? 0) > 1) {
        navigation.popToTop();
      }
    }, [navigation])
  );

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
  );
}
