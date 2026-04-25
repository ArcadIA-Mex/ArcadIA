import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { ProgressBar, SecondaryButton } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

const STATS = [
  { label: 'Días seguidos', value: '🔥 14' },
  { label: 'Sesiones', value: '247' },
  { label: 'Promedio', value: '8.7' },
  { label: 'Recursos', value: '34' },
];

const SUBJECTS = [
  { name: 'Matemáticas', pct: 87 },
  { name: 'Historia', pct: 72 },
  { name: 'Biología', pct: 91 },
  { name: 'Español', pct: 68 },
  { name: 'Geografía', pct: 55 },
];

const BADGES = ['🔥', '📚', '🧠', '🎯', '⭐'];

export default function Perfil() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const initials = (user?.name ?? 'U')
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
          <Text style={[typography.agentName, { marginTop: 14 }]}>{user?.name ?? 'Estudiante'}</Text>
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
          <SecondaryButton label="Descargar reporte de progreso" icon="download-outline" />
          <View style={{ height: 10 }} />
          <SecondaryButton label="Cerrar sesión" icon="log-out-outline" onPress={async () => { await logout(); router.replace('/(auth)/welcome'); }} />
        </View>
      </ScrollView>
    </View>
  );
}
