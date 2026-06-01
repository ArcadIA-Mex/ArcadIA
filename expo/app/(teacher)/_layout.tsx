import { Tabs } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LayoutDashboard, Eye, TrendingUp, Settings, User, Printer } from 'lucide-react-native';
import { colors } from '@/constants/theme';
import { useLang } from '@/providers/LanguageProvider';

function TabIcon({ Icon, color, size }: { Icon: React.ElementType; color: string; size: number }) {
  return <Icon size={size} color={color} strokeWidth={2} />;
}

export default function TeacherLayout() {
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  return (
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
      <Tabs.Screen name="home" options={{ title: t('tabs.home'), tabBarIcon: ({ color, size }) => <TabIcon Icon={LayoutDashboard} color={color} size={size} /> }} />
      <Tabs.Screen name="monitor" options={{ title: t('tabs.monitor'), tabBarIcon: ({ color, size }) => <TabIcon Icon={Eye} color={color} size={size} /> }} />
      <Tabs.Screen name="tendencias" options={{ title: t('tabs.trends'), tabBarIcon: ({ color, size }) => <TabIcon Icon={TrendingUp} color={color} size={size} /> }} />
      <Tabs.Screen name="limites" options={{ title: t('tabs.limits'), tabBarIcon: ({ color, size }) => <TabIcon Icon={Settings} color={color} size={size} /> }} />
      <Tabs.Screen name="exportar" options={{ title: 'Exportar', tabBarIcon: ({ color, size }) => <TabIcon Icon={Printer} color={color} size={size} /> }} />
      <Tabs.Screen name="perfil" options={{ title: t('tabs.profile'), tabBarIcon: ({ color, size }) => <TabIcon Icon={User} color={color} size={size} /> }} />
      <Tabs.Screen name="clases" options={{ tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="tareas" options={{ tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="conceptos/index" options={{ tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="quiz/index" options={{ tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="quiz/historial" options={{ tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="calificar" options={{ tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
    </Tabs>
  );
}
