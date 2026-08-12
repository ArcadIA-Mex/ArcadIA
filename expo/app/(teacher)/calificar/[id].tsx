import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { colors, input, radius, typography } from '@/constants/theme';
import { teacher, type AssignmentSubmissionsResponse, type AssignmentType } from '@/lib/api';
import { gradeFullSecundariaLine } from '@/constants/spanishText';
import { useLang } from '@/providers/LanguageProvider';
import { RubricQuickPrompts } from '@/components/teacher/RubricQuickPrompts';

type Submission = AssignmentSubmissionsResponse['submissions'][number];
type OverrideMap = Record<string, { score: string; feedback: string }>;

function parseAnswers(content: string, type: AssignmentType, questions: { text: string }[]): { q: string; a: string }[] {
  if (type !== 'qa') return [{ q: 'Respuesta', a: content }];
  try {
    const { answers } = JSON.parse(content) as { answers: string[] };
    return questions.map((q, i) => ({ q: q.text, a: answers[i]?.trim() || '(sin respuesta)' }));
  } catch {
    return [{ q: 'Respuesta', a: content }];
  }
}

function StatusBadge({ sub, maxScore }: { sub: Submission; maxScore: number }) {
  if (sub.released === 1 && sub.status === 'graded') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success }} />
        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.success }}>
          Publicado · {sub.score}/{maxScore}
        </Text>
      </View>
    );
  }
  // A draft is "graded but not released" — NOT status === 'pending'. Grading
  // (auto-draft on submit, or this screen's own "Calificar con IA") always
  // flips status to 'graded' the moment ai_score is set, so ai_score !== null
  // && status === 'pending' can never be true. That impossible condition was
  // the actual bug: it meant a real, already-computed AI draft could never be
  // detected or shown, and looked exactly like "grading did nothing" even
  // though the backend had graded it (repeatedly, on every retry).
  if (sub.ai_score !== null && sub.released !== 1) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.warning }} />
        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.warning }}>
          Borrador IA · {sub.ai_score}/{maxScore}
        </Text>
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.textMuted }} />
      <Text style={{ fontSize: 11, fontWeight: '600', color: colors.textMuted }}>Pendiente</Text>
    </View>
  );
}

