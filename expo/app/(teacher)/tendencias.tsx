import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, RefreshControl, ScrollView,
  Text, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertTriangle, BookOpen, CheckCircle, ChevronDown, ChevronUp,
  Info, RefreshCw, User, UserX,
} from 'lucide-react-native';
import { colors, typography } from '@/constants/theme';
import { teacher, type PedagogyData, type TrendsData, type ClassRow } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

// ─── Color palette for the 4 sections ─────────────────────────────────────────

const C = {
  teal:    { border: colors.accent, bg: colors.accentBg, text: colors.accent, label: 'Positivo' },
  neutral: { border: colors.border, bg: colors.bgCardElevated, text: colors.textSecondary, label: 'Dato' },
} as const;

// ─── Small helpers ─────────────────────────────────────────────────────────────

function timeAgo(ts: number) {
  const d = Math.floor(Date.now() / 1000) - ts;
  if (d < 60) return 'ahora';
  if (d < 3600) return `${Math.floor(d / 60)}m`;
  if (d < 86400) return `${Math.floor(d / 3600)}h`;
  return `${Math.floor(d / 86400)}d`;
}

function SectionLabel({ title, sub }: { title: string; sub?: string }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={[typography.captionBold, { fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase' }]}>
        {title}
      </Text>
      {sub ? <Text style={[typography.caption, { fontSize: 11, marginTop: 2 }]}>{sub}</Text> : null}
    </View>
  );
}

function InsightCard({
  color, icon, title, body, action, compact = false,
}: {
  color: typeof C[keyof typeof C];
  icon: React.ReactNode;
  title: string;
  body: string;
  action?: string;
  compact?: boolean;
}) {
  return (
    <View style={{
      backgroundColor: color.bg,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: color.border,
      borderLeftWidth: 3,
      padding: compact ? 10 : 14,
      gap: compact ? 4 : 6,
      flex: compact ? 1 : undefined,
    }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 5 }}>
        {icon}
        <Text style={{ fontSize: compact ? 11 : 13, fontWeight: '800', color: color.text, flex: 1, lineHeight: compact ? 15 : 18 }} numberOfLines={compact ? 3 : undefined}>{title}</Text>
      </View>
      <Text style={{ fontSize: compact ? 11 : 13, color: colors.textSecondary, lineHeight: compact ? 15 : 19 }} numberOfLines={compact ? 4 : undefined}>{body}</Text>
      {action ? (
        compact ? (
          <Text style={{ fontSize: 10, color: color.text, fontWeight: '600', lineHeight: 14 }} numberOfLines={2}>→ {action}</Text>
        ) : (
          <View style={{ flexDirection: 'row', gap: 6, backgroundColor: 'rgba(0,0,0,0.04)', borderRadius: 8, padding: 8, marginTop: 2 }}>
            <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 1 }}>→</Text>
            <Text style={{ fontSize: 12, color: colors.textPrimary, fontWeight: '600', flex: 1, lineHeight: 17 }}>{action}</Text>
          </View>
        )
      ) : null}
    </View>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

const DAYS_OPTIONS = [7, 14, 30] as const;

export default function Tendencias() {
  const { t: lt } = useLang();
  const [days, setDays] = useState<7 | 14 | 30>(7);
  const [selectedGrade, setSelectedGrade] = useState<number | undefined>();
  const [selectedGroup, setSelectedGroup] = useState<string | undefined>();

  const [pedagogy, setPedagogy] = useState<PedagogyData | null>(null);
  const [trends, setTrends] = useState<TrendsData | null>(null);
  const [classes, setClasses] = useState<ClassRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeMsg, setAnalyzeMsg] = useState<string | null>(null);
  const [statsExpanded, setStatsExpanded] = useState(false);

  const availableGrades = [...new Set(classes.map((c) => c.grade))].sort();
  const groupsForGrade = selectedGrade
    ? [...new Set(classes.filter((c) => c.grade === selectedGrade).map((c) => c.group_name))].sort()
    : [];

  const load = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const params = { grade: selectedGrade, group: selectedGroup, days };
      const [pd, td, cls] = await Promise.all([
        teacher.pedagogy(params),
        teacher.trends({ grade: selectedGrade, days }),
        classes.length === 0 ? teacher.classes() : Promise.resolve(classes),
      ]);
      setPedagogy(pd);
      setTrends(td);
      if (classes.length === 0) setClasses(cls);
    } catch {}
    setLoading(false);
    setRefreshing(false);
  };

  const runAnalysis = async () => {
    setAnalyzing(true);
    setAnalyzeMsg(null);
    try {
      const result = await teacher.refreshPedagogy({ grade: selectedGrade, group: selectedGroup, days });
      if (result.message) {
        setAnalyzeMsg(result.message);
      } else {
        const pd = await teacher.pedagogy({ grade: selectedGrade, group: selectedGroup, days });
        setPedagogy(pd);
      }
    } catch {
      setAnalyzeMsg('Error al generar análisis. Verifica la conexión.');
    }
    setAnalyzing(false);
  };

  useEffect(() => { load(); }, [days, selectedGrade, selectedGroup]);

  const analysis = pedagogy?.analysis;
  const clusters = analysis?.concept_clusters ?? [];
  const prereqs = analysis?.prereq_gaps ?? [];
  const atRisk = pedagogy?.at_risk ?? [];
  const gaps = pedagogy?.coverage_gaps ?? [];
  const totalPrompts = trends?.agentStats.reduce((s, r) => s + r.count, 0) ?? 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.accent} />}
      >
        {/* ── Header ── */}
        <View style={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 4 }}>
          <Text style={[typography.screenTitle, { marginBottom: 2 }]}>Tendencias</Text>
          <Text style={[typography.caption, { marginBottom: 14 }]}>
            {totalPrompts} consultas · últimos {days} días
          </Text>

          {/* Day range pills */}
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
            {DAYS_OPTIONS.map((d) => {
              const active = days === d;
              return (
                <TouchableOpacity key={d} onPress={() => setDays(d)}
                  style={{ paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8, backgroundColor: active ? colors.accent : colors.bgCardElevated, borderWidth: 1, borderColor: active ? colors.accent : colors.border }}>
                  <Text style={{ color: active ? '#fff' : colors.textSecondary, fontWeight: '700', fontSize: 13 }}>{d}d</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Grade filter */}
          {availableGrades.length > 1 && (
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
              <TouchableOpacity onPress={() => { setSelectedGrade(undefined); setSelectedGroup(undefined); }}
                style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8, backgroundColor: !selectedGrade ? colors.accentBg : colors.bgCardElevated, borderWidth: 1, borderColor: !selectedGrade ? colors.accent : colors.border }}>
                <Text style={{ color: !selectedGrade ? colors.accent : colors.textSecondary, fontWeight: '700', fontSize: 13 }}>Todos</Text>
              </TouchableOpacity>
              {availableGrades.map((g) => (
                <TouchableOpacity key={g} onPress={() => { setSelectedGrade(g); setSelectedGroup(undefined); }}
                  style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, backgroundColor: selectedGrade === g ? colors.accentBg : colors.bgCardElevated, borderWidth: 1, borderColor: selectedGrade === g ? colors.accent : colors.border, maxWidth: 200 }}>
                  <Text style={{ color: selectedGrade === g ? colors.accent : colors.textSecondary, fontWeight: '700', fontSize: 10 }} numberOfLines={3}>
                    {gradeFullSecundariaLine(g, lt)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Group filter (shown when grade is selected and has multiple groups) */}
          {groupsForGrade.length > 1 && (
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
              <TouchableOpacity onPress={() => setSelectedGroup(undefined)}
                style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: !selectedGroup ? colors.accentBg : colors.bgCardElevated, borderWidth: 1, borderColor: !selectedGroup ? colors.accent : colors.border }}>
                <Text style={{ color: !selectedGroup ? colors.accent : colors.textSecondary, fontWeight: '700', fontSize: 12 }}>Todos los grupos</Text>
              </TouchableOpacity>
              {groupsForGrade.map((g) => (
                <TouchableOpacity key={g} onPress={() => setSelectedGroup(g)}
                  style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: selectedGroup === g ? colors.accentBg : colors.bgCardElevated, borderWidth: 1, borderColor: selectedGroup === g ? colors.accent : colors.border }}>
                  <Text style={{ color: selectedGroup === g ? colors.accent : colors.textSecondary, fontWeight: '700', fontSize: 12 }}>Grupo {g}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        {loading ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 60 }} />
        ) : (
          <View style={{ paddingHorizontal: 20, paddingTop: 12, gap: 24 }}>

            {/* ── 1. Señales pedagógicas ─────────────────────────────────────────── */}
            <View>
              <SectionLabel
                title="¿Qué no entendieron esta semana?"
                sub="Conceptos con mayor confusión detectada en las consultas"
              />

              {/* Analysis status banner */}
              {pedagogy?.analysis_pending && !analysis && (
                <View style={{ backgroundColor: colors.bgCardElevated, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Info size={16} color={colors.textMuted} strokeWidth={2} />
                  <Text style={[typography.caption, { flex: 1, fontSize: 12 }]}>
                    Todavía no hay análisis IA para este período. Toca "Generar análisis" para detectar patrones de confusión.
                  </Text>
                </View>
              )}

              {analysis && (pedagogy?.analysis_age_hours ?? 0) > 0 && (
                <Text style={[typography.caption, { fontSize: 11, marginBottom: 8, color: colors.textMuted }]}>
                  Análisis generado hace {pedagogy?.analysis_age_hours}h
                  {pedagogy?.analysis_pending ? ' · desactualizado' : ''}
                </Text>
              )}

              {/* All cards in one row */}
              {(clusters.length > 0 || prereqs.length > 0) ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {clusters.map((cl, i) => (
                    <InsightCard
                      key={i}
                      compact
                      color={C.neutral}
                      icon={<AlertTriangle size={12} color={colors.textMuted} strokeWidth={2} />}
                      title={`${cl.concept} · ${cl.student_count}a, ${cl.prompt_count}c`}
                      body={cl.confusion}
                      action={cl.suggestion}
                    />
                  ))}
                  {prereqs.map((p, i) => (
                    <InsightCard
                      key={`prereq-${i}`}
                      compact
                      color={C.neutral}
                      icon={<AlertTriangle size={12} color={colors.textMuted} strokeWidth={2} />}
                      title={`Vacío: "${p.missing_concept}" bloquea "${p.needed_for}"`}
                      body={`${p.student_count} alumnos. Ejemplo: "${p.example}"`}
                      action={`Repasa "${p.missing_concept}" antes de continuar.`}
                    />
                  ))}
                </View>
              ) : analysis ? (
                <View style={{ backgroundColor: colors.bgCardElevated, borderRadius: 10, borderWidth: 1, borderColor: colors.border, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <CheckCircle size={14} color={colors.accent} strokeWidth={2} />
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.bodyBold, { fontSize: 12, color: colors.accent }]}>Sin confusiones detectadas</Text>
                    <Text style={[typography.caption, { fontSize: 11, marginTop: 2 }]}>No se encontraron patrones de confusión en este período.</Text>
                  </View>
                </View>
              ) : null}

              {/* Generate / Refresh analysis button */}
              <TouchableOpacity
                onPress={runAnalysis}
                disabled={analyzing}
                style={{
                  marginTop: 10,
                  flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
                  height: 40, borderRadius: 10,
                  backgroundColor: analysis ? colors.bgCardElevated : colors.accent,
                  borderWidth: 1, borderColor: analysis ? colors.border : colors.accent,
                }}
              >
                {analyzing
                  ? <ActivityIndicator size="small" color={analysis ? colors.textMuted : '#fff'} />
                  : <RefreshCw size={14} color={analysis ? colors.textMuted : '#fff'} strokeWidth={2} />}
                <Text style={{ fontSize: 13, fontWeight: '700', color: analysis ? colors.textMuted : '#fff' }}>
                  {analyzing ? 'Analizando…' : analysis ? 'Actualizar análisis IA' : 'Generar análisis IA'}
                </Text>
              </TouchableOpacity>
              {analyzeMsg ? (
                <Text style={[typography.caption, { fontSize: 11, marginTop: 6, textAlign: 'center', color: colors.textMuted }]}>
                  {analyzeMsg}
                </Text>
              ) : null}
            </View>

            {/* ── 2. Para abrir el lunes ─────────────────────────────────────────── */}
            {analysis?.monday_opener ? (
              <View>
                <SectionLabel
                  title="¿Con qué abrir el lunes?"
                  sub="Sugerencia basada en las dudas de esta semana"
                />
                <View style={{
                  backgroundColor: C.teal.bg, borderRadius: 10,
                  borderWidth: 1, borderColor: C.teal.border, borderLeftWidth: 3,
                  padding: 12,
                }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 6 }}>
                    <BookOpen size={13} color={C.teal.text} strokeWidth={2} />
                    <Text style={{ fontSize: 11, fontWeight: '700', color: C.teal.text }}>Apertura sugerida</Text>
                  </View>
                  <Text style={{ fontSize: 13, color: colors.textPrimary, lineHeight: 19, fontStyle: 'italic' }}>
                    "{analysis.monday_opener}"
                  </Text>
                </View>

                {/* Top keywords as compact chips */}
                {(trends?.keywords.length ?? 0) > 0 && (
                  <View style={{ marginTop: 8 }}>
                    <Text style={[typography.caption, { fontSize: 10, marginBottom: 6 }]}>Temas más consultados</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {trends!.keywords.slice(0, 8).map((k, i) => (
                        <View key={k.word} style={{
                          paddingHorizontal: 10, paddingVertical: 5,
                          borderRadius: 20,
                          backgroundColor: i < 3 ? colors.accentBg : colors.bgCardElevated,
                          borderWidth: 1, borderColor: i < 3 ? colors.accent : colors.border,
                          flexDirection: 'row', alignItems: 'center', gap: 4,
                        }}>
                          <Text style={{ fontSize: 11, color: i < 3 ? colors.accent : colors.textSecondary, fontWeight: i < 3 ? '700' : '500' }}>
                            {k.word}
                          </Text>
                          <Text style={{ fontSize: 10, color: colors.textMuted }}>·{k.count}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}
              </View>
            ) : null}

            {/* ── 3. Alumnos a revisar ───────────────────────────────────────────── */}
            <View>
              <SectionLabel
                title="¿A quién revisar individualmente?"
                sub="Alumnos que necesitan atención directa del docente"
              />
              {atRisk.length === 0 ? (
                <View style={{ backgroundColor: colors.bgCardElevated, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <CheckCircle size={14} color={colors.accent} strokeWidth={2} />
                    <Text style={[typography.bodyBold, { fontSize: 13, color: colors.accent }]}>Sin alertas individuales</Text>
                  </View>
                  <Text style={[typography.caption, { marginTop: 6, fontSize: 12 }]}>
                    Ningún alumno muestra señales de rezago o confusión repetida en este período.
                  </Text>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {atRisk.map((s) => {
                    const isRephrase = s.reason === 'rephrase';
                    return (
                      <View key={`${s.id}-${s.subject ?? 'silent'}`} style={{
                        flex: 1, minWidth: '45%',
                        backgroundColor: C.neutral.bg, borderRadius: 10,
                        borderWidth: 1, borderColor: C.neutral.border, borderLeftWidth: 3,
                        padding: 10, gap: 4,
                      }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          {isRephrase
                            ? <User size={12} color={colors.textMuted} strokeWidth={2} />
                            : <UserX size={12} color={colors.textMuted} strokeWidth={2} />}
                          <Text style={{ fontSize: 12, fontWeight: '800', color: colors.textPrimary, flex: 1 }} numberOfLines={1}>
                            {s.nombre} {s.apellido}
                          </Text>
                        </View>
                        <Text style={[typography.caption, { fontSize: 10, color: colors.textMuted }]} numberOfLines={2}>
                          {gradeFullSecundariaLine(s.grade, lt)} · {s.group_name}
                        </Text>
                        {isRephrase ? (
                          <Text style={[typography.caption, { fontSize: 11, marginTop: 2 }]} numberOfLines={3}>
                            {s.rephrase_count} consultas sobre <Text style={{ fontWeight: '700' }}>{s.subject}</Text>. Necesita explicación directa.
                          </Text>
                        ) : (
                          <Text style={[typography.caption, { fontSize: 11, marginTop: 2 }]} numberOfLines={3}>
                            Sin actividad en 7 días{s.last_seen ? ` (última: ${timeAgo(s.last_seen)})` : ''}. Verificar si está al día.
                          </Text>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>

            {/* ── 4. Cobertura del programa ──────────────────────────────────────── */}
            <View>
              <SectionLabel
                title="¿Dónde va el programa rezagado?"
                sub="Materias asignadas sin actividad de alumnos en el período"
              />
              {gaps.length === 0 ? (
                <View style={{ backgroundColor: C.teal.bg, borderRadius: 12, borderWidth: 1, borderColor: C.teal.border, borderLeftWidth: 4, padding: 14 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <CheckCircle size={14} color={C.teal.text} strokeWidth={2} />
                    <Text style={[typography.bodyBold, { fontSize: 13, color: C.teal.text }]}>Todas las materias con actividad</Text>
                  </View>
                  <Text style={[typography.caption, { marginTop: 6, fontSize: 12 }]}>
                    Los alumnos han consultado todas las materias asignadas en este período.
                  </Text>
                </View>
              ) : (
                <View style={{ gap: 8 }}>
                  {gaps.map((g, i) => (
                    <InsightCard
                      key={i}
                      color={C.neutral}
                      icon={<BookOpen size={14} color={colors.textMuted} strokeWidth={2} />}
                      title={`${g.subject} — ${gradeFullSecundariaLine(g.grade, lt)} · Grupo ${g.group_name}`}
                      body={`Ningún alumno consultó esta materia en los últimos ${days} días. Puede indicar que el tema aún no se ha impartido, o que los alumnos no están usando ArcadIA para ella.`}
                      action="Verifica si la unidad está programada para este período. Si ya la enseñaste, integra ArcadIA en la siguiente clase de esta materia."
                    />
                  ))}
                </View>
              )}
            </View>

            {/* ── 5. Estadísticas de uso (collapsible) ─────────────────────────── */}
            <View>
              <TouchableOpacity
                onPress={() => setStatsExpanded((v) => !v)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: statsExpanded ? 10 : 0 }}
              >
                <Text style={[typography.captionBold, { fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase', flex: 1 }]}>
                  Estadísticas de uso
                </Text>
                {statsExpanded
                  ? <ChevronUp size={15} color={colors.textMuted} strokeWidth={2} />
                  : <ChevronDown size={15} color={colors.textMuted} strokeWidth={2} />}
              </TouchableOpacity>

              {statsExpanded && trends && (() => {
                const ALL_AGENTS = ['explica', 'resumia', 'destaca', 'planifica', 'busca'];
                const agentStatsFull = ALL_AGENTS.map(a => ({
                  agent: a,
                  count: trends.agentStats.find(s => s.agent === a)?.count ?? 0,
                }));
                return (
                <View style={{ gap: 10 }}>
                  {/* Agent + Subject side by side */}
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1, backgroundColor: colors.bgCardElevated, borderRadius: 10, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
                        <Text style={[typography.captionBold, { fontSize: 10, padding: 8, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: colors.border }]}>Agentes</Text>
                        {agentStatsFull.map((r, i) => {
                          const pct = totalPrompts > 0 ? Math.round((r.count / totalPrompts) * 100) : 0;
                          return (
                            <View key={r.agent} style={{ paddingHorizontal: 8, paddingVertical: 7, borderBottomWidth: i < agentStatsFull.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                                <Text style={[typography.captionBold, { fontSize: 11 }]}>{r.agent}</Text>
                                <Text style={[typography.caption, { fontSize: 10 }]}>{pct}%</Text>
                              </View>
                              <View style={{ height: 3, backgroundColor: colors.border, borderRadius: 2 }}>
                                <View style={{ height: 3, width: `${pct}%`, backgroundColor: colors.accent, borderRadius: 2 }} />
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    {trends.subjectStats.length > 0 && (
                      <View style={{ flex: 1, backgroundColor: colors.bgCardElevated, borderRadius: 10, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
                        <Text style={[typography.captionBold, { fontSize: 10, padding: 8, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: colors.border }]}>Materias</Text>
                        {trends.subjectStats.slice(0, 6).map((s, i) => {
                          const max = trends.subjectStats[0].count;
                          const share = totalPrompts > 0 ? Math.round((s.count / totalPrompts) * 100) : 0;
                          return (
                            <View key={s.subject} style={{ paddingHorizontal: 8, paddingVertical: 7, borderBottomWidth: i < Math.min(trends.subjectStats.length, 6) - 1 ? 1 : 0, borderBottomColor: colors.border }}>
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                                <Text style={[typography.captionBold, { fontSize: 11, flex: 1, marginRight: 4 }]} numberOfLines={1}>{s.subject || 'Sin materia'}</Text>
                                <Text style={[typography.caption, { fontSize: 10 }]}>{share}%</Text>
                              </View>
                              <View style={{ height: 3, backgroundColor: colors.border, borderRadius: 2 }}>
                                <View style={{ height: 3, width: `${(s.count / max) * 100}%`, backgroundColor: colors.accent, borderRadius: 2 }} />
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    )}
                  </View>

                  {/* Keywords as chips */}
                  {trends.keywords.length > 0 && (
                    <View style={{ backgroundColor: colors.bgCardElevated, borderRadius: 10, borderWidth: 1, borderColor: colors.border, padding: 10 }}>
                      <Text style={[typography.captionBold, { fontSize: 10, marginBottom: 8 }]}>Temas consultados</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                        {trends.keywords.slice(0, 15).map((k, i) => (
                          <View key={k.word} style={{
                            paddingHorizontal: 8, paddingVertical: 4, borderRadius: 16,
                            backgroundColor: i < 3 ? colors.accentBg : colors.bg,
                            borderWidth: 1, borderColor: i < 3 ? colors.accent : colors.border,
                            flexDirection: 'row', alignItems: 'center', gap: 3,
                          }}>
                            <Text style={{ fontSize: 11, color: i < 3 ? colors.accent : colors.textSecondary, fontWeight: i < 3 ? '700' : '400' }}>
                              {k.word}
                            </Text>
                            <Text style={{ fontSize: 9, color: colors.textMuted }}>·{k.count}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  )}
                </View>
              );
              })()}
            </View>

          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
