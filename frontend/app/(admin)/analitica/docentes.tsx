import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { admin, type AdminAnalytics, type TeacherStat } from '@/lib/api';

const AGENT_COLORS: Record<string, string> = {
  explica: '#F59E0B', resumia: '#4ECDC4', destaca: '#FFD700',
  planifica: '#10B981', busca: '#60A5FA',
};

export default function Docentes() {
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [teachers, setTeachers] = useState<TeacherStat[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([admin.analytics(30), admin.teacherStats()])
      .then(([a, t]) => { setAnalytics(a); setTeachers(t); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const agentTotal = analytics?.byAgent.reduce((s, a) => s + a.count, 0) ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Docentes" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={typography.agentName}>Métricas del equipo docente</Text>

        {loading ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 32 }} />
        ) : (
          <>
            {analytics && analytics.byAgent.length > 0 ? (
              <>
                <View style={{ height: 18 }} />
                <SectionHeader title="Uso de agentes IA (últimos 30 días)" />
                <View style={{ backgroundColor: colors.bgCard, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}>
                  <Text style={typography.caption}>Total de consultas</Text>
                  <Text style={[typography.statLG, { marginTop: 6 }]}>{agentTotal}</Text>
                  {agentTotal > 0 ? (
                    <View style={{ flexDirection: 'row', gap: 2, marginTop: 10, height: 18, borderRadius: 6, overflow: 'hidden' }}>
                      {analytics.byAgent.map((a) => (
                        <View
                          key={a.agent}
                          style={{ flex: a.count, backgroundColor: AGENT_COLORS[a.agent] ?? colors.accent }}
                        />
                      ))}
                    </View>
                  ) : null}
                  <View style={{ marginTop: 14, gap: 8 }}>
                    {analytics.byAgent.map((a) => {
                      const pct = agentTotal > 0 ? Math.round((a.count / agentTotal) * 100) : 0;
                      return (
                        <View key={a.agent} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: AGENT_COLORS[a.agent] ?? colors.accent }} />
                          <Text style={[typography.bodyWhite, { flex: 1, fontSize: 13 }]}>{a.agent}</Text>
                          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>{pct}%</Text>
                          <Text style={[typography.caption, { fontSize: 11, minWidth: 40, textAlign: 'right' }]}>{a.count} usos</Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              </>
            ) : null}

            <View style={{ height: 22 }} />
            <SectionHeader title="Equipo docente" />

            {teachers.length === 0 ? (
              <Text style={typography.caption}>No hay docentes registrados aún.</Text>
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {teachers.map((t) => {
                  const engagementPct = t.student_count > 0
                    ? Math.round((t.active_students_30d / t.student_count) * 100)
                    : 0;
                  return (
                    <View
                      key={t.id}
                      style={{
                        width: '47.5%',
                        backgroundColor: colors.bgCard,
                        padding: 14,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: colors.border,
                      }}
                    >
                      <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 14 }}>
                        Prof. {t.apellido}
                      </Text>
                      <Text style={[typography.bodyWhite, { fontSize: 12, marginTop: 4 }]}>
                        {t.class_count} {t.class_count === 1 ? 'clase' : 'clases'} · {t.student_count} alumnos
                      </Text>
                      <Text style={[typography.caption, { marginTop: 4 }]}>
                        {t.prompts_30d} prompts · {engagementPct}% activos
                      </Text>
                      <View style={{ height: 5, marginTop: 8, backgroundColor: colors.border, borderRadius: 3, overflow: 'hidden' }}>
                        <View style={{ height: '100%', width: `${Math.min(engagementPct, 100)}%`, backgroundColor: colors.accent }} />
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
