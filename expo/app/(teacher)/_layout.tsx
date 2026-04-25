import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/constants/theme';

export default function TeacherLayout() {
  const insets = useSafeAreaInsets();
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
      <Tabs.Screen name="home" options={{ title: 'Panel', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'grid' : 'grid-outline'} size={22} color={color} /> }} />
      <Tabs.Screen name="monitor" options={{ title: 'Monitor', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'eye' : 'eye-outline'} size={22} color={color} /> }} />
      <Tabs.Screen name="tendencias" options={{ title: 'Tendencias', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'trending-up' : 'trending-up-outline'} size={22} color={color} /> }} />
      <Tabs.Screen name="limites" options={{ title: 'Límites', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'options' : 'options-outline'} size={22} color={color} /> }} />
      <Tabs.Screen name="perfil" options={{ title: 'Perfil', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'person' : 'person-outline'} size={22} color={color} /> }} />
      <Tabs.Screen name="clases" options={{ href: null }} />
      <Tabs.Screen name="tareas" options={{ href: null }} />
    </Tabs>
  );
}
