import { Tabs } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Home, BarChart2, BookOpen, User } from 'lucide-react-native';
import { colors } from '@/constants/theme';
import { useLang } from '@/providers/LanguageProvider';

function TabIcon({ Icon, color, size }: { Icon: React.ElementType; color: string; size: number }) {
  return <Icon size={size} color={color} strokeWidth={2} />;
}

export default function AdminLayout() {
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
      <Tabs.Screen name="home" options={{ title: t('tabs.home'), tabBarIcon: ({ color, size }) => <TabIcon Icon={Home} color={color} size={size} /> }} />
      <Tabs.Screen name="analitica" options={{ title: t('tabs.analytics'), tabBarIcon: ({ color, size }) => <TabIcon Icon={BarChart2} color={color} size={size} /> }} />
      <Tabs.Screen name="clases/index" options={{ title: 'Clases', tabBarIcon: ({ color, size }) => <TabIcon Icon={BookOpen} color={color} size={size} /> }} />
      <Tabs.Screen name="perfil/index" options={{ title: t('tabs.profile'), tabBarIcon: ({ color, size }) => <TabIcon Icon={User} color={color} size={size} /> }} />
      <Tabs.Screen name="escuelas/index" options={{ tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="docentes/index" options={{ tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
    </Tabs>
  );
}
