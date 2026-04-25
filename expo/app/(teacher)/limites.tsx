import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { colors, typography } from '@/constants/theme';
import { PrimaryButton, SectionHeader } from '@/components/ui';
import { AGENTS } from '@/constants/catalog';

interface StudentRow {
  id: string;
  name: string;
  initials: string;
  daily: number;
  blocked: boolean;
}

const GROUPS = [
  { id: '1A', label: '1° A' },
  { id: '1B', label: '1° B' },
  { id: '2A', label: '2° A' },
];

const STUDENTS: StudentRow[] = [
  { id: 's1', name: 'Ana López', initials: 'AL', daily: 20, blocked: false },
  { id: 's2', name: 'Juan Martínez', initials: 'JM', daily: 20, blocked: false },
  { id: 's3', name: 'María García', initials: 'MG', daily: 15, blocked: false },
  { id: 's4', name: 'Carlos Ruiz', initials: 'CR', daily: 20, blocked: true },
  { id: 's5', name: 'Sofía Díaz', initials: 'SD', daily: 25, blocked: false },
];

const ALL_BOOKS = [
  'Saberes y Pensamiento Científico',
  'Ética, Naturaleza y Sociedades',
  'Lenguajes',
  'Múltiples Lenguajes',
  'De lo Humano y lo Comunitario',
  'Nuestro Libro de Proyectos',
  'Projects and Readings',
];

