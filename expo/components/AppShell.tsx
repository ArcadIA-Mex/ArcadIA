import React from 'react';
import { View, Text, TouchableOpacity, useWindowDimensions, ScrollView } from 'react-native';
import { useRouter, useSegments } from 'expo-router';
import {
  LayoutDashboard, Eye, TrendingUp, Settings, Printer, User,
  BookOpen, ClipboardList, HelpCircle, ClipboardCheck,
  Home, BarChart2, Users, Bot, Compass, LogOut,
} from 'lucide-react-native';
import { surface, ink, line, accent, type, components } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

type Role = 'teacher' | 'admin' | 'student';

interface NavItem {
  label: string;
  route: string;
  icon: React.ElementType;
}

const ROLE_GROUP: Record<Role, string> = {
  teacher: '(teacher)',
  admin: '(admin)',
  student: '(student)',
};

const NAV_ITEMS: Record<Role, NavItem[]> = {
  teacher: [
    { label: 'Inicio', route: 'home', icon: LayoutDashboard },
    { label: 'Clases', route: 'clases', icon: BookOpen },
    { label: 'Tareas', route: 'tareas', icon: ClipboardList },
    { label: 'Quiz', route: 'quiz', icon: HelpCircle },
    { label: 'Calificar', route: 'calificar', icon: ClipboardCheck },
    { label: 'Monitor', route: 'monitor', icon: Eye },
    { label: 'Tendencias', route: 'tendencias', icon: TrendingUp },
    { label: 'Límites', route: 'limites', icon: Settings },
    { label: 'Exportar', route: 'exportar', icon: Printer },
    { label: 'Perfil', route: 'perfil', icon: User },
  ],
  admin: [
    { label: 'Inicio', route: 'home', icon: Home },
    { label: 'Docentes', route: 'docentes', icon: Users },
    { label: 'Clases', route: 'clases', icon: BookOpen },
    { label: 'Analítica', route: 'analitica', icon: BarChart2 },
    { label: 'Perfil', route: 'perfil', icon: User },
  ],
  student: [
    { label: 'Inicio', route: 'home', icon: Home },
    { label: 'Agentes', route: 'agentes', icon: Bot },
    { label: 'Explorar', route: 'explorar', icon: Compass },
    { label: 'Trabajo', route: 'trabajo', icon: ClipboardList },
    { label: 'Progreso', route: 'progreso', icon: TrendingUp },
    { label: 'Perfil', route: 'perfil', icon: User },
  ],
};

export function AppShell({ role, children }: { role: Role; children: React.ReactNode }) {
  const router = useRouter();
  const segments = useSegments();
  const { width } = useWindowDimensions();
  const { user, logout } = useAuth();

  const collapsed = width < 1100;
  const sidebarWidth = collapsed ? components.sidebar.collapsedWidth : components.sidebar.width;
  const currentSegment = segments[1] as string | undefined;

  const navItems = NAV_ITEMS[role];
  const activeItem = navItems.find(
    (item) => currentSegment === item.route || currentSegment?.startsWith(item.route + '/'),
  );
  const pageTitle = activeItem?.label ?? 'ArcadIA';

  const handleNav = (route: string) => {
    router.replace(`/${ROLE_GROUP[role]}/${route}` as never);
  };

  const handleLogout = async () => {
    await logout();
    router.replace('/(auth)/welcome' as never);
  };

  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: surface.page }}>
      {/* ── Sidebar ─────────────────────────────────────────────────────── */}
      <View
        style={{
          width: sidebarWidth,
          backgroundColor: surface.card,
          borderRightWidth: 1,
          borderRightColor: line.default,
        }}
      >
        {/* Brand */}
        <View
          style={{
            height: components.topbar.height,
            alignItems: 'center',
            justifyContent: 'center',
            borderBottomWidth: 1,
            borderBottomColor: line.default,
          }}
        >
          <Text style={{ fontSize: 16, fontWeight: '700', color: ink[900] }}>
            {collapsed ? 'A' : 'ArcadIA'}
          </Text>
        </View>

        {/* Nav items */}
        <ScrollView style={{ paddingTop: 8 }} showsVerticalScrollIndicator={false}>
          <View style={{ gap: 2, paddingBottom: 16 }}>
            {navItems.map((item) => {
              const isActive =
                currentSegment === item.route ||
                currentSegment?.startsWith(item.route + '/');
              const Icon = item.icon;
              return (
                <TouchableOpacity
                  key={item.route}
                  onPress={() => handleNav(item.route)}
                  style={{
                    height: 34,
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: collapsed ? 0 : 12,
                    justifyContent: collapsed ? 'center' : 'flex-start',
                    backgroundColor: isActive ? accent.wash : 'transparent',
                    borderLeftWidth: isActive ? 2 : 0,
                    borderLeftColor: accent.default,
                    gap: collapsed ? 0 : 8,
                  }}
                >
                  <Icon
                    size={20}
                    color={isActive ? accent.default : ink[400]}
                    strokeWidth={1.75}
                  />
                  {!collapsed && (
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: isActive ? '600' : '400',
                        color: isActive ? accent.text : ink[500],
                      }}
                    >
                      {item.label}
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      </View>

      {/* ── Main area ──────────────────────────────────────────────────── */}
      <View style={{ flex: 1 }}>
        {/* Topbar */}
        <View
          style={{
            height: components.topbar.height,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 24,
            backgroundColor: surface.page,
            borderBottomWidth: 1,
            borderBottomColor: line.default,
          }}
        >
          <Text style={[type.pageTitle, { fontSize: 24, fontWeight: '700', color: ink[900] }]}>
            {pageTitle}
          </Text>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            {/* ES/EN toggle */}
            <View
              style={{
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 3,
                backgroundColor: surface.card,
                borderWidth: 1,
                borderColor: line.default,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: '600', color: ink[500], letterSpacing: 0.7 }}>
                ES
              </Text>
            </View>

            {/* Account menu */}
            <TouchableOpacity
              onPress={handleLogout}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: accent.wash,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '600', color: accent.text }}>
                  {user?.nombre?.[0] ?? '?'}
                </Text>
              </View>
              {!collapsed && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontSize: 13, fontWeight: '500', color: ink[900] }}>
                    {user?.nombre} {user?.apellido}
                  </Text>
                  <LogOut size={16} color={ink[400]} strokeWidth={1.75} />
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Content */}
        <View style={{ flex: 1 }}>{children}</View>
      </View>
    </View>
  );
}
