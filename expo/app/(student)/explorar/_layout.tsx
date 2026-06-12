import { CommonActions } from '@react-navigation/native';
import { useFocusEffect } from '@react-navigation/native';
import { Stack, useNavigation } from 'expo-router';
import React, { useCallback, useEffect } from 'react';
import { colors } from '@/constants/theme';

export default function ExplorarLayout() {
  const navigation = useNavigation();

  // When this tab gains focus, reset to index if the top of the stack isn't already index.
  // This handles the case where home navigated directly into explorar/[subject], which
  // initializes the explorar stack without index at the bottom so canGoBack() is false.
  useFocusEffect(
    useCallback(() => {
      const state = navigation.getState() as any;
      const topRoute = state?.routes?.[state?.index ?? 0];
      if (topRoute?.name && topRoute.name !== 'index') {
        navigation.dispatch(
          CommonActions.reset({ index: 0, routes: [{ name: 'index' }] })
        );
      }
    }, [navigation])
  );

  // Also reset on explicit tab press (for when user double-taps the tab)
  useEffect(() => {
    const parent = navigation.getParent();
    if (!parent) return;
    const unsubscribe = parent.addListener('tabPress' as any, () => {
      navigation.dispatch(
        CommonActions.reset({ index: 0, routes: [{ name: 'index' }] })
      );
    });
    return unsubscribe;
  }, [navigation]);

  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
