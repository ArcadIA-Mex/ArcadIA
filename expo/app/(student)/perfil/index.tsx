import React, { useEffect, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { LangToggle } from '@/components/LangToggle';
import { ProgressBar } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { student, type StudentStats } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';

const BADGES = ['🔥', '📚', '🧠', '🎯', '⭐'];

export default function Perfil() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const [stats, setStats] = useState<StudentStats | null>(null);

  useEffect(() => {
    student.stats().then(setStats).catch(() => {});
  }, []);

  const streak = stats?.streak ?? 0;
  const sessions = stats?.sessions ?? 0;
  const totalPrompts = stats?.totalPrompts ?? 0;

  const STATS = [
    { label: 'Días seguidos', value: `🔥 ${streak}` },
    { label: 'Sesiones', value: String(sessions) },
    { label: 'Consultas', value: String(totalPrompts) },
  ];

  const maxSubjectCount = Math.max(...(stats?.subjects.map((s) => s.count) ?? [1]), 1);
  const SUBJECTS = stats?.subjects.map((s) => ({
    name: s.subject,
    pct: Math.round((s.count / maxSubjectCount) * 100),
  })) ?? [];

  const fullName = user ? `${user.nombre} ${user.apellido}` : 'U';
  const initials = fullName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Perfil" rightIcon="settings-outline" rightAction={() => router.push('/(student)/perfil/configuracion')} />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={{ alignItems: 'center', paddingVertical: 24 }}>
          <View
            style={{
              width: 96,
              height: 96,
              borderRadius: 48,
              backgroundColor: colors.accentBg,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 2,
              borderColor: colors.accent,
            }}
          >
            <Text style={{ color: colors.accent, fontSize: 32, fontWeight: '900' }}>{initials}</Text>
          </View>
          <Text style={[typography.agentName, { marginTop: 14 }]}>{fullName}</Text>
          <Text style={[typography.caption, { marginTop: 4 }]}>
            {user?.level ?? 'Secundaria'} · {user?.grade ?? 2}° grado · {user?.schoolName ?? 'Colegio'}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', paddingHorizontal: 16, gap: 10 }}>
          {STATS.map((s) => (
            <View key={s.label} style={{ flex: 1, backgroundColor: colors.bgCard, padding: 12, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: colors.border }}>
              <Text style={[typography.bodyBold, { fontSize: 16 }]}>{s.value}</Text>
              <Text style={[typography.caption, { marginTop: 4, textAlign: 'center' }]}>{s.label}</Text>
            </View>
          ))}
        </View>

        <View style={{ padding: 16 }}>
          <Text style={[typography.sectionHead]}>Mis materias</Text>
          <View style={{ gap: 12 }}>
            {SUBJECTS.map((s) => (
              <View key={s.name}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                  <Text style={typography.bodyWhite}>{s.name}</Text>
                  <Text style={{ color: colors.accent, fontWeight: '700' }}>{s.pct}%</Text>
                </View>
                <ProgressBar pct={s.pct} />
              </View>
            ))}
          </View>
        </View>

        <View style={{ paddingHorizontal: 16 }}>
          <Text style={[typography.sectionHead]}>Logros</Text>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {BADGES.map((b, i) => (
              <View key={i} style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.bgCard, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }}>
                <Text style={{ fontSize: 26 }}>{b}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={{ padding: 16, marginTop: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, marginBottom: 10 }}>
            <Text style={typography.bodyBold}>Idioma / Language</Text>
            <LangToggle size="md" />
          </View>
          <TouchableOpacity
            onPress={async () => { await logout(); router.replace('/(auth)/welcome'); }}
            style={{
              flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
              height: 52, borderRadius: 12, borderWidth: 1,
              backgroundColor: '#1A0808', borderColor: colors.danger,
            }}
          >
            <Ionicons name="log-out-outline" size={20} color={colors.danger} />
            <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 15 }}>Cerrar sesión</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}
