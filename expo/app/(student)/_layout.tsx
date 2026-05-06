import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/constants/theme';
import { LevelThemeProvider } from '@/providers/LevelThemeProvider';
import { useLang } from '@/providers/LanguageProvider';

export default function StudentLayout() {
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  return (
    <LevelThemeProvider>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.tabActive,
          tabBarInactiveTintColor: colors.tabInactive,
          tabBarStyle: {
            backgroundColor: colors.tabBg,
            borderTopWidth: 1,
            borderTopColor: colors.tabBorder,
            height: 60 + insets.bottom,
            paddingBottom: insets.bottom + 6,
            paddingTop: 8,
          },
          tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        }}
      >
        <Tabs.Screen name="home" options={{ title: t('tabs.home'), tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'home' : 'home-outline'} size={22} color={color} /> }} />
        <Tabs.Screen name="agentes" options={{ title: t('tabs.agents'), tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'hardware-chip' : 'hardware-chip-outline'} size={22} color={color} /> }} />
        <Tabs.Screen name="explorar" options={{ title: t('tabs.explore'), tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'compass' : 'compass-outline'} size={22} color={color} /> }} />
        <Tabs.Screen name="progreso" options={{ href: null }} />
        <Tabs.Screen name="perfil" options={{ title: t('tabs.profile'), tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'person' : 'person-outline'} size={22} color={color} /> }} />
        <Tabs.Screen name="search" options={{ href: null }} />
      </Tabs>
    </LevelThemeProvider>
  );
}
