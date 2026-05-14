import React from 'react';
import { useRouter } from 'expo-router';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { LogOut } from 'lucide-react-native';
import { TopBar } from '@/components/TopBar';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

export default function DirectorPerfil() {
  const { user, logout } = useAuth();
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Perfil" />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 16 }}>
        <View style={{ alignItems: 'center', paddingVertical: 24 }}>
          <View style={{ width: 90, height: 90, borderRadius: 45, backgroundColor: colors.accentBg, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.accent }}>
            <Text style={{ color: colors.accent, fontSize: 30, fontWeight: '900' }}>
              {`${user?.nombre ?? 'D'} ${user?.apellido ?? ''}`.trim().split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
            </Text>
          </View>
          <Text style={[typography.agentName, { marginTop: 14 }]}>Dir. {user ? `${user.nombre} ${user.apellido}` : 'Director'}</Text>
          <Text style={[typography.caption, { marginTop: 4 }]}>{user?.schoolName ?? 'Colegio'}</Text>
        </View>

        {/* Logout — compact pill, centered (matches student profile) */}
        <View style={{ paddingHorizontal: 16, paddingVertical: 20, alignItems: 'center' }}>
          <TouchableOpacity
            onPress={async () => { await logout(); router.replace('/(auth)/welcome'); }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              paddingVertical: 10,
              paddingHorizontal: 20,
              borderRadius: 999,
              borderWidth: 1.5,
              backgroundColor: '#FEF2F2',
              borderColor: colors.danger,
            }}
          >
            <LogOut size={18} color={colors.danger} strokeWidth={2} />
            <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 13 }}>Cerrar sesión</Text>
          </TouchableOpacity>
        </View>
        </View>{/* end content column */}
      </ScrollView>
    </View>
  );
}
