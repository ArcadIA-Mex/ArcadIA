import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, RefreshControl, ScrollView,
  Text, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertTriangle, BookOpen, CheckCircle, ChevronDown, ChevronUp,
  Info, RefreshCw, UserX,
} from 'lucide-react-native';
import { colors, typography } from '@/constants/theme';
import { gradeFullSecundariaLine } from '@/constants/spanishText';
import { teacher, type FrictionCluster, type PedagogyData, type TrendsData, type ClassRow } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';

// ─── Severity palette ──────────────────────────────────────────────────────────
const SEV = {
  high:   { border: '#ef4444', bg: '#fef2f2', text: '#dc2626', label: 'ALTA' },
  medium: { border: '#f97316', bg: '#fff7ed', text: '#ea580c', label: 'MEDIA' },
  low:    { border: colors.border, bg: colors.bgCardElevated, text: colors.textSecondary, label: 'BAJA' },
} as const

const HS_ACCENT = '#7C3AED'

// ─── Prescription renderer helpers ───────────────────────────────────────────

/** Split "**1. Label:** body **2. Label:** body" into structured steps */
function parsePrescriptionSteps(raw: string): Array<{ label: string; body: string }> {
  const re = /\*\*(\d+\.[^*]+)\*\*/g
  const steps: Array<{ label: string; body: string }> = []
  let last = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(raw)) !== null) {
    if (steps.length > 0) steps[steps.length - 1].body = raw.slice(last, match.index).trim()
    steps.push({ label: match[1].replace(/^\d+\.\s*/, '').replace(/:$/, '').trim(), body: '' })
    last = match.index + match[0].length
  }
  if (steps.length > 0) steps[steps.length - 1].body = raw.slice(last).trim()
  return steps.length > 0 ? steps : [{ label: '', body: raw }]
}

/** Render a string that may contain **bold** spans */
function InlineBold({ text, color }: { text: string; color: string }) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return <Text style={{ fontSize: 12, color, lineHeight: 18 }}>{text}</Text>
  return (
    <Text style={{ fontSize: 12, color, lineHeight: 18 }}>
      {parts.map((p, i) => i % 2 === 1
        ? <Text key={i} style={{ fontWeight: '800' }}>{p}</Text>
        : p
      )}
    </Text>
  )
}

// ─── HS catch-up plan generator ───────────────────────────────────────────────
function generateCatchup(s: { reason: string; concept?: string; subject?: string }): string[] {
  if (s.reason === 'rephrase') {
    const topic = s.concept ?? s.subject ?? 'el tema';
    return [
      `Sesión individual de 10 min: pide al alumno que te explique "${topic}" con sus propias palabras — eso revela exactamente dónde está la brecha.`,
      `Asígnale en ArcadIA el agente "Explica" con la pregunta específica sobre "${topic}" y revisa la respuesta junto con él.`,
      `Al día siguiente, pide que resuelva 1 problema relacionado en voz alta para confirmar que la duda quedó resuelta.`,
    ]
  }
  return [
    `Contacta directamente al alumno — la inactividad puede ser falta de motivación, problema técnico o situación personal.`,
    `Proponle una meta pequeña: abrir ArcadIA y hacer solo 1 consulta sobre lo último visto en clase.`,
    `Si no reacciona en 2 días, contacta a los padres de familia con un mensaje rápido.`,
  ]
}

// ─── Helpers ───────────────────────────────────────────────────────────────────
function timeAgo(ts: number) {
  const d = Math.floor(Date.now() / 1000) - ts
  if (d < 60) return 'ahora'
  if (d < 3600) return `${Math.floor(d / 60)}m`
  if (d < 86400) return `${Math.floor(d / 3600)}h`
  return `${Math.floor(d / 86400)}d`
}

