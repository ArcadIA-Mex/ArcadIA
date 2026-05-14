import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { PrimaryButton, SecondaryButton, SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { teacher, type ClassActivity, type ClassRow, type StudentStat } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

const AGENT_LABELS: Record<string, string> = {
  explica: 'Explica', resumia: 'Resume', destaca: 'Destaca', planifica: 'Planifica', busca: 'Busca',
};

function timeAgo(ts: number): string {
  const diff = Math.floor(Date.now() / 1000) - ts;
  if (diff < 60) return 'ahora';
  if (diff < 3600) return `${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h`;
  return `${Math.floor(diff / 86400)} d`;
}

export default function ClaseDetail() {
  const { t: lt } = useLang();
  const params = useLocalSearchParams<{ id: string; grade: string; group: string; subject: string }>();
  const router = useRouter();

  const [classInfo, setClassInfo] = useState<ClassRow | null>(null);
  const [students, setStudents] = useState<StudentStat[]>([]);
  const [activity, setActivity] = useState<ClassActivity | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        let grade: number;
        let group: string;
        let subject: string;

        if (params.grade && params.group) {
          grade = Number(params.grade);
          group = decodeURIComponent(params.group);
          subject = params.subject ? decodeURIComponent(params.subject) : '';
          setClassInfo({ id: params.id, grade, group_name: group, subject, student_count: 0, is_active: 1 } as any);
        } else {
          const info = await teacher.classById(params.id);
          setClassInfo(info);
          grade = info.grade;
          group = info.group_name;
          subject = info.subject;
        }

        const [studentsRes, activityRes] = await Promise.all([
          teacher.students(grade, group),
          teacher.classActivity(grade, group),
        ]);
        setStudents(studentsRes);
        setActivity(activityRes);
      } catch {}
      setLoading(false);
    };
    fetchData();
  }, [params.id]);

  const title = classInfo
    ? `${gradeFullSecundariaLine(classInfo.grade, lt)} · ${classInfo.group_name} · ${classInfo.subject}`
    : 'Clase';

  const agentUsage = activity?.agentUsage ?? [];
  const maxCount = Math.max(...agentUsage.map((a) => a.count), 1);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar
        title={title}
        showBack
        onBack={() => router.replace('/(teacher)/clases')}
      />
      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>

          {/* Students list */}
          <SectionHeader title={`Alumnos${students.length > 0 ? ` (${students.length})` : ''}`} />
          {students.length > 0 ? (
            <View style={{ gap: 8, marginBottom: 22 }}>
              {students.map((s) => {
                const initials = `${s.nombre[0] ?? ''}${s.apellido[0] ?? ''}`.toUpperCase();
                const isActive = s.prompts_today > 0;
                return (
                  <TouchableOpacity
                    key={s.id}
                    onPress={() => router.push(`/(teacher)/clases/alumno/${s.id}` as never)}
                    style={{
                      backgroundColor: colors.bgCard,
                      borderRadius: 12,
                      padding: 12,
                      borderWidth: 1,
                      borderColor: isActive ? colors.accent + '55' : colors.border,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                    }}
                  >
                    <View style={{
                      width: 38, height: 38, borderRadius: 19,
                      backgroundColor: isActive ? colors.accentBg : colors.bgCardElevated,
                      alignItems: 'center', justifyContent: 'center',
                      borderWidth: 1,
                      borderColor: isActive ? colors.accent : colors.border,
                    }}>
                      <Text style={{ color: isActive ? colors.accent : colors.textMuted, fontSize: 12, fontWeight: '800' }}>
                        {initials}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.bodyBold, { fontSize: 14 }]}>
                        {s.nombre} {s.apellido}
                      </Text>
                      <Text style={[typography.caption, { fontSize: 11, marginTop: 2 }]}>
                        {s.prompts_today > 0
                          ? `${s.prompts_today} consulta${s.prompts_today !== 1 ? 's' : ''} hoy · ${s.last_activity ? timeAgo(s.last_activity) : ''}`
                          : 'Sin actividad hoy'}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <Text style={[typography.caption, { marginBottom: 22 }]}>Sin alumnos registrados en este grupo.</Text>
          )}

          {/* Agent usage */}
          {agentUsage.length > 0 ? (
            <>
              <SectionHeader title="Prompts por agente" />
              <View style={{ backgroundColor: colors.bgCard, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.border, marginBottom: 22 }}>
                {agentUsage.map((a) => (
                  <View key={a.agent} style={{ marginBottom: 10 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                      <Text style={typography.bodyWhite}>{AGENT_LABELS[a.agent] ?? a.agent}</Text>
                      <Text style={{ color: colors.accent, fontWeight: '800' }}>{a.count}</Text>
                    </View>
                    <View style={{ height: 8, backgroundColor: colors.border, borderRadius: 4, overflow: 'hidden' }}>
                      <View style={{ width: `${(a.count / maxCount) * 100}%`, height: '100%', backgroundColor: colors.accent }} />
                    </View>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {/* Top subjects */}
          {activity?.topSubjects && activity.topSubjects.length > 0 ? (
            <>
              <SectionHeader title="Materias más consultadas" />
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 22 }}>
                {activity.topSubjects.map((s) => (
                  <View
                    key={s.subject}
                    style={{
                      backgroundColor: colors.accentBg,
                      paddingHorizontal: 10, paddingVertical: 4,
                      borderRadius: 999, borderWidth: 1, borderColor: colors.border,
                    }}
                  >
                    <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>
                      {s.subject} ({s.count})
                    </Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {/* Recent prompts — collapsed to just 5 */}
          {activity?.recentPrompts && activity.recentPrompts.length > 0 ? (
            <>
              <SectionHeader title="Últimas consultas" />
              <View style={{ gap: 8, marginBottom: 22 }}>
                {activity.recentPrompts.slice(0, 5).map((p) => {
                  const d = new Date(p.created_at * 1000);
                  const time = `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
                  return (
                    <View
                      key={p.id}
                      style={{
                        backgroundColor: colors.bgCard, padding: 12,
                        borderRadius: 10, borderWidth: 1, borderColor: colors.border,
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                        <Text style={[typography.bodyBold, { fontSize: 13 }]}>{p.nombre} {p.apellido}</Text>
                        <Text style={typography.caption}>{time}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, backgroundColor: colors.accentBg }}>
                          <Text style={{ fontSize: 10, fontWeight: '700', color: colors.accent }}>
                            {AGENT_LABELS[p.agent] ?? p.agent}
                          </Text>
                        </View>
                        {p.subject ? (
                          <Text style={[typography.caption, { fontSize: 11 }]}>{p.subject}</Text>
                        ) : null}
                      </View>
                      <Text style={[typography.caption, { fontSize: 12, lineHeight: 17 }]} numberOfLines={2}>
                        {p.prompt}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </>
          ) : null}

          <PrimaryButton
            label="Sesión en vivo"
            icon="radio-outline"
            onPress={() => {
              const grade = classInfo?.grade ?? Number(params.grade ?? 0);
              const group = encodeURIComponent(classInfo?.group_name ?? (params.group ? decodeURIComponent(params.group) : ''));
              const subject = encodeURIComponent(classInfo?.subject ?? (params.subject ? decodeURIComponent(params.subject) : ''));
              router.push(`/(teacher)/clases/sesion/${params.id}?grade=${grade}&group=${group}&subject=${subject}` as never);
            }}
          />
          <View style={{ height: 8 }} />
          <SecondaryButton label="Exportar resumen del grupo" icon="download-outline" />
        </ScrollView>
      )}
    </View>
  );
}
