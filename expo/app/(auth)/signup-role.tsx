import { useLocalSearchParams, useRouter } from 'expo-router';
import { Backpack, BookOpen, Building, Check, ChevronLeft } from 'lucide-react-native';
import React, { useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { ProgressBar } from '@/components/ui';
import { surface, ink, line, accent, type } from '@/constants/theme';
import type { UserRole } from '@/providers/AuthProvider';

const roles: { key: UserRole; Icon: React.ElementType; title: string; desc: string }[] = [
  { key: 'estudiante', Icon: Backpack, title: 'Estudiante', desc: 'Accede a los agentes de IA y recursos SEP' },
  { key: 'docente', Icon: BookOpen, title: 'Docente', desc: 'Gestiona clases y monitorea el progreso de tus alumnos' },
  { key: 'admin', Icon: Building, title: 'Administrador', desc: 'Analítica de toda la escuela en tiempo real' },
];

export default function SignupRole() {
  const router = useRouter();
  const params = useLocalSearchParams<{ name: string; email: string; password: string }>();
  const [role, setRole] = useState<UserRole | null>(null);

  return (
    <View style={{ flex: 1, backgroundColor: surface.page }}>
      {/* Header */}
      <View style={{
        height: 56,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 24,
        borderBottomWidth: 1,
        borderBottomColor: line.default,
      }}>
        <TouchableOpacity onPress={() => router.back()} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <ChevronLeft size={16} color={ink[500]} strokeWidth={1.75} />
          <Text style={{ fontSize: 14, color: ink[500] }}>Atrás</Text>
        </TouchableOpacity>
        <Text style={{ fontSize: 16, fontWeight: '700', color: ink[900] }}>
          Arcad<Text style={{ color: accent.default }}>IA</Text>
        </Text>
        <Text style={{ fontSize: 13, color: ink[300] }}>2 de 3</Text>
      </View>

      <View style={{ paddingHorizontal: 24, paddingTop: 12 }}>
        <ProgressBar pct={66} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 24, maxWidth: 500, width: '100%', alignSelf: 'center' }}>
        <Text style={[type.pageTitle, { marginBottom: 20 }]}>¿Cuál es tu rol?</Text>
        <View style={{ gap: 12 }}>
          {roles.map(({ key, Icon, title, desc }) => {
            const active = role === key;
            return (
              <TouchableOpacity
                key={key}
                onPress={() => setRole(key)}
                style={{
                  backgroundColor: active ? accent.wash : surface.card,
                  borderWidth: 1,
                  borderColor: active ? accent.default : line.default,
                  borderRadius: 6,
                  padding: 20,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 16,
                }}
                testID={`role-${key}`}
              >
                <View style={{
                  width: 40, height: 40, borderRadius: 6,
                  backgroundColor: active ? accent.wash : surface.raised,
                  alignItems: 'center', justifyContent: 'center',
                }}>
                  <Icon size={20} color={active ? accent.default : ink[400]} strokeWidth={1.75} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 16, fontWeight: '600', color: ink[900] }}>{title}</Text>
                  <Text style={{ fontSize: 14, color: ink[500], marginTop: 2 }}>{desc}</Text>
                </View>
                {active ? <Check size={20} color={accent.default} strokeWidth={2} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={{ height: 28 }} />
        <TouchableOpacity
          onPress={() =>
            router.push({
              pathname: '/(auth)/signup-school',
              params: { ...params, role: role as string },
            })
          }
          disabled={!role}
          style={{
            backgroundColor: accent.default,
            borderRadius: 6,
            height: 34,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: !role ? 0.5 : 1,
          }}
          testID="role-continue"
        >
          <Text style={{ color: '#ffffff', fontWeight: '600', fontSize: 14 }}>Continuar</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}
