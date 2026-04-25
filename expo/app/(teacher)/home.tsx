import React from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProgressBar, SecondaryButton, SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

const GROUPS = [
  { id: 'g1', subject: 'Historia de México', group: '2° B', students: 28, active: 18, doubts: 5, completed: 12, pct: 64 },
  { id: 'g2', subject: 'Historia de México', group: '2° A', students: 30, active: 22, doubts: 3, completed: 19, pct: 73 },
  { id: 'g3', subject: 'Civismo', group: '3° C', students: 26, active: 14, doubts: 8, completed: 9, pct: 54 },
];

const ACTIVITY = [
  { t: 'Isabella envió duda sobre Constitución de 1917', time: '12:05 PM' },
  { t: 'Carlos completó examen de U2 (88/100)', time: '11:42 AM' },
  { t: 'Grupo 2° B usó Resume 12 veces', time: '10:30 AM' },
  { t: 'Ana comenzó plan de estudio para examen', time: '09:14 AM' },
];

export default function TeacherHome() {
  const router = useRouter();
  const { user } = useAuth();
  const last = user?.name?.split(' ').slice(-1)[0] ?? 'Docente';

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={typography.caption}>Bienvenido</Text>
            <Text style={typography.screenTitle}>Prof. {last}</Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/(teacher)/perfil')}>
            <Ionicons name="settings-outline" size={24} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 16, flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          {[
            { l: 'Clases hoy', v: '3' },
            { l: 'Alumnos activos', v: '47' },
            { l: 'Prompts', v: '128' },
            { l: 'Promedio', v: '8.2' },
          ].map((k) => (
            <View key={k.l} style={{ width: '47%', backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}>
              <Text style={[typography.caption]}>{k.l}</Text>
              <Text style={[typography.bodyBold, { fontSize: 22, marginTop: 4 }]}>{k.v}</Text>
            </View>
          ))}
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 22 }}>
          <SectionHeader title="Mis grupos hoy" />
          <View style={{ gap: 12 }}>
            {GROUPS.map((g) => (
              <TouchableOpacity
                key={g.id}
                onPress={() => router.push(`/(teacher)/clases/${g.id}` as never)}
                style={{ backgroundColor: colors.bgCard, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={typography.bodyBold}>{g.subject} · {g.group}</Text>
                  <Text style={typography.caption}>{g.students} alumnos</Text>
                </View>
                <View style={{ height: 10 }} />
                <ProgressBar pct={g.pct} />
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                  <Stat label="Activos" val={g.active} color={colors.accent} />
                  <Stat label="Con dudas" val={g.doubts} color={colors.warning} />
                  <Stat label="Completaron" val={g.completed} color={colors.info} />
                </View>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 22 }}>
          <SectionHeader title="Actividad reciente" />
          <View style={{ backgroundColor: colors.bgCard, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: colors.border, gap: 10 }}>
            {ACTIVITY.map((a, i) => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 8 }} />
                <View style={{ flex: 1 }}>
                  <Text style={[typography.bodyWhite, { fontSize: 13 }]}>{a.t}</Text>
                  <Text style={[typography.caption, { marginTop: 2 }]}>{a.time}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <SecondaryButton label="Crear nueva tarea" icon="add-circle-outline" onPress={() => router.push('/(teacher)/tareas/nueva')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, val, color }: { label: string; val: number; color: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCardElevated, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.border }}>
      <Text style={typography.caption}>{label}</Text>
      <Text style={{ color, fontSize: 16, fontWeight: '800', marginTop: 2 }}>{val}</Text>
    </View>
  );
}
