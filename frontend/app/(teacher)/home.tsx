import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProgressBar, SecondaryButton, SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { teacher, type ClassRow, type MonitorRow, type TeacherDashboard } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useLang } from '@/providers/LanguageProvider';
import { LangToggle } from '@/components/LangToggle';

const AGENT_LABELS: Record<string, string> = {
  explica: 'Explica', resumia: 'Resume', destaca: 'Destaca', planifica: 'Planifica', busca: 'Busca',
};

function formatActivityText(row: MonitorRow): string {
  const agentName = AGENT_LABELS[row.agent] ?? row.agent;
  const subj = row.subject ? ` en ${row.subject}` : '';
  const preview = row.prompt.length > 48 ? row.prompt.slice(0, 48) + '…' : row.prompt;
  return `${row.nombre} usó ${agentName}${subj}: "${preview}"`;
}

function formatTime(ts: number): string {
  const d = new Date(ts * 1000);
  return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
}

export default function TeacherHome() {
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useLang();
  const last = user?.apellido ?? user?.nombre ?? 'Docente';

  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [dashboard, setDashboard] = useState<TeacherDashboard | null>(null);
  const [activity, setActivity] = useState<MonitorRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      teacher.classes(),
      teacher.dashboard(),
      teacher.monitor({ limit: 50 }),
    ])
      .then(([cls, dash, mon]) => {
        setClasses(cls);
        setDashboard(dash);
        setActivity(mon);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const now = Date.now() / 1000;
  const enrichedClasses = classes.map((cls) => {
    const clsActivity = activity.filter(
      (p) => p.grade === cls.grade && p.group_name === cls.group_name,
    );
    const todayActivity = clsActivity.filter((p) => p.created_at > now - 86400);
    const activeSet = new Set(todayActivity.map((p) => p.nombre + p.apellido));
    const active = activeSet.size;
    const prompts = todayActivity.length;
    const pct = cls.student_count > 0 ? Math.round((active / cls.student_count) * 100) : 0;
    return { ...cls, active, prompts, pct };
  });

  const recentActivity = activity.slice(0, 8);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={typography.caption}>{t('teacher.welcome')}</Text>
            <Text style={typography.screenTitle}>{t('teacher.prof')} {last}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <LangToggle />
            <TouchableOpacity onPress={() => router.push('/(teacher)/perfil')}>
              <Ionicons name="settings-outline" size={24} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 16, flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          {[
            { l: t('teacher.classesToday'), v: loading ? '…' : String(dashboard?.classCount ?? 0) },
            { l: t('teacher.activeStudents'), v: loading ? '…' : String(dashboard?.activeToday ?? 0) },
            { l: t('teacher.prompts'), v: loading ? '…' : String(dashboard?.promptsToday ?? 0) },
            { l: 'Alumnos totales', v: loading ? '…' : String(dashboard?.studentCount ?? 0) },
          ].map((k) => (
            <View key={k.l} style={{ width: '47%', backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}>
              <Text style={[typography.caption]}>{k.l}</Text>
              <Text style={[typography.bodyBold, { fontSize: 22, marginTop: 4 }]}>{k.v}</Text>
            </View>
          ))}
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 22 }}>
          <SectionHeader title={t('teacher.myGroupsToday')} />
          {loading ? (
            <ActivityIndicator color={colors.accent} style={{ marginTop: 16 }} />
          ) : enrichedClasses.length === 0 ? (
            <Text style={[typography.caption, { marginTop: 8 }]}>No tienes clases activas aún.</Text>
          ) : (
            <View style={{ gap: 12 }}>
              {enrichedClasses.map((g) => (
                <TouchableOpacity
                  key={g.id}
                  onPress={() =>
                    router.push(
                      `/(teacher)/clases/${g.id}?grade=${g.grade}&group=${encodeURIComponent(g.group_name)}&subject=${encodeURIComponent(g.subject)}` as never,
                    )
                  }
                  style={{ backgroundColor: colors.bgCard, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={typography.bodyBold}>{g.subject} · {g.grade}° {g.group_name}</Text>
                    <Text style={typography.caption}>{g.student_count} {t('teacher.students')}</Text>
                  </View>
                  <View style={{ height: 10 }} />
                  <ProgressBar pct={g.pct} />
                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                    <Stat label={t('teacher.active')} val={g.active} color={colors.accent} />
                    <Stat label="Prompts hoy" val={g.prompts} color={colors.warning} />
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 22 }}>
          <SectionHeader title={t('teacher.recentActivity')} />
          <View style={{ backgroundColor: colors.bgCard, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: colors.border, gap: 10 }}>
            {loading ? (
              <ActivityIndicator color={colors.accent} />
            ) : recentActivity.length === 0 ? (
              <Text style={typography.caption}>Sin actividad reciente.</Text>
            ) : (
              recentActivity.map((a, i) => (
                <View key={a.id ?? i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 8 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.bodyWhite, { fontSize: 13 }]}>{formatActivityText(a)}</Text>
                    <Text style={[typography.caption, { marginTop: 2 }]}>{formatTime(a.created_at)}</Text>
                  </View>
                </View>
              ))
            )}
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <SecondaryButton label={t('teacher.createAssignment')} icon="add-circle-outline" onPress={() => router.push('/(teacher)/tareas/nueva')} />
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
