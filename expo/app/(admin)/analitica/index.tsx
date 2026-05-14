import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { ErrorCard, SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { admin, type AdminAnalytics } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

const AGENT_LABELS: Record<string, string> = {
  explica: 'Explica', resumia: 'ResumIA', destaca: 'Destaca', planifica: 'Planifica', busca: 'Busca',
};

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCard, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14 }}>
      <Text style={[typography.caption, { marginBottom: 4 }]}>{label}</Text>
      <Text style={{ fontSize: 26, fontWeight: '900', color: colors.textPrimary }}>{value}</Text>
      {sub ? <Text style={[typography.caption, { marginTop: 2 }]}>{sub}</Text> : null}
    </View>
  );
}

export default function Analitica() {
  const { t } = useLang();
  const [data, setData] = useState<AdminAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    admin.analytics(30)
      .then(setData)
      .catch((e) => setError(e.message ?? 'Error al cargar analítica'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <TopBar title="Analítica de escuela" showBack />
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      </View>
    );
  }

  const totalRagChunks = data?.ragStatus.reduce((a, r) => a + r.chunks, 0) ?? 0;
  const totalRagSubjects = data?.ragStatus.reduce((a, r) => a + r.subjects, 0) ?? 0;
  const topAgent = data?.byAgent[0];
  const adoptionPct = data && data.totals.total_students > 0
    ? Math.round((data.totals.active_users / data.totals.total_students) * 100)
    : 0;
  const avgPromptsPerActive = data && data.totals.active_users > 0
    ? Math.round(data.totals.total_prompts / data.totals.active_users)
    : 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Analítica de escuela" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {error ? <View style={{ marginBottom: 16 }}><ErrorCard message={error} /></View> : null}

        {data ? (
          <>
            <SectionHeader title={`Resumen · últimos ${data.days} días`} />
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
              <StatCard label="Alumnos registrados" value={data.totals.total_students} />
              <StatCard label="Docentes" value={data.totals.total_teachers} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 22 }}>
              <StatCard label="Consultas IA" value={data.totals.total_prompts} />
              <StatCard
                label="Usuarios activos"
                value={data.totals.active_users}
                sub={data.totals.total_students > 0 ? `${adoptionPct}% del total` : undefined}
              />
            </View>

            <SectionHeader title="Uso por agente IA" />
            <View style={{ backgroundColor: colors.bgCard, borderRadius: 14, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', marginBottom: 22 }}>
              {data.byAgent.length === 0 ? (
                <Text style={[typography.caption, { padding: 16, textAlign: 'center' }]}>Sin consultas registradas aún</Text>
              ) : (() => {
                const maxCount = Math.max(...data.byAgent.map((a) => a.count));
                return data.byAgent.map((a, i) => (
                  <View key={a.agent} style={{ padding: 14, borderBottomWidth: i < data.byAgent.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                      <Text style={typography.bodyBold}>{AGENT_LABELS[a.agent] ?? a.agent}</Text>
                      <Text style={{ fontWeight: '700', color: colors.textSecondary, fontSize: 13 }}>
                        {a.count} consultas
                      </Text>
                    </View>
                    <View style={{ height: 5, backgroundColor: colors.border, borderRadius: 3, overflow: 'hidden' }}>
                      <View style={{ width: `${maxCount > 0 ? (a.count / maxCount) * 100 : 0}%`, height: '100%', backgroundColor: colors.accent, borderRadius: 3 }} />
                    </View>
                  </View>
                ));
              })()}
            </View>

            <SectionHeader title="Actividad por grado" />
            <View style={{ gap: 8, marginBottom: 22 }}>
              {data.byGrade.length === 0 ? (
                <Text style={[typography.caption, { textAlign: 'center' }]}>Sin actividad registrada</Text>
              ) : [...data.byGrade].sort((a, b) => b.prompts - a.prompts).map((g) => (
                <View key={g.grade} style={{ backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View>
                    <Text style={typography.bodyBold}>{gradeFullSecundariaLine(g.grade, t)}</Text>
                    <Text style={typography.caption}>{g.active_students} alumno{g.active_students !== 1 ? 's' : ''} activo{g.active_students !== 1 ? 's' : ''}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ color: colors.accent, fontWeight: '900', fontSize: 20 }}>{g.prompts}</Text>
                    <Text style={typography.caption}>consultas</Text>
                  </View>
                </View>
              ))}
            </View>

            {data.topGroups.length > 0 && (
              <>
                <SectionHeader title="Grupos más activos" />
                <View style={{ gap: 8, marginBottom: 22 }}>
                  {data.topGroups.slice(0, 5).map((g, i) => (
                    <View key={`${g.grade}-${g.group_name}`} style={{ backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <Text style={{ fontSize: 18, fontWeight: '900', color: i === 0 ? colors.accent : colors.textMuted, width: 28 }}>
                          #{i + 1}
                        </Text>
                        <View>
                          <Text style={typography.bodyBold}>{g.group_name}</Text>
                          <Text style={typography.caption}>{gradeFullSecundariaLine(g.grade, t)} · {g.active_students} activos</Text>
                        </View>
                      </View>
                      <Text style={typography.caption}>{g.prompts} consultas</Text>
                    </View>
                  ))}
                </View>
              </>
            )}

            <SectionHeader title="Base de conocimiento SEP" />
            <View style={{ gap: 8, marginBottom: 22 }}>
              {data.ragStatus.length === 0 ? (
                <View style={{ backgroundColor: colors.bgCard, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}>
                  <Text style={[typography.caption, { textAlign: 'center' }]}>
                    Sin libros cargados. Ejecuta el script de ingesta de PDFs para indexar los libros de texto.
                  </Text>
                </View>
              ) : data.ragStatus.map((r) => (
                <View key={r.grade} style={{ backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View>
                    <Text style={typography.bodyBold}>{gradeFullSecundariaLine(r.grade, t)}</Text>
                    <Text style={typography.caption}>{r.subjects} libro{r.subjects !== 1 ? 's' : ''} indexado{r.subjects !== 1 ? 's' : ''}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 16 }}>{r.chunks.toLocaleString()}</Text>
                    <Text style={typography.caption}>fragmentos</Text>
                  </View>
                </View>
              ))}
            </View>

            {data.totals.total_prompts > 0 || totalRagChunks > 0 ? (
              <>
                <SectionHeader title="Indicadores clave" />
                <View style={{ backgroundColor: colors.bgCard, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 14, marginBottom: 16 }}>
                  {data.totals.total_students > 0 && (
                    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                      <Text style={{ fontSize: 20 }}>📊</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={typography.bodyBold}>Adopción de la plataforma</Text>
                        <Text style={[typography.caption, { lineHeight: 18, marginTop: 2 }]}>
                          {adoptionPct}% de los alumnos registrados han usado ArcadIA en los últimos {data.days} días
                          {adoptionPct < 30 ? ' — considera promover el uso en clase.' : adoptionPct >= 70 ? ' — adopción alta.' : '.'}
                        </Text>
                      </View>
                    </View>
                  )}
                  {topAgent && (
                    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                      <Text style={{ fontSize: 20 }}>🤖</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={typography.bodyBold}>Agente más solicitado</Text>
                        <Text style={[typography.caption, { lineHeight: 18, marginTop: 2 }]}>
                          {AGENT_LABELS[topAgent.agent] ?? topAgent.agent} con {topAgent.count} consultas — los alumnos prefieren {topAgent.agent === 'explica' ? 'entender conceptos paso a paso' : topAgent.agent === 'resumia' ? 'obtener resúmenes concretos' : topAgent.agent === 'busca' ? 'búsqueda rápida durante clase' : topAgent.agent === 'destaca' ? 'repasar lo esencial' : 'planificar su estudio'}.
                        </Text>
                      </View>
                    </View>
                  )}
                  {avgPromptsPerActive > 0 && (
                    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                      <Text style={{ fontSize: 20 }}>💬</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={typography.bodyBold}>Intensidad de uso</Text>
                        <Text style={[typography.caption, { lineHeight: 18, marginTop: 2 }]}>
                          {avgPromptsPerActive} consultas por alumno activo en los últimos {data.days} días
                          {avgPromptsPerActive < 5 ? ' — uso ocasional.' : avgPromptsPerActive >= 20 ? ' — uso intensivo.' : ' — uso regular.'}
                        </Text>
                      </View>
                    </View>
                  )}
                  {totalRagChunks > 0 && (
                    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                      <Text style={{ fontSize: 20 }}>📚</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={typography.bodyBold}>Cobertura de libros SEP</Text>
                        <Text style={[typography.caption, { lineHeight: 18, marginTop: 2 }]}>
                          {totalRagChunks.toLocaleString()} fragmentos indexados de {totalRagSubjects} libro{totalRagSubjects !== 1 ? 's' : ''} de texto — el sistema de búsqueda semántica está activo.
                        </Text>
                      </View>
                    </View>
                  )}
                </View>
              </>
            ) : null}
          </>
        ) : !error ? (
          <Text style={[typography.caption, { textAlign: 'center', marginTop: 40 }]}>Sin datos disponibles</Text>
        ) : null}

        <Text style={[typography.caption, { marginTop: 8, textAlign: 'center' }]}>
          Datos agregados y anónimos · uso pedagógico
        </Text>
      </ScrollView>
    </View>
  );
}
