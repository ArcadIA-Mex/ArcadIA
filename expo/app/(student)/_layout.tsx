import { Tabs } from 'expo-router';
import React from 'react';
import { Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/constants/theme';
import { LevelThemeProvider } from '@/providers/LevelThemeProvider';
import { useLang } from '@/providers/LanguageProvider';

function TabIcon({ emoji, focused }: { emoji: string; focused: boolean }) {
  return <Text style={{ fontSize: 22, opacity: focused ? 1 : 0.5 }}>{emoji}</Text>;
}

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
        <Tabs.Screen name="home" options={{ title: t('tabs.home'), tabBarIcon: ({ focused }) => <TabIcon emoji="🏠" focused={focused} /> }} />
        <Tabs.Screen name="agentes" options={{ title: t('tabs.agents'), tabBarIcon: ({ focused }) => <TabIcon emoji="🤖" focused={focused} /> }} />
        <Tabs.Screen name="explorar" options={{ title: t('tabs.explore'), tabBarIcon: ({ focused }) => <TabIcon emoji="🧭" focused={focused} /> }} />
        <Tabs.Screen name="progreso" options={{ href: null }} />
        <Tabs.Screen name="perfil" options={{ title: t('tabs.profile'), tabBarIcon: ({ focused }) => <TabIcon emoji="👤" focused={focused} /> }} />
        <Tabs.Screen name="search" options={{ href: null }} />
      </Tabs>
    </LevelThemeProvider>
  );
}