export default function LimitesScreen() {
  const [activeGroup, setActiveGroup] = useState<string>('1A');
  const [limitsEnabled, setLimitsEnabled] = useState<boolean>(true);
  const [dailyLimit, setDailyLimit] = useState<number>(20);
  const [weeklyLimit, setWeeklyLimit] = useState<number>(100);
  const [agentEnabled, setAgentEnabled] = useState<Record<string, boolean>>(
    Object.fromEntries(AGENTS.map((a) => [a.key, true])),
  );
  const [searchAllowed, setSearchAllowed] = useState<boolean>(true);
  const [scheduleRestrict, setScheduleRestrict] = useState<boolean>(false);
  const [allowedBooks, setAllowedBooks] = useState<string[]>(ALL_BOOKS);
  const [students, setStudents] = useState<StudentRow[]>(STUDENTS);

  const toggleAgent = (key: string) => {
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    setAgentEnabled((p) => ({ ...p, [key]: !p[key] }));
  };

  const toggleBook = (book: string) => {
    setAllowedBooks((p) => (p.includes(book) ? p.filter((b) => b !== book) : [...p, book]));
  };

  const adjustStudent = (id: string, delta: number) => {
    setStudents((p) => p.map((s) => (s.id === id ? { ...s, daily: Math.max(0, Math.min(100, s.daily + delta)) } : s)));
  };

  const toggleBlocked = (id: string) => {
    setStudents((p) => p.map((s) => (s.id === id ? { ...s, blocked: !s.blocked } : s)));
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
          <Text style={typography.screenTitle}>Límites</Text>
          <Text style={typography.caption}>Control de uso de IA para tu grupo</Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}>
          {GROUPS.map((g) => (
            <TouchableOpacity
              key={g.id}
              onPress={() => setActiveGroup(g.id)}
              style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: activeGroup === g.id ? colors.accent : colors.bgCardElevated, borderWidth: 1, borderColor: activeGroup === g.id ? colors.accent : colors.border }}
            >
              <Text style={{ fontSize: 13, fontWeight: '700', color: activeGroup === g.id ? colors.textInverse : colors.textPrimary }}>{g.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={{ paddingHorizontal: 16 }}>
          <View style={{ padding: 14, borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={typography.bodyBold}>Límites activos</Text>
              <Text style={typography.caption}>Aplican a todos los alumnos del grupo</Text>
            </View>
            <Switch
              value={limitsEnabled}
              onValueChange={setLimitsEnabled}
              trackColor={{ false: colors.border, true: colors.accent }}
              thumbColor={'#fff'}
            />
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 18 }}>
          <SectionHeader title="Límites diarios" />
          <View style={{ gap: 12 }}>
            <Stepper label="Prompts diarios por alumno" value={dailyLimit} onChange={setDailyLimit} max={100} />
            <Stepper label="Búsquedas semanales" value={weeklyLimit} onChange={setWeeklyLimit} max={500} step={10} />
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 18 }}>
          <SectionHeader title="Agentes habilitados" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {AGENTS.map((a) => {
              const on = agentEnabled[a.key];
              return (
                <TouchableOpacity
                  key={a.key}
                  onPress={() => toggleAgent(a.key)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, backgroundColor: on ? a.color + '22' : colors.bgCardElevated, borderWidth: 1, borderColor: on ? a.color + '88' : colors.border }}
                >
                  <Ionicons name={on ? 'checkbox' : 'square-outline'} size={16} color={on ? a.color : colors.textMuted} />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: on ? a.color : colors.textSecondary }}>{a.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 18 }}>
          <View style={{ padding: 14, borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={typography.bodyBold}>Búsqueda Rápida</Text>
              <Text style={typography.caption}>Permite preguntas de texto libre (100 palabras máx)</Text>
            </View>
            <Switch value={searchAllowed} onValueChange={setSearchAllowed} trackColor={{ false: colors.border, true: colors.accent }} thumbColor={'#fff'} />
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 18 }}>
          <SectionHeader title="Libros permitidos" />
          <View style={{ gap: 8 }}>
            {ALL_BOOKS.map((b) => {
              const on = allowedBooks.includes(b);
              return (
                <TouchableOpacity
                  key={b}
                  onPress={() => toggleBook(b)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 10, backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: on ? colors.accent + '55' : colors.border }}
                >
                  <Ionicons name={on ? 'checkbox' : 'square-outline'} size={18} color={on ? colors.accent : colors.textMuted} />
                  <Text style={[typography.body, { flex: 1, color: on ? colors.textPrimary : colors.textSecondary }]}>{b}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 18 }}>
          <View style={{ padding: 14, borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={typography.bodyBold}>Restringir a horario escolar</Text>
                <Text style={typography.caption}>08:00 – 15:00 · Lun a Vie</Text>
              </View>
              <Switch value={scheduleRestrict} onValueChange={setScheduleRestrict} trackColor={{ false: colors.border, true: colors.accent }} thumbColor={'#fff'} />
            </View>
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 18 }}>
          <SectionHeader title="Por alumno" />
          <View style={{ gap: 8 }}>
            {students.map((s) => (
              <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 10, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border }}>
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accentBg, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: colors.accent }}>{s.initials}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={typography.bodyBold} numberOfLines={1}>{s.name}</Text>
                  <Text style={typography.caption}>{s.blocked ? 'Bloqueado temporalmente' : `Diario: ${s.daily}`}</Text>
                </View>
                <TouchableOpacity onPress={() => adjustStudent(s.id, -1)} style={stepBtn}>
                  <Ionicons name="remove" size={16} color={colors.textPrimary} />
                </TouchableOpacity>
                <Text style={{ minWidth: 28, textAlign: 'center', color: colors.textPrimary, fontWeight: '700' }}>{s.daily}</Text>
                <TouchableOpacity onPress={() => adjustStudent(s.id, 1)} style={stepBtn}>
                  <Ionicons name="add" size={16} color={colors.textPrimary} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => toggleBlocked(s.id)} style={{ paddingHorizontal: 8, paddingVertical: 6, borderRadius: 8, backgroundColor: s.blocked ? colors.danger + '22' : colors.bgCardElevated, borderWidth: 1, borderColor: s.blocked ? colors.danger : colors.border }}>
                  <Ionicons name={s.blocked ? 'lock-closed' : 'lock-open'} size={14} color={s.blocked ? colors.danger : colors.textSecondary} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 24 }}>
          <PrimaryButton label="Guardar cambios" icon="checkmark-circle" onPress={() => {
            if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          }} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const stepBtn = {
  width: 28,
  height: 28,
  borderRadius: 8,
  backgroundColor: colors.bgCardElevated,
  borderWidth: 1,
  borderColor: colors.border,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
};

function Stepper({ label, value, onChange, max = 100, step = 1 }: { label: string; value: number; onChange: (v: number) => void; max?: number; step?: number }) {
  return (
    <View style={{ padding: 14, borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <Text style={typography.bodyBold}>{label}</Text>
        <Text style={[typography.bodyBold, { color: colors.accent, fontSize: 18 }]}>{value}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <TouchableOpacity onPress={() => onChange(Math.max(0, value - step))} style={stepBtn}>
          <Ionicons name="remove" size={16} color={colors.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1, height: 4, backgroundColor: colors.border, borderRadius: 2, overflow: 'hidden' }}>
          <View style={{ height: '100%', width: `${(value / max) * 100}%`, backgroundColor: colors.accent }} />
        </View>
        <TouchableOpacity onPress={() => onChange(Math.min(max, value + step))} style={stepBtn}>
          <Ionicons name="add" size={16} color={colors.textPrimary} />
        </TouchableOpacity>
      </View>
    </View>
  );
}
