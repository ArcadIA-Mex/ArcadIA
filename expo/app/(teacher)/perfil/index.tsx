import React from 'react';
import { useRouter } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { SecondaryButton } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

export default function TeacherPerfil() {
  const { user, logout } = useAuth();
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Perfil" />
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <View style={{ alignItems: 'center', paddingVertical: 24 }}>
          <View style={{ width: 90, height: 90, borderRadius: 45, backgroundColor: colors.accentBg, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.accent }}>
            <Text style={{ color: colors.accent, fontSize: 30, fontWeight: '900' }}>
              {(user?.name ?? 'D').split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
            </Text>
          </View>
          <Text style={[typography.agentName, { marginTop: 14 }]}>Prof. {user?.name ?? 'Docente'}</Text>
          <Text style={[typography.caption, { marginTop: 4 }]}>{user?.schoolName ?? 'Escuela'}</Text>
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          {[
            { l: 'Grupos', v: '5' },
            { l: 'Alumnos', v: '156' },
            { l: 'Engagement', v: '92%' },
            { l: 'Rating', v: '9.1' },
          ].map((s) => (
            <View key={s.l} style={{ flex: 1, backgroundColor: colors.bgCard, padding: 12, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: colors.border }}>
              <Text style={[typography.bodyBold, { fontSize: 16 }]}>{s.v}</Text>
              <Text style={[typography.caption, { marginTop: 4 }]}>{s.l}</Text>
            </View>
          ))}
        </View>

        <View style={{ height: 22 }} />
        <SecondaryButton label="Cerrar sesión" icon="log-out-outline" onPress={async () => { await logout(); router.replace('/(auth)/welcome'); }} />
      </ScrollView>
    </View>
  );
}
