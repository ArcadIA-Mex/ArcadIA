import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProgressBar, SectionHeader } from '@/components/ui';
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

const KPI_CONFIGS = [
  { borderColor: '#0B9E8A', icon: '📚', bgIcon: '#E6F7F5' },
  { borderColor: '#7C3AED', icon: '👥', bgIcon: '#EDE9FE' },
  { borderColor: '#F59E0B', icon: '💬', bgIcon: '#FEF3C7' },
  { borderColor: '#3B82F6', icon: '🎓', bgIcon: '#DBEAFE' },
];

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

  const kpiData = [
    { l: t('teacher.classesToday'), v: loading ? '…' : String(dashboard?.classCount ?? 0) },
    { l: t('teacher.activeStudents'), v: loading ? '…' : String(dashboard?.activeToday ?? 0) },
    { l: t('teacher.prompts'), v: loading ? '…' : String(dashboard?.promptsToday ?? 0) },
    { l: 'Alumnos totales', v: loading ? '…' : String(dashboard?.studentCount ?? 0) },
  ];

  const activityDotColors = ['#0B9E8A', '#7C3AED', '#F59E0B', '#3B82F6', '#EC4899', '#10B981', '#EF4444', '#6366F1'];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        {/* Header */}
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, backgroundColor: colors.bgCardElevated, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.caption, { fontSize: 12, marginBottom: 2 }]}>Buenos días,</Text>
              <Text style={[typography.screenTitle, { fontSize: 20 }]}>Prof. {last} 👋</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <Text style={{ fontSize: 14 }}>🏫</Text>
                <Text style={[typography.caption, { fontSize: 12 }]}>{user?.schoolName ?? 'Institución educativa'}</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <LangToggle />
              <TouchableOpacity
                onPress={() => router.push('/(teacher)/perfil')}
                style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#E6F7F5', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.accent }}>
                <Text style={{ fontSize: 18 }}>👤</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* KPI cards */}
        <View style={{ paddingHorizontal: 16, marginTop: 16, flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          {kpiData.map((k, i) => {
            const cfg = KPI_CONFIGS[i];
            return (
              <View key={k.l} style={{
                width: '47%',
                backgroundColor: colors.bgCard,
                padding: 14,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: colors.border,
                borderLeftWidth: 4,
                borderLeftColor: cfg.borderColor,
                shadowColor: '#000',
                shadowOpacity: 0.04,
                shadowRadius: 6,
                shadowOffset: { width: 0, height: 2 },
                elevation: 2,
              }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <View style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: cfg.bgIcon, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 16 }}>{cfg.icon}</Text>
                  </View>
                  <Text style={[typography.caption, { flex: 1, fontSize: 11 }]}>{k.l}</Text>
                </View>
                <Text style={{ fontSize: 26, fontWeight: '900', color: cfg.borderColor }}>{k.v}</Text>
              </View>
            );
          })}
        </View>

        {/* Mis grupos */}
        <View style={{ paddingHorizontal: 16, marginTop: 24 }}>
          <SectionHeader title={t('teacher.myGroupsToday')} />
          {loading ? (
            <ActivityIndicator color={colors.accent} style={{ marginTop: 16 }} />
          ) : enrichedClasses.length === 0 ? (
            <View style={{ padding: 16, backgroundColor: colors.bgCardElevated, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: colors.border }}>
              <Text style={{ fontSize: 24, marginBottom: 8 }}>📭</Text>
              <Text style={[typography.caption, { textAlign: 'center' }]}>No tienes clases activas aún.</Text>
            </View>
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
                  style={{
                    backgroundColor: colors.bgCard,
                    padding: 16,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: colors.border,
                    shadowColor: '#000',
                    shadowOpacity: 0.04,
                    shadowRadius: 8,
                    shadowOffset: { width: 0, height: 2 },
                    elevation: 2,
                  }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.bodyBold, { fontSize: 15 }]}>{g.subject}</Text>
                      <Text style={[typography.caption, { marginTop: 2 }]}>{g.grade}° {g.group_name} · {g.student_count} {t('teacher.students')}</Text>
                    </View>
                    <View style={{ backgroundColor: colors.accentBg, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 }}>
                      <Text style={{ fontSize: 12, color: colors.accent, fontWeight: '700' }}>{g.pct}% activo</Text>
                    </View>
                  </View>
                  <ProgressBar pct={g.pct} color={colors.accent} height={7} />
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                    <StatPill label={t('teacher.active')} val={g.active} color={colors.accent} bg={colors.accentBg} />
                    <StatPill label="Prompts hoy" val={g.prompts} color={colors.warning} bg="#FEF3C7" />
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        {/* Recent activity */}
        <View style={{ paddingHorizontal: 16, marginTop: 24 }}>
          <SectionHeader title={t('teacher.recentActivity')} />
          <View style={{
            backgroundColor: colors.bgCard,
            borderRadius: 14,
            padding: 14,
            borderWidth: 1,
            borderColor: colors.border,
            gap: 10,
            shadowColor: '#000',
            shadowOpacity: 0.04,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 2 },
            elevation: 2,
          }}>
            {loading ? (
              <ActivityIndicator color={colors.accent} />
            ) : recentActivity.length === 0 ? (
              <Text style={typography.caption}>Sin actividad reciente.</Text>
            ) : (
              recentActivity.map((a, i) => (
                <View key={a.id ?? i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: activityDotColors[i % activityDotColors.length], marginTop: 6 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.bodyBold, { fontSize: 13 }]}>{formatActivityText(a)}</Text>
                    <Text style={[typography.caption, { marginTop: 2 }]}>{formatTime(a.created_at)}</Text>
                  </View>
                </View>
              ))
            )}
          </View>
        </View>

        {/* New assignment button */}
        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <TouchableOpacity
            onPress={() => router.push('/(teacher)/tareas/nueva')}
            style={{
              backgroundColor: colors.accent,
              borderRadius: 14,
              height: 52,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              shadowColor: colors.accent,
              shadowOpacity: 0.3,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 4 },
              elevation: 4,
            }}
          >
            <Text style={{ fontSize: 20 }}>➕</Text>
            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 15 }}>{t('teacher.createAssignment')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatPill({ label, val, color, bg }: { label: string; val: number; color: string; bg: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: bg, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: color + '33' }}>
      <Text style={[typography.caption, { fontSize: 11 }]}>{label}</Text>
      <Text style={{ color, fontSize: 18, fontWeight: '800', marginTop: 2 }}>{val}</Text>
    </View>
  );
}