export default function GradeCenterScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t: lt } = useLang();

  const [data, setData] = useState<AssignmentSubmissionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [rubric, setRubric] = useState('');
  const [showRubric, setShowRubric] = useState(true);
  const [aiGrading, setAiGrading] = useState(false);
  const [overrides, setOverrides] = useState<OverrideMap>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [publishing, setPublishing] = useState(false);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(() => {
    if (!id) return;
    setLoading(true);
    teacher.assignmentSubmissions(id)
      .then((res) => {
        setData(res);
        if (res.assignment.rubric) {
          setRubric(res.assignment.rubric);
          setShowRubric(false);
        }
        const hasDrafts = res.submissions.some((s) => s.ai_score !== null && s.released !== 1);
        if (hasDrafts) setShowRubric(false);
      })
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [id]);

  useFocusEffect(load);

  const gradeAll = async () => {
    if (!rubric.trim()) {
      Alert.alert('Rúbrica requerida', 'Describe los criterios de evaluación antes de calificar con IA.');
      return;
    }
    setAiGrading(true);
    try {
      const result = await teacher.aiGradeAssignment(id!, rubric.trim(), data?.assignment.max_score);
      Alert.alert(
        'Calificación lista',
        `La IA evaluó ${result.graded} entrega(s). Revisa y ajusta antes de publicar.`,
      );
      setShowRubric(false);
      load();
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo calificar con IA.');
    }
    setAiGrading(false);
  };

  const publishAll = async () => {
    const apiOverrides: Record<string, { score?: number; feedback?: string }> = {};
    for (const [subId, ov] of Object.entries(overrides)) {
      const n = Number(ov.score);
      apiOverrides[subId] = {
        score: !Number.isNaN(n) ? n : undefined,
        feedback: ov.feedback || undefined,
      };
    }
    setPublishing(true);
    try {
      const result = await teacher.publishAllGrades(id!, apiOverrides);
      Alert.alert('Notas publicadas', `Se publicaron ${result.published} calificaciones a los alumnos.`);
      load();
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo publicar.');
    }
    setPublishing(false);
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { csv, filename } = await teacher.assignmentCsv(id!);
      if (Platform.OS === 'web') {
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } else {
        Alert.alert('CSV listo', `Archivo: ${filename}\n\n${csv.slice(0, 300)}…`);
      }
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo exportar.');
    }
    setExporting(false);
  };

  const setOverride = (subId: string, field: 'score' | 'feedback', value: string) => {
    setOverrides((prev) => ({
      ...prev,
      [subId]: {
        score: prev[subId]?.score ?? '',
        feedback: prev[subId]?.feedback ?? '',
        [field]: value,
      },
    }));
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <TopBar title="Centro de calificación" showBack />
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      </SafeAreaView>
    );
  }

  if (!data) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <TopBar title="Centro de calificación" showBack />
        <Text style={[typography.caption, { padding: 20 }]}>Tarea no encontrada.</Text>
      </SafeAreaView>
    );
  }

  const { assignment, submissions } = data;
  const maxScore = assignment.max_score;
  const submitted = submissions;
  const gradedCount = submissions.filter((s) => s.released === 1).length;
  const draftCount = submissions.filter((s) => s.ai_score !== null && s.released !== 1).length;
  const hasDrafts = draftCount > 0;
  const allPublished = submissions.length > 0 && gradedCount === submissions.length;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar
        title="Centro de calificación"
        showBack
        rightLabel={exporting ? '…' : 'CSV'}
        rightAction={exportCsv}
      />

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 100 }} keyboardShouldPersistTaps="handled">

        {/* Assignment header */}
        <Text style={typography.agentName}>{assignment.title}</Text>
        <Text style={[typography.caption, { marginTop: 4 }]}>
          {gradeFullSecundariaLine(assignment.grade, lt)} · {assignment.subject} · Grupo {assignment.group_name}
        </Text>
        <Text style={[typography.caption, { marginTop: 2, color: colors.accent }]}>
          Máx. {maxScore} pts
        </Text>

        {/* Progress bar */}
        <View style={{
          marginTop: 16,
          marginBottom: 4,
          flexDirection: 'row',
          gap: 10,
        }}>
          {[
            { label: 'Entregadas', value: submissions.length, color: colors.info },
            { label: 'Borradores IA', value: draftCount, color: colors.warning },
            { label: 'Publicadas', value: gradedCount, color: colors.success },
          ].map((s) => (
            <View key={s.label} style={{
              flex: 1,
              backgroundColor: `${s.color}12`,
              borderRadius: radius.md,
              padding: 10,
              alignItems: 'center',
              borderWidth: 1,
              borderColor: `${s.color}30`,
            }}>
              <Text style={{ fontSize: 20, fontWeight: '800', color: s.color }}>{s.value}</Text>
              <Text style={{ fontSize: 10, fontWeight: '600', color: s.color, marginTop: 2 }}>{s.label}</Text>
            </View>
          ))}
        </View>

        {/* Rubric section */}
        <TouchableOpacity
          onPress={() => setShowRubric((v) => !v)}
          style={{
            marginTop: 16,
            marginBottom: 2,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="sparkles" size={14} color={colors.accent} />
            <Text style={[typography.captionBold, { fontSize: 13, color: colors.accent }]}>
              Calificar con IA
            </Text>
          </View>
          <Ionicons
            name={showRubric ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={colors.textMuted}
          />
        </TouchableOpacity>

        {showRubric ? (
          <View style={{
            backgroundColor: colors.accentBg,
            borderRadius: radius.lg,
            padding: 14,
            borderWidth: 1,
            borderColor: `${colors.accent}33`,
            marginBottom: 16,
          }}>
            <Text style={[typography.caption, { marginBottom: 8, lineHeight: 17 }]}>
              Escribe una rúbrica con criterios y puntajes. La IA evaluará todas las entregas pendientes y generará una nota y observaciones por alumno.
            </Text>
            <RubricQuickPrompts onPick={setRubric} />
            <TextInput
              value={rubric}
              onChangeText={setRubric}
              multiline
              numberOfLines={5}
              placeholder="Ej: Comprensión del texto 40pts, desarrollo de ideas 35pts, ortografía 25pts. Descontar puntos si falta evidencia."
              placeholderTextColor={colors.textMuted}
              style={[input, {
                height: 110,
                textAlignVertical: 'top',
                paddingTop: 10,
                backgroundColor: colors.bg,
                marginBottom: 12,
              }]}
            />
            <TouchableOpacity
              onPress={gradeAll}
              disabled={aiGrading || submissions.length === 0}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                backgroundColor: aiGrading ? colors.accentSoft : colors.accent,
                borderRadius: radius.md,
                paddingVertical: 12,
                opacity: submissions.length === 0 ? 0.5 : 1,
              }}
            >
              {aiGrading
                ? <ActivityIndicator size="small" color={colors.bg} />
                : <Ionicons name="sparkles" size={16} color={colors.bg} />}
              <Text style={{ color: colors.bg, fontWeight: '700', fontSize: 14 }}>
                {aiGrading ? 'Calificando…' : `Calificar ${submissions.length} entrega(s) con IA`}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ height: 12 }} />
        )}

        {/* Student submission cards */}
        <Text style={[typography.captionBold, { marginBottom: 10, fontSize: 13 }]}>
          Entregas ({submissions.length})
        </Text>

        {submissions.length === 0 ? (
          <View style={{
            padding: 24,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: colors.border,
            alignItems: 'center',
            gap: 8,
          }}>
            <Ionicons name="document-outline" size={32} color={colors.textMuted} />
            <Text style={[typography.caption, { textAlign: 'center' }]}>
              Ningún alumno ha entregado aún.
            </Text>
          </View>
        ) : (
          submitted.map((sub) => {
            const isExpanded = expanded[sub.id] ?? false;
            const isReleased = sub.released === 1 && sub.status === 'graded';
            const hasDraft = sub.ai_score !== null && sub.released !== 1;
            const displayScore = overrides[sub.id]?.score ?? (hasDraft ? String(sub.ai_score) : (sub.score !== null ? String(sub.score) : ''));
            const displayFeedback = overrides[sub.id]?.feedback ?? sub.ai_feedback ?? sub.feedback ?? '';
            const pairs = parseAnswers(sub.content, assignment.assignment_type, assignment.questions);

            return (
              <View key={sub.id} style={{
                backgroundColor: isReleased ? `${colors.success}08` : colors.bgCard,
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: isReleased ? `${colors.success}30` : hasDraft ? `${colors.warning}40` : colors.border,
                marginBottom: 10,
                overflow: 'hidden',
              }}>
                {/* Card header — always visible */}
                <TouchableOpacity
                  onPress={() => setExpanded((prev) => ({ ...prev, [sub.id]: !isExpanded }))}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    padding: 12,
                    gap: 10,
                  }}
                >
                  <View style={{
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: isReleased ? `${colors.success}20` : `${colors.accent}15`,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                    <Text style={{ fontSize: 13, fontWeight: '800', color: isReleased ? colors.success : colors.accent }}>
                      {sub.nombre[0]}{sub.apellido[0]}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={typography.bodyBold}>{sub.nombre} {sub.apellido}</Text>
                    <StatusBadge sub={sub} maxScore={maxScore} />
                  </View>
                  <Ionicons
                    name={isExpanded ? 'chevron-up' : 'chevron-down'}
                    size={16}
                    color={colors.textMuted}
                  />
                </TouchableOpacity>

                {/* Expanded: answers + grading fields */}
                {isExpanded ? (
                  <View style={{ paddingHorizontal: 12, paddingBottom: 14, gap: 10 }}>

                    {/* Q&A pairs */}
                    <View style={{
                      backgroundColor: colors.bgCardElevated,
                      borderRadius: radius.sm,
                      padding: 10,
                      gap: 8,
                    }}>
                      {pairs.map((pair, i) => (
                        <View key={i}>
                          <Text style={[typography.captionBold, { fontSize: 11, marginBottom: 2 }]}>
                            {assignment.assignment_type === 'qa' ? `P${i + 1}: ` : ''}{pair.q}
                          </Text>
                          <Text style={[typography.body, { fontSize: 13, lineHeight: 19 }]}>{pair.a}</Text>
                        </View>
                      ))}
                    </View>

                    {/* Score + feedback (editable if has draft or released) */}
                    {(hasDraft || isReleased) ? (
                      <>
                        {hasDraft ? (
                          <View style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 6,
                            backgroundColor: `${colors.warning}15`,
                            borderRadius: radius.sm,
                            padding: 8,
                          }}>
                            <Ionicons name="sparkles" size={13} color={colors.warning} />
                            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.warning }}>
                              Sugerencia IA: {sub.ai_score}/{maxScore}
                            </Text>
                          </View>
                        ) : null}

                        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                          <View style={{ flex: 1 }}>
                            <Text style={[typography.captionBold, { marginBottom: 4 }]}>
                              Calificación (/{maxScore})
                            </Text>
                            <TextInput
                              value={displayScore}
                              onChangeText={(v) => setOverride(sub.id, 'score', v)}
                              keyboardType="numeric"
                              editable={!isReleased}
                              style={[input, {
                                opacity: isReleased ? 0.6 : 1,
                                backgroundColor: isReleased ? colors.bgCardElevated : colors.bg,
                              }]}
                              placeholder={`0 – ${maxScore}`}
                              placeholderTextColor={colors.textMuted}
                            />
                          </View>
                        </View>

                        <View>
                          <Text style={[typography.captionBold, { marginBottom: 4 }]}>
                            Observaciones {hasDraft ? '(editables)' : ''}
                          </Text>
                          <TextInput
                            value={displayFeedback}
                            onChangeText={(v) => setOverride(sub.id, 'feedback', v)}
                            multiline
                            editable={!isReleased}
                            numberOfLines={3}
                            style={[input, {
                              height: 80,
                              textAlignVertical: 'top',
                              paddingTop: 8,
                              opacity: isReleased ? 0.6 : 1,
                              backgroundColor: isReleased ? colors.bgCardElevated : colors.bg,
                            }]}
                            placeholder="Comentario para el alumno…"
                            placeholderTextColor={colors.textMuted}
                          />
                        </View>

                        {isReleased ? (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Ionicons name="checkmark-circle" size={14} color={colors.success} />
                            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.success }}>
                              Nota publicada al alumno
                            </Text>
                          </View>
                        ) : null}
                      </>
                    ) : (
                      <Text style={[typography.caption, { color: colors.textMuted, fontStyle: 'italic' }]}>
                        Usa "Calificar con IA" arriba para generar una nota.
                      </Text>
                    )}
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Sticky bottom action bar */}
      {!allPublished && submissions.length > 0 ? (
        <View style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          backgroundColor: colors.bg,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          padding: 14,
          paddingBottom: 20,
          flexDirection: 'row',
          gap: 10,
        }}>
          <TouchableOpacity
            onPress={exportCsv}
            disabled={exporting}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingVertical: 12,
              paddingHorizontal: 16,
              borderRadius: radius.md,
              borderWidth: 1.5,
              borderColor: colors.accent,
            }}
          >
            {exporting
              ? <ActivityIndicator size="small" color={colors.accent} />
              : <Ionicons name="download-outline" size={18} color={colors.accent} />}
            <Text style={{ color: colors.accent, fontWeight: '700' }}>CSV</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={publishAll}
            disabled={publishing || !hasDrafts}
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              paddingVertical: 12,
              borderRadius: radius.md,
              backgroundColor: hasDrafts ? colors.accent : colors.bgCardElevated,
              opacity: publishing ? 0.7 : 1,
            }}
          >
            {publishing
              ? <ActivityIndicator size="small" color={colors.bg} />
              : <Ionicons name="send-outline" size={18} color={hasDrafts ? colors.bg : colors.textMuted} />}
            <Text style={{
              color: hasDrafts ? colors.bg : colors.textMuted,
              fontWeight: '700',
              fontSize: 14,
            }}>
              {publishing ? 'Publicando…' : `Publicar ${draftCount} nota(s)`}
            </Text>
          </TouchableOpacity>
        </View>
      ) : allPublished ? (
        <View style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          backgroundColor: colors.bg,
          borderTopWidth: 1,
          borderTopColor: `${colors.success}30`,
          padding: 14,
          paddingBottom: 20,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="checkmark-circle" size={18} color={colors.success} />
            <Text style={{ color: colors.success, fontWeight: '700' }}>
              Todas las notas publicadas
            </Text>
          </View>
          <TouchableOpacity
            onPress={exportCsv}
            disabled={exporting}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingVertical: 10,
              paddingHorizontal: 14,
              borderRadius: radius.md,
              borderWidth: 1.5,
              borderColor: colors.accent,
            }}
          >
            {exporting
              ? <ActivityIndicator size="small" color={colors.accent} />
              : <Ionicons name="download-outline" size={16} color={colors.accent} />}
            <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>Exportar CSV</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
