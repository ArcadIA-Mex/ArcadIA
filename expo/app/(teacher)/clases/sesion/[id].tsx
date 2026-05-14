import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { SectionHeader, StatusDot } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { teacher, type StudentStat, type MonitorRow } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

function timeStr(): string {
  return new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

function timeAgo(ts: number): string {
  const diff = Math.floor(Date.now() / 1000) - ts;
  if (diff < 60) return 'ahora';
  if (diff < 3600) return `${Math.floor(diff / 60)} min`;
  return `${Math.floor(diff / 3600)} h`;
}

const AGENT_LABELS: Record<string, string> = {
  explica: 'Explica', resumia: 'Resume', destaca: 'Destaca', planifica: 'Planifica', busca: 'Busca',
};

export default function Sesion() {
  const { t: lt } = useLang();
  const params = useLocalSearchParams<{ id: string; grade: string; group: string; subject: string }>();
  const [now, setNow] = useState(timeStr());
  const [students, setStudents] = useState<StudentStat[]>([]);
  const [activity, setActivity] = useState<MonitorRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setInterval(() => setNow(timeStr()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!params.grade || !params.group) { setLoading(false); return; }
    const grade = Number(params.grade);
    const group = decodeURIComponent(params.group);
    Promise.all([
      teacher.students(grade, group),
      teacher.monitor({ grade, group, limit: 20 }),
    ])
      .then(([s, m]) => { setStudents(s); setActivity(m); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [params.grade, params.group]);

  const activeStudents = students.filter((s) => s.prompts_today > 0);
  const subject = params.subject ? decodeURIComponent(params.subject) : '';
  const grade = params.grade ?? '';
  const group = params.group ? decodeURIComponent(params.group) : '';
  const title = grade && group
    ? `${gradeFullSecundariaLine(Number(grade), lt)} · ${group}${subject ? ` · ${subject}` : ''}`
    : 'Sesión en vivo';

  const todayStart = Math.floor(new Date().setHours(0, 0, 0, 0) / 1000);
  const todayActivity = activity.filter((p) => p.created_at >= todayStart);
  const totalPromptsToday = todayActivity.length;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar
        title={title}
        showBack
        subtitle={`${students.length} estudiantes · ${now}`}
        rightLabel="Exportar"
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {loading ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 24 }} />
        ) : (
          <>
            {/* Summary stats */}
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginBottom: 18 }}>
              {[
                { l: 'Total alumnos', v: String(students.length) },
                { l: 'Activos hoy', v: String(activeStudents.length) },
                { l: 'Prompts hoy', v: String(totalPromptsToday) },
                { l: 'Hora', v: now },
              ].map((k) => (
                <View key={k.l} style={{ width: '47.5%', backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}>
                  <Text style={typography.caption}>{k.l}</Text>
                  <Text style={[typography.bodyBold, { fontSize: 22, marginTop: 4 }]}>{k.v}</Text>
                </View>
              ))}
            </View>

            {/* Students list */}
            <SectionHeader title="Estudiantes" />
            {students.length === 0 ? (
              <Text style={[typography.caption, { marginBottom: 18 }]}>Sin alumnos registrados en este grupo.</Text>
            ) : (
              <View style={{ backgroundColor: colors.bgCard, borderRadius: 14, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', marginBottom: 22 }}>
                {students.map((s, i) => {
                  const isActive = s.prompts_today > 0;
                  const status = isActive ? 'active' : 'inactive';
                  return (
                    <View
                      key={s.id}
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingVertical: 14,
                        paddingHorizontal: 14,
                        borderBottomWidth: i < students.length - 1 ? 1 : 0,
                        borderBottomColor: colors.border,
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <StatusDot status={status} />
                        <Text style={typography.bodyWhite}>{s.apellido}, {s.nombre}</Text>
                      </View>
                      <Text style={{
                        color: isActive ? colors.accent : colors.textMuted,
                        fontSize: 12, fontWeight: '700',
                      }}>
                        {isActive
                          ? `${s.prompts_today} prompt${s.prompts_today !== 1 ? 's' : ''} · ${s.last_activity ? timeAgo(s.last_activity) : ''}`
                          : 'Sin actividad'}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Live activity */}
            {activity.length > 0 ? (
              <>
                <SectionHeader title="Actividad reciente" />
                <View style={{ backgroundColor: colors.bgCard, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: colors.border, gap: 6 }}>
                  {activity.slice(0, 8).map((p, i) => {
                    const d = new Date(p.created_at * 1000);
                    const t = `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
                    const agent = AGENT_LABELS[p.agent] ?? p.agent;
                    return (
                      <Text key={p.id ?? i} style={{ color: colors.textSecondary, fontSize: 12, fontFamily: 'monospace' }}>
                        [{t}] {p.nombre} → {agent}{p.subject ? ` · ${p.subject}` : ''}
                      </Text>
                    );
                  })}
                </View>
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}
