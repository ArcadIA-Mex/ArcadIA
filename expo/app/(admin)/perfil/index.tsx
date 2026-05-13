import React from 'react';
import { useRouter } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { SecondaryButton } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

export default function DirectorPerfil() {
  const { user, logout } = useAuth();
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Perfil" />
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <View style={{ alignItems: 'center', paddingVertical: 24 }}>
          <View style={{ width: 90, height: 90, borderRadius: 45, backgroundColor: colors.accentBg, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.accent }}>
            <Text style={{ color: colors.accent, fontSize: 30, fontWeight: '900' }}>
              {`${user?.nombre ?? 'D'} ${user?.apellido ?? ''}`.trim().split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
            </Text>
          </View>
          <Text style={[typography.agentName, { marginTop: 14 }]}>Dir. {user ? `${user.nombre} ${user.apellido}` : 'Director'}</Text>
          <Text style={[typography.caption, { marginTop: 4 }]}>{user?.schoolName ?? 'Colegio'}</Text>
        </View>

        <View style={{ alignItems: 'center', paddingTop: 8, paddingBottom: 24 }}>
          <SecondaryButton
            label="Cerrar sesión"
            icon="log-out-outline"
            onPress={async () => { await logout(); router.replace('/(auth)/welcome'); }}
            style={{ width: 260, maxWidth: '90%' }}
          />
        </View>
      </ScrollView>
    </View>
  );
}
