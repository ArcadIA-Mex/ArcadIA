import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { PrimaryButton, ProgressBar } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import type { UserRole } from '@/providers/AuthProvider';

const roles: { key: UserRole; emoji: string; title: string; desc: string }[] = [
  { key: 'estudiante', emoji: '🎒', title: 'Estudiante', desc: 'Accede a los 7 agentes de IA y recursos SEP' },
  { key: 'docente', emoji: '📚', title: 'Docente', desc: 'Gestiona clases y monitorea el progreso de tus alumnos' },
  { key: 'director', emoji: '🏫', title: 'Administrador', desc: 'Analítica de toda la escuela en tiempo real' },
];

export default function SignupRole() {
  const router = useRouter();
  const params = useLocalSearchParams<{ name: string; email: string; password: string }>();
  const [role, setRole] = useState<UserRole | null>(null);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Crear cuenta" showBack rightLabel="2 de 3" />
      <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
        <ProgressBar pct={66} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <Text style={[typography.screenTitle, { marginBottom: 20 }]}>¿Cuál es tu rol?</Text>
        <View style={{ gap: 12 }}>
          {roles.map((r) => {
            const active = role === r.key;
            return (
              <TouchableOpacity
                key={r.key}
                onPress={() => setRole(r.key)}
                style={{
                  backgroundColor: active ? colors.accentBg : colors.bgCard,
                  borderWidth: 1.5,
                  borderColor: active ? colors.accent : colors.border,
                  borderRadius: 16,
                  padding: 20,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 16,
                }}
                testID={`role-${r.key}`}
              >
                <Text style={{ fontSize: 36 }}>{r.emoji}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.agentName, { fontSize: 18 }]}>{r.title}</Text>
                  <Text style={[typography.body, { marginTop: 4, fontSize: 13 }]}>{r.desc}</Text>
                </View>
                {active ? <Ionicons name="checkmark-circle" size={24} color={colors.accent} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={{ height: 28 }} />
        <PrimaryButton
          label="Continuar"
          disabled={!role}
          onPress={() =>
            router.push({
              pathname: '/(auth)/signup-school',
              params: { ...params, role: role as string },
            })
          }
          testID="role-continue"
        />
      </ScrollView>
    </View>
  );
}
