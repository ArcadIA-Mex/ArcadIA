import { Redirect } from 'expo-router';
import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAuth } from '@/providers/AuthProvider';
import { colors } from '@/constants/theme';

export default function IndexRedirect() {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (!user) return <Redirect href="/(auth)/welcome" />;
  if (user.role === 'docente') return <Redirect href="/(teacher)/home" />;
  if (user.role === 'director') return <Redirect href="/(admin)/home" />;
  return <Redirect href="/(student)/home" />;
}