function SectionLabel({ title, sub }: { title: string; sub?: string }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={[typography.captionBold, { fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase' }]}>
        {title}
      </Text>
      {sub ? <Text style={[typography.caption, { fontSize: 11, marginTop: 2 }]}>{sub}</Text> : null}
    </View>
  )
}

// ─── Friction cluster card (L3 + L4 + L6) ────────────────────────────────────
function FrictionClusterCard({ cluster }: { cluster: FrictionCluster }) {
  const [showPrescription, setShowPrescription] = useState(false)
  const pal = SEV[cluster.severity]

  return (
    <View style={{
      borderRadius: 12, borderWidth: 1, borderColor: pal.border,
      borderLeftWidth: 4, backgroundColor: pal.bg, padding: 14, gap: 10,
    }}>
      {/* Concept + severity */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '800', fontSize: 14, color: colors.textPrimary, lineHeight: 20 }}>
            {cluster.concept}
          </Text>
          {cluster.subject_normalized ? (
            <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
              {cluster.subject_normalized}
            </Text>
          ) : null}
        </View>
        <View style={{ backgroundColor: pal.border, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
          <Text style={{ fontSize: 10, color: '#fff', fontWeight: '700' }}>{pal.label}</Text>
        </View>
      </View>

      {/* Re-ask rate bar — the core L3 signal */}
      <View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
          <Text style={{ fontSize: 11, color: colors.textSecondary }}>Tasa de re-preguntas</Text>
          <Text style={{ fontSize: 12, fontWeight: '800', color: pal.text }}>{cluster.reask_rate}%</Text>
        </View>
        <View style={{ height: 6, backgroundColor: `${pal.border}33`, borderRadius: 3 }}>
          <View style={{
            height: 6, borderRadius: 3, backgroundColor: pal.border,
            width: `${Math.min(cluster.reask_rate, 100)}%`,
          }} />
        </View>
        <Text style={{ fontSize: 10, color: colors.textMuted, marginTop: 4 }}>
          {cluster.student_count} alumno{cluster.student_count !== 1 ? 's' : ''} ·{' '}
          {cluster.prompt_count} consulta{cluster.prompt_count !== 1 ? 's' : ''} ·{' '}
          {cluster.reask_count} re-pregunta{cluster.reask_count !== 1 ? 's' : ''}
        </Text>
      </View>

      {/* Misconception — AI articulation of what exactly they misunderstand */}
      {cluster.misconception ? (
        <View style={{ backgroundColor: 'rgba(0,0,0,0.04)', borderRadius: 8, padding: 10 }}>
          <Text style={{ fontSize: 12, color: colors.textSecondary, fontStyle: 'italic', lineHeight: 18 }}>
            {cluster.misconception}
          </Text>
        </View>
      ) : null}

      {/* Suggestion — concise teacher action */}
      {cluster.suggestion ? (
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
          <Text style={{ fontSize: 13, color: pal.text, marginTop: 1 }}>→</Text>
          <Text style={{ fontSize: 12, color: colors.textPrimary, fontWeight: '600', flex: 1, lineHeight: 18 }}>
            {cluster.suggestion}
          </Text>
        </View>
      ) : null}

      {/* Prescription — expandable RAG-grounded lesson plan */}
      {cluster.prescription ? (
        <>
          <TouchableOpacity
            onPress={() => setShowPrescription(v => !v)}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 6,
              paddingTop: 8, borderTopWidth: 1, borderTopColor: 'rgba(0,0,0,0.08)',
            }}
          >
            <BookOpen size={12} color={pal.text} strokeWidth={2} />
            <Text style={{ fontSize: 11, color: pal.text, fontWeight: '700', flex: 1 }}>
              Plan de intervención (8-10 min)
            </Text>
            {showPrescription
              ? <ChevronUp size={12} color={pal.text} strokeWidth={2} />
              : <ChevronDown size={12} color={pal.text} strokeWidth={2} />}
          </TouchableOpacity>
          {showPrescription ? (
            <View style={{ gap: 10 }}>
              {parsePrescriptionSteps(cluster.prescription).map((step, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: 9, alignItems: 'flex-start' }}>
                  {step.label ? (
                    <View style={{
                      width: 20, height: 20, borderRadius: 10,
                      backgroundColor: pal.border + '30',
                      alignItems: 'center', justifyContent: 'center',
                      flexShrink: 0, marginTop: 1,
                    }}>
                      <Text style={{ fontSize: 10, fontWeight: '800', color: pal.text }}>{i + 1}</Text>
                    </View>
                  ) : null}
                  <View style={{ flex: 1, gap: 2 }}>
                    {step.label ? (
                      <Text style={{ fontSize: 12, fontWeight: '800', color: pal.text, lineHeight: 16 }}>
                        {step.label}
                      </Text>
                    ) : null}
                    <InlineBold text={step.body} color={colors.textPrimary} />
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  )
}

// ─── Main screen ──────────────────────────────────────────────────────────────
const DAYS_OPTIONS = [7, 14, 30] as const

export default function Tendencias() {
  const { t: lt } = useLang()
  const [days, setDays] = useState<7 | 14 | 30>(7)
  const [selectedGrade, setSelectedGrade] = useState<number | undefined>()
  const [selectedGroup, setSelectedGroup] = useState<string | undefined>()

  const [pedagogy, setPedagogy] = useState<PedagogyData | null>(null)
  const [trends, setTrends] = useState<TrendsData | null>(null)
  const [classes, setClasses] = useState<ClassRow[]>([])

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [analyzeMsg, setAnalyzeMsg] = useState<string | null>(null)
  const [statsExpanded, setStatsExpanded] = useState(false)
  const [catchupOpen, setCatchupOpen] = useState<Record<string, boolean>>({})

  const availableGrades = [...new Set(classes.map(c => c.grade))].sort()
  const groupsForGrade = selectedGrade
    ? [...new Set(classes.filter(c => c.grade === selectedGrade).map(c => c.group_name))].sort()
    : []

  const load = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true)
    try {
      let cls = classes
      if (cls.length === 0) {
        cls = await teacher.classes()
        setClasses(cls)
      }

      // Auto-select first class only if nothing has been selected yet
      let grade = selectedGrade
      let group = selectedGroup
      if (grade === undefined && group === undefined && cls.length > 0) {
        grade = cls[0].grade
        group = cls[0].group_name
        setSelectedGrade(grade)
        setSelectedGroup(group)
      }

      const params = { grade, group, days }
      const [pd, td] = await Promise.all([
        teacher.pedagogy(params),
        teacher.trends({ grade, group, days }),
      ])
      setPedagogy(pd)
      setTrends(td)
    } catch {}
    setLoading(false)
    setRefreshing(false)
  }

  const runAnalysis = async () => {
    setAnalyzing(true)
    setAnalyzeMsg(null)
    const grade = selectedGrade ?? classes[0]?.grade
    const group = selectedGroup ?? classes[0]?.group_name
    try {
      const result = await teacher.refreshPedagogy({ grade, group, days })
      if (result.message) {
        setAnalyzeMsg(result.message)
      } else {
        const pd = await teacher.pedagogy({ grade, group, days })
        setPedagogy(pd)
      }
    } catch {
      setAnalyzeMsg('Error al generar análisis. Verifica la conexión.')
    }
    setAnalyzing(false)
  }

  useEffect(() => { load() }, [days, selectedGrade, selectedGroup])

  const clusters = pedagogy?.friction_clusters ?? []
  const atRisk = pedagogy?.at_risk ?? []
  const gaps = pedagogy?.coverage_gaps ?? []
  const totalPrompts = trends?.agentStats.reduce((s, r) => s + r.count, 0) ?? 0
  const hasClusters = clusters.length > 0
  const highCount = clusters.filter(c => c.severity === 'high').length

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.accent} />}
      >
        {/* ── Header ── */}
        <View style={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 4 }}>
          {/* Title row with days filter on the right */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 10 }}>
            <View>
              <Text style={[typography.screenTitle, { marginBottom: 2 }]}>Tendencias</Text>
              <Text style={[typography.caption]}>
                {totalPrompts} consultas · últimos {days} días
              </Text>
            </View>
            {/* Day range pills */}
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {DAYS_OPTIONS.map(d => {
                const active = days === d
                return (
                  <TouchableOpacity
                    key={d} onPress={() => setDays(d)}
                    style={{
                      paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8,
                      backgroundColor: active ? colors.accent : colors.bgCardElevated,
                      borderWidth: 1, borderColor: active ? colors.accent : colors.border,
                    }}
                  >
                    <Text style={{ color: active ? '#fff' : colors.textSecondary, fontWeight: '700', fontSize: 12 }}>{d}d</Text>
                  </TouchableOpacity>
                )
              })}
            </View>
          </View>

          {/* Grade filter — no "Todos" button */}
          {availableGrades.length > 1 && (
            <View style={{ marginBottom: 6 }}>
              <Text style={[typography.captionBold, { marginBottom: 8 }]}>Grado</Text>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {availableGrades.map(g => {
                  const active = selectedGrade === g
                  return (
                    <TouchableOpacity
                      key={g} onPress={() => { setSelectedGrade(g); setSelectedGroup(undefined) }}
                      style={{
                        paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8,
                        backgroundColor: active ? colors.accentBg : colors.bgCardElevated,
                        borderWidth: 1, borderColor: active ? colors.accent : colors.border,
                        minWidth: 100,
                      }}
                    >
                      <Text style={{ color: active ? colors.accent : colors.textSecondary, fontWeight: '700', fontSize: 11, textAlign: 'center' }} numberOfLines={3}>
                        {gradeFullSecundariaLine(g, lt)}
                      </Text>
                    </TouchableOpacity>
                  )
                })}
              </View>
            </View>
          )}

          {/* Group filter — no "Todos los grupos" button */}
          {groupsForGrade.length > 1 && (
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
              {groupsForGrade.map(g => (
                <TouchableOpacity
                  key={g} onPress={() => setSelectedGroup(g)}
                  style={{
                    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8,
                    backgroundColor: selectedGroup === g ? colors.accentBg : colors.bgCardElevated,
                    borderWidth: 1, borderColor: selectedGroup === g ? colors.accent : colors.border,
                  }}
                >
                  <Text style={{ color: selectedGroup === g ? colors.accent : colors.textSecondary, fontWeight: '700', fontSize: 12 }}>Grupo {g}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        {/* ── Per-class weekly usage summary ── */}
        {classes.length > 0 && (
          <View style={{ paddingHorizontal: 20, paddingBottom: 4, gap: 8 }}>
            {classes
              .filter(cls =>
                (selectedGrade === undefined || cls.grade === selectedGrade) &&
                (selectedGroup === undefined || cls.group_name === selectedGroup)
              )
              .map(cls => (
                <View key={cls.id} style={{
                  flexDirection: 'row', alignItems: 'center', gap: 12,
                  backgroundColor: colors.bgCardElevated, borderRadius: 12, padding: 14,
                  borderWidth: 1, borderColor: colors.border,
                }}>
                  <View style={{
                    width: 40, height: 40, borderRadius: 10, backgroundColor: colors.accentBg,
                    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.accent,
                  }}>
                    <Text style={{ color: colors.accent, fontWeight: '900', fontSize: 18, lineHeight: 20 }}>{cls.group_name}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>
                      {gradeFullSecundariaLine(cls.grade, lt)} · Grupo {cls.group_name} usó la app{' '}
                      <Text style={{ color: colors.accent }}>{cls.prompts_week ?? 0} veces</Text>
                      {' '}esta semana
                    </Text>
                    <Text style={[{ fontSize: 11, marginTop: 2, color: colors.textMuted }]}>
                      {cls.subject} · {cls.active_week ?? 0}/{cls.student_count} alumnos activos
                    </Text>
                  </View>
                </View>
              ))}
          </View>
        )}

        {loading ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 60 }} />
        ) : (
          <View style={{ paddingHorizontal: 20, paddingTop: 12, gap: 24 }}>

            {/* ── 1. Fricción conceptual (L3 + L4 + L6) ────────────────────────── */}
            <View>
              <SectionLabel
                title="Fricción conceptual"
                sub="Conceptos donde los alumnos vuelven a preguntar — señal de confusión no resuelta"
              />

              {/* Pending banner */}
              {pedagogy?.analysis_pending && !hasClusters && (
                <View style={{
                  backgroundColor: colors.bgCardElevated, borderRadius: 12,
                  borderWidth: 1, borderColor: colors.border,
                  padding: 14, marginBottom: 10,
                  flexDirection: 'row', alignItems: 'center', gap: 10,
                }}>
                  <Info size={16} color={colors.textMuted} strokeWidth={2} />
                  <Text style={[typography.caption, { flex: 1, fontSize: 12 }]}>
                    Todavía no hay análisis para este período. Toca "Generar análisis" para detectar patrones de confusión con datos precisos.
                  </Text>
                </View>
              )}

              {/* Stale banner */}
              {hasClusters && pedagogy?.analysis_pending && (
                <Text style={[typography.caption, { fontSize: 11, marginBottom: 8, color: colors.textMuted }]}>
                  Análisis de hace {pedagogy.analysis_age_hours}h · desactualizado
                </Text>
              )}

              {hasClusters ? (
                <>
                  {/* Summary stat */}
                  {highCount > 0 && (
                    <View style={{
                      flexDirection: 'row', alignItems: 'center', gap: 8,
                      backgroundColor: '#fef2f2', borderRadius: 10,
                      borderWidth: 1, borderColor: '#ef4444',
                      padding: 10, marginBottom: 10,
                    }}>
                      <AlertTriangle size={14} color="#dc2626" strokeWidth={2} />
                      <Text style={{ fontSize: 12, color: '#dc2626', fontWeight: '700' }}>
                        {highCount} concepto{highCount !== 1 ? 's' : ''} con confusión alta — más de la mitad de consultas son re-preguntas
                      </Text>
                    </View>
                  )}
                  <View style={{ gap: 10 }}>
                    {clusters.map((cl, i) => <FrictionClusterCard key={i} cluster={cl} />)}
                  </View>
                </>
              ) : !pedagogy?.analysis_pending ? (
                <View style={{
                  backgroundColor: colors.bgCardElevated, borderRadius: 10,
                  borderWidth: 1, borderColor: colors.border,
                  padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8,
                }}>
                  <CheckCircle size={14} color={colors.accent} strokeWidth={2} />
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.bodyBold, { fontSize: 12, color: colors.accent }]}>Sin fricción detectada</Text>
                    <Text style={[typography.caption, { fontSize: 11, marginTop: 2 }]}>No se encontraron conceptos con re-preguntas significativas.</Text>
                  </View>
                </View>
              ) : null}

              {/* Generate / refresh button */}
              <TouchableOpacity
                onPress={runAnalysis}
                disabled={analyzing}
                style={{
                  marginTop: 10, flexDirection: 'row', alignItems: 'center',
                  justifyContent: 'center', gap: 6, height: 40, borderRadius: 10,
                  backgroundColor: hasClusters ? colors.bgCardElevated : colors.accent,
                  borderWidth: 1, borderColor: hasClusters ? colors.border : colors.accent,
                }}
              >
                {analyzing
                  ? <ActivityIndicator size="small" color={hasClusters ? colors.textMuted : '#fff'} />
                  : <RefreshCw size={14} color={hasClusters ? colors.textMuted : '#fff'} strokeWidth={2} />}
                <Text style={{ fontSize: 13, fontWeight: '700', color: hasClusters ? colors.textMuted : '#fff' }}>
                  {analyzing ? 'Analizando…' : hasClusters ? 'Actualizar análisis' : 'Generar análisis IA'}
                </Text>
              </TouchableOpacity>
              {analyzeMsg ? (
                <Text style={[typography.caption, { fontSize: 11, marginTop: 6, textAlign: 'center', color: colors.textMuted }]}>
                  {analyzeMsg}
                </Text>
              ) : null}
            </View>

            {/* ── 2. Para abrir el lunes (L6 monday opener) ──────────────────── */}
            {pedagogy?.monday_opener ? (
              <View>
                <SectionLabel title="¿Con qué abrir el lunes?" sub="Sugerencia basada en las dudas detectadas" />
                <View style={{
                  backgroundColor: colors.accentBg, borderRadius: 10,
                  borderWidth: 1, borderColor: colors.accent, borderLeftWidth: 3, padding: 12,
                }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 6 }}>
                    <BookOpen size={13} color={colors.accent} strokeWidth={2} />
                    <Text style={{ fontSize: 11, fontWeight: '700', color: colors.accent }}>Apertura sugerida</Text>
                  </View>
                  <Text style={{ fontSize: 13, color: colors.textPrimary, lineHeight: 19, fontStyle: 'italic' }}>
                    "{pedagogy.monday_opener}"
                  </Text>
                </View>
                {/* Top keywords as chips */}
                {(trends?.keywords.length ?? 0) > 0 && (
                  <View style={{ marginTop: 10 }}>
                    <Text style={[typography.caption, { fontSize: 10, marginBottom: 6 }]}>Temas más consultados</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {trends!.keywords.slice(0, 8).map((k, i) => (
                        <View key={k.word} style={{
                          paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20,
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

            {/* ── 3. Alumnos a revisar ────────────────────────────────────────── */}
            <View>
              <SectionLabel
                title="¿A quién revisar individualmente?"
                sub="Alumnos con confusión repetida en un concepto o sin actividad reciente"
              />
              {atRisk.length === 0 ? (
                <View style={{
                  backgroundColor: colors.bgCardElevated, borderRadius: 12,
                  borderWidth: 1, borderColor: colors.border, padding: 14,
                }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <CheckCircle size={14} color={colors.accent} strokeWidth={2} />
                    <Text style={[typography.bodyBold, { fontSize: 13, color: colors.accent }]}>Sin alertas individuales</Text>
                  </View>
                  <Text style={[typography.caption, { marginTop: 6, fontSize: 12 }]}>
                    {hasClusters
                      ? 'Ningún alumno muestra confusión repetida en un mismo concepto ni desenganche reciente.'
                      : 'Genera el análisis para identificar alumnos con confusión conceptual repetida.'}
                  </Text>
                </View>
              ) : (
                <View style={{ gap: 8 }}>
                  {atRisk.map(s => {
                    const isRephrase = s.reason === 'rephrase'
                    const isHS = s.grade >= 10
                    const catchupKey = `${s.id}-${s.concept ?? s.subject ?? 'silent'}`
                    const catchupIsOpen = !!catchupOpen[catchupKey]
                    const steps = isHS ? generateCatchup(s) : []
                    return (
                      <View
                        key={catchupKey}
                        style={{
                          backgroundColor: colors.bgCardElevated, borderRadius: 10,
                          borderWidth: 1,
                          borderColor: isHS && catchupIsOpen ? HS_ACCENT + '40' : colors.border,
                          borderLeftWidth: 3,
                          borderLeftColor: isHS ? HS_ACCENT : colors.border,
                          overflow: 'hidden',
                        }}
                      >
                        <View style={{ padding: 10, gap: 4 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            {isRephrase
                              ? <AlertTriangle size={12} color={colors.textMuted} strokeWidth={2} />
                              : <UserX size={12} color={colors.textMuted} strokeWidth={2} />}
                            <Text style={{ fontSize: 12, fontWeight: '800', color: colors.textPrimary, flex: 1 }} numberOfLines={1}>
                              {s.nombre} {s.apellido}
                            </Text>
                            {isHS && (
                              <View style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: HS_ACCENT + '15' }}>
                                <Text style={{ fontSize: 9, color: HS_ACCENT, fontWeight: '700' }}>PREPA</Text>
                              </View>
                            )}
                          </View>
                          <Text style={[typography.caption, { fontSize: 10, color: colors.textMuted }]}>{gradeFullSecundariaLine(s.grade, lt)} · {s.group_name}</Text>
                          {isRephrase ? (
                            <Text style={[typography.caption, { fontSize: 11, marginTop: 2 }]}>
                              {s.rephrase_count} consultas sobre{' '}
                              <Text style={{ fontWeight: '700' }}>"{s.concept ?? s.subject}"</Text>.{' '}
                              Necesita explicación directa.
                            </Text>
                          ) : (
                            <Text style={[typography.caption, { fontSize: 11, marginTop: 2 }]}>
                              Sin actividad en 7 días{s.last_seen ? ` (última: ${timeAgo(s.last_seen)})` : ''}. Verificar si está al día.
                            </Text>
                          )}

                          {/* HS-only: catch-up plan toggle */}
                          {isHS && (
                            <TouchableOpacity
                              onPress={() => setCatchupOpen(prev => ({ ...prev, [catchupKey]: !catchupIsOpen }))}
                              style={{
                                flexDirection: 'row', alignItems: 'center', gap: 5,
                                marginTop: 6, paddingTop: 6,
                                borderTopWidth: 1, borderTopColor: HS_ACCENT + '20',
                              }}
                            >
                              <Text style={{ fontSize: 11, color: HS_ACCENT, fontWeight: '700', flex: 1 }}>
                                Plan de puesta al día
                              </Text>
                              {catchupIsOpen
                                ? <ChevronUp size={12} color={HS_ACCENT} strokeWidth={2} />
                                : <ChevronDown size={12} color={HS_ACCENT} strokeWidth={2} />}
                            </TouchableOpacity>
                          )}
                        </View>

                        {/* Catch-up steps */}
                        {isHS && catchupIsOpen && (
                          <View style={{
                            backgroundColor: HS_ACCENT + '08',
                            borderTopWidth: 1, borderTopColor: HS_ACCENT + '20',
                            padding: 10, gap: 8,
                          }}>
                            {steps.map((step, i) => (
                              <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                                <View style={{
                                  width: 20, height: 20, borderRadius: 10,
                                  backgroundColor: HS_ACCENT + '20',
                                  borderWidth: 1, borderColor: HS_ACCENT + '50',
                                  alignItems: 'center', justifyContent: 'center',
                                  flexShrink: 0, marginTop: 1,
                                }}>
                                  <Text style={{ fontSize: 10, fontWeight: '800', color: HS_ACCENT }}>{i + 1}</Text>
                                </View>
                                <Text style={{ flex: 1, fontSize: 12, color: colors.textPrimary, lineHeight: 17 }}>
                                  {step}
                                </Text>
                              </View>
                            ))}
                          </View>
                        )}
                      </View>
                    )
                  })}
                </View>
              )}
            </View>

            {/* ── 4. Cobertura del programa (L2) ─────────────────────────────── */}
            <View>
              <SectionLabel
                title="¿Dónde va el programa rezagado?"
                sub="Materias asignadas sin actividad de alumnos en el período"
              />
              {gaps.length === 0 ? (
                <View style={{
                  backgroundColor: colors.accentBg, borderRadius: 12,
                  borderWidth: 1, borderColor: colors.accent, borderLeftWidth: 4, padding: 14,
                }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <CheckCircle size={14} color={colors.accent} strokeWidth={2} />
                    <Text style={[typography.bodyBold, { fontSize: 13, color: colors.accent }]}>Todas las materias con actividad</Text>
                  </View>
                  <Text style={[typography.caption, { marginTop: 6, fontSize: 12 }]}>
                    Los alumnos han consultado todas las materias asignadas en este período.
                  </Text>
                </View>
              ) : (
                <View style={{ gap: 8 }}>
                  {gaps.map((g, i) => (
                    <View key={i} style={{
                      backgroundColor: colors.bgCardElevated, borderRadius: 10,
                      borderWidth: 1, borderColor: colors.border, borderLeftWidth: 3, padding: 12, gap: 6,
                    }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <BookOpen size={13} color={colors.textMuted} strokeWidth={2} />
                        <Text style={{ fontWeight: '700', fontSize: 13, color: colors.textPrimary, flex: 1 }}>
                          {g.subject} — {gradeFullSecundariaLine(g.grade, lt)} · Grupo {g.group_name}
                        </Text>
                      </View>
                      <Text style={[typography.caption, { fontSize: 12 }]}>
                        Ningún alumno consultó esta materia en los últimos {days} días.
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <Text style={{ fontSize: 11, color: colors.accent, marginTop: 1 }}>→</Text>
                        <Text style={{ fontSize: 12, color: colors.textPrimary, fontWeight: '600', flex: 1, lineHeight: 17 }}>
                          Verifica si la unidad está programada. Si ya la enseñaste, integra ArcadIA en la siguiente clase.
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>

            {/* ── 5. Estadísticas de uso (L1, collapsible) ────────────────────── */}
            <View>
              <TouchableOpacity
                onPress={() => setStatsExpanded(v => !v)}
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
                const ALL_AGENTS = ['explica', 'resumia', 'destaca', 'planifica', 'busca']
                const agentStatsFull = ALL_AGENTS.map(a => ({
                  agent: a,
                  count: trends.agentStats.find(s => s.agent === a)?.count ?? 0,
                }))
                // Prefer normalized subjects (L2 fix), fall back to raw
                const displaySubjects = (trends.subjectStatsNormalized?.length ?? 0) > 0
                  ? trends.subjectStatsNormalized
                  : trends.subjectStats

                return (
                  <View style={{ gap: 10 }}>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {/* Agent usage */}
                      <View style={{
                        flex: 1, backgroundColor: colors.bgCardElevated,
                        borderRadius: 10, borderWidth: 1, borderColor: colors.border, overflow: 'hidden',
                      }}>
                        <Text style={[typography.captionBold, { fontSize: 10, padding: 8, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: colors.border }]}>Agentes</Text>
                        {agentStatsFull.map((r, i) => {
                          const pct = totalPrompts > 0 ? Math.round((r.count / totalPrompts) * 100) : 0
                          return (
                            <View key={r.agent} style={{
                              paddingHorizontal: 8, paddingVertical: 7,
                              borderBottomWidth: i < agentStatsFull.length - 1 ? 1 : 0,
                              borderBottomColor: colors.border,
                            }}>
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                                <Text style={[typography.captionBold, { fontSize: 11 }]}>{r.agent}</Text>
                                <Text style={[typography.caption, { fontSize: 10 }]}>{pct}%</Text>
                              </View>
                              <View style={{ height: 3, backgroundColor: colors.border, borderRadius: 2 }}>
                                <View style={{ height: 3, width: `${pct}%`, backgroundColor: colors.accent, borderRadius: 2 }} />
                              </View>
                            </View>
                          )
                        })}
                      </View>

                      {/* Unit/concept breakdown — priority: TOC units > friction concepts > hidden */}
                      {(() => {
                        const unitData = trends.unitStats ?? []
                        // Derive concept stats from friction clusters as fallback
                        const conceptRows = clusters.map(c => ({
                          name: c.concept.charAt(0).toUpperCase() + c.concept.slice(1),
                          count: c.prompt_count,
                        })).sort((a, b) => b.count - a.count)

                        const hasUnits = unitData.length > 0
                        const hasConcepts = conceptRows.length > 0

                        if (!hasUnits && !hasConcepts) return null

                        const rows: Array<{ name: string; count: number }> = hasUnits
                          ? unitData.map(u => ({ name: u.unit_name, count: u.count }))
                          : conceptRows.slice(0, 6)

                        const label = hasUnits ? 'Unidades del libro' : 'Temas detectados'
                        const totalCount = rows.reduce((s, r) => s + r.count, 0)
                        const maxCount = rows[0]?.count ?? 0

                        return (
                          <View style={{
                            flex: 1, backgroundColor: colors.bgCardElevated,
                            borderRadius: 10, borderWidth: 1, borderColor: colors.border, overflow: 'hidden',
                          }}>
                            <Text style={[typography.captionBold, { fontSize: 10, padding: 8, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: colors.border }]}>
                              {label}
                            </Text>
                            {rows.map((r, i) => {
                              const pct = totalCount > 0 ? Math.round((r.count / totalCount) * 100) : 0
                              const barPct = maxCount > 0 ? (r.count / maxCount) * 100 : 0
                              return (
                                <View key={r.name} style={{
                                  paddingHorizontal: 8, paddingVertical: 7,
                                  borderBottomWidth: i < rows.length - 1 ? 1 : 0,
                                  borderBottomColor: colors.border,
                                }}>
                                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                                    <Text style={[typography.captionBold, { fontSize: 11, flex: 1, marginRight: 4 }]} numberOfLines={1}>
                                      {r.name}
                                    </Text>
                                    <Text style={[typography.caption, { fontSize: 10 }]}>{pct}%</Text>
                                  </View>
                                  <View style={{ height: 3, backgroundColor: colors.border, borderRadius: 2 }}>
                                    <View style={{ height: 3, width: `${barPct}%`, backgroundColor: colors.accent, borderRadius: 2 }} />
                                  </View>
                                </View>
                              )
                            })}
                          </View>
                        )
                      })()}
                    </View>

                    {/* Keywords */}
                    {trends.keywords.length > 0 && (
                      <View style={{
                        backgroundColor: colors.bgCardElevated, borderRadius: 10,
                        borderWidth: 1, borderColor: colors.border, padding: 10,
                      }}>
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
                )
              })()}
            </View>

          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}
