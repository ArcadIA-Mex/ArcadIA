import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { colors, input, typography } from '@/constants/theme';
import { confirmAction, showAlert } from '@/lib/alert';
import {
  teacher,
  type AssignmentSubmissionsResponse,
  type AssignmentType,
} from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';
import { RubricQuickPrompts } from '@/components/teacher/RubricQuickPrompts';

type GradingMode = 'manual' | 'ai' | null;

function formatSubmissionContent(
  content: string,
  type: AssignmentType,
  questions: { text: string }[],
): string {
  if (type !== 'qa') return content;
  try {
    const { answers } = JSON.parse(content) as { answers: string[] };
    return questions
      .map((q, i) => `${i + 1}. ${q.text}\n→ ${answers[i]?.trim() || '(sin respuesta)'}`)
      .join('\n\n');
  } catch {
    return content;
  }
}

export default function TareaDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t: lt } = useLang();
  const [deleting, setDeleting] = useState(false);
  const [data, setData] = useState<AssignmentSubmissionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [gradingId, setGradingId] = useState<string | null>(null);
  const [gradeForms, setGradeForms] = useState<Record<string, { score: string; feedback: string }>>({});
  const [gradingMode, setGradingMode] = useState<GradingMode>(null);
  const [rubric, setRubric] = useState('');
  const [aiGrading, setAiGrading] = useState(false);
  // The rubric box collapses once drafts already exist (nothing new to enter),
  // but must stay reachable — it used to be gated on "no submission has an
  // ai_score yet", which is false for virtually every real assignment because
  // every submission is auto-drafted with a fallback rubric the instant a
  // student submits. That made this box, and the button inside it, permanently
  // unreachable: the one thing the teacher opens this screen to do.
  const [showRubric, setShowRubric] = useState(true);

  const load = useCallback(() => {
    if (!id) return;
    setLoading(true);
    teacher.assignmentSubmissions(id)
      .then((res) => {
        setData(res);
        if (res.assignment.rubric) setRubric(res.assignment.rubric);
        // A draft is "graded but not released" (released !== 1) — not
        // status === 'pending'. Grading always flips status to 'graded' the
        // instant ai_score is set, so that combination could never be true;
        // it silently hid every already-computed AI draft from this screen.
        const hasAiDrafts = res.submissions.some((s) => s.ai_score !== null && s.released !== 1);
        if (hasAiDrafts) {
          setGradingMode('ai');
          setShowRubric(false);
        }
      })
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [id]);

  useFocusEffect(load);

  const maxScore = data?.assignment.max_score ?? 100;

  const grade = async (submissionId: string) => {
    const form = gradeForms[submissionId] ?? { score: '', feedback: '' };
    const score = Number(form.score);
    if (Number.isNaN(score) || score < 0 || score > maxScore) {
      showAlert('Calificación', `Ingresa un número entre 0 y ${maxScore}.`);
      return;
    }
    setGradingId(submissionId);
    try {
      await teacher.gradeSubmission(submissionId, score, form.feedback.trim() || undefined, true);
      setGradeForms((prev) => {
        const next = { ...prev };
        delete next[submissionId];
        return next;
      });
      load();
    } catch (e: unknown) {
      showAlert('Error', e instanceof Error ? e.message : 'No se pudo guardar.');
    }
    setGradingId(null);
  };

  const deleteAssignment = async () => {
    if (!id) return;
    const ok = await confirmAction(
      'Eliminar tarea',
      `¿Eliminar "${data?.assignment.title ?? 'esta tarea'}"? Se borrarán todas las entregas.`,
    );
    if (!ok) return;

    setDeleting(true);
    try {
      await teacher.deletePublishedAssignment(id);
      router.back();
    } catch (e: unknown) {
      showAlert('Error', e instanceof Error ? e.message : 'No se pudo eliminar.');
      setDeleting(false);
    }
  };

  const confirmAi = async (submissionId: string) => {
    const sub = data?.submissions.find((s) => s.id === submissionId);
    const form = gradeForms[submissionId];
    const score = form?.score !== undefined && form.score !== ''
      ? Number(form.score)
      : (sub?.ai_score ?? NaN);
    if (Number.isNaN(score)) {
      showAlert('Calificación', 'Revisa la calificación antes de confirmar.');
      return;
    }
    setGradingId(submissionId);
    try {
      await teacher.confirmSubmissionGrade(
        submissionId,
        score,
        form?.feedback?.trim() || sub?.ai_feedback || undefined,
      );
      load();
    } catch (e: unknown) {
      showAlert('Error', e instanceof Error ? e.message : 'No se pudo confirmar.');
    }
    setGradingId(null);
  };

  const runAiGrade = async () => {
    if (!id || !rubric.trim()) {
      showAlert('Rúbrica requerida', 'Escribe la rúbrica con criterios y puntos antes de calificar con IA.');
      return;
    }
    setAiGrading(true);
    try {
      const result = await teacher.aiGradeAssignment(id, rubric.trim(), maxScore);
      setGradingMode('ai');
      showAlert(
        'IA completada',
        `Se evaluaron ${result.graded} entrega(s) según tu rúbrica. Revisa cada borrador y confirma para publicar.`,
      );
      load();
    } catch (e: unknown) {
      showAlert('Error', e instanceof Error ? e.message : 'No se pudo calificar con IA.');
    }
    setAiGrading(false);
  };

  const setForm = (submissionId: string, field: 'score' | 'feedback', value: string) => {
    setGradeForms((prev) => ({
      ...prev,
      [submissionId]: {
        score: prev[submissionId]?.score ?? '',
        feedback: prev[submissionId]?.feedback ?? '',
        [field]: value,
      },
    }));
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <TopBar title="Tarea" showBack />
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      </View>
    );
  }

  if (!data) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <TopBar title="Tarea" showBack />
        <Text style={[typography.caption, { padding: 20 }]}>Tarea no encontrada.</Text>
      </View>
    );
  }

  const { assignment, submissions } = data;
  // "Needs the teacher's attention" means not yet released — not literally
  // status === 'pending', which flips to 'graded' the moment any grading
  // (auto-draft or explicit) succeeds, well before the teacher has reviewed
  // or published anything.
  const pendingSubmissions = submissions.filter((s) => s.released !== 1);
  const pendingCount = pendingSubmissions.length;
  const needsModeChoice = pendingCount > 0 && gradingMode === null;

  const typeLabel = assignment.assignment_type === 'qa' ? 'Preguntas y respuestas' : 'Comprensión lectora';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Calificar tarea" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={typography.agentName}>{assignment.title}</Text>
        <Text style={[typography.caption, { marginTop: 6 }]}>
          {gradeFullSecundariaLine(assignment.grade, lt)} · {assignment.subject} · Grupo {assignment.group_name}
        </Text>
        <Text style={[typography.caption, { marginTop: 4, color: colors.accent }]}>
          {typeLabel} · Máx. {maxScore} pts
        </Text>

        {needsModeChoice ? (
          <View style={{
            marginTop: 20,
            padding: 16,
            borderRadius: 12,
            backgroundColor: colors.bgCard,
            borderWidth: 1,
            borderColor: colors.accent,
          }}>
            <Text style={typography.bodyBold}>¿Cómo quieres calificar?</Text>
            <Text style={[typography.caption, { marginTop: 8, marginBottom: 16 }]}>
              Elige un método antes de calificar las {pendingCount} entrega{pendingCount !== 1 ? 's' : ''} pendiente{pendingCount !== 1 ? 's' : ''}.
            </Text>
            <TouchableOpacity
              onPress={() => setGradingMode('manual')}
              style={{
                padding: 14,
                borderRadius: 10,
                backgroundColor: colors.accent,
                alignItems: 'center',
                marginBottom: 10,
              }}
            >
              <Text style={{ fontWeight: '800', color: '#000' }}>Calificación manual</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setGradingMode('ai')}
              style={{
                padding: 14,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: colors.accent,
                alignItems: 'center',
              }}
            >
              <Text style={{ fontWeight: '800', color: colors.accent }}>Calificación con IA (rúbrica)</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {gradingMode === 'ai' && pendingCount > 0 ? (
          <View style={{ marginTop: needsModeChoice ? 0 : 20 }}>
            <TouchableOpacity
              onPress={() => setShowRubric((v) => !v)}
              style={{
                flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                paddingVertical: 8,
              }}
            >
              <Text style={typography.bodyBold}>Rúbrica para la IA</Text>
              <Ionicons name={showRubric ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
            </TouchableOpacity>

            {showRubric ? (
              <View style={{
                padding: 16,
                borderRadius: 12,
                backgroundColor: colors.bgCard,
                borderWidth: 1,
                borderColor: colors.border,
              }}>
                <Text style={[typography.caption, { marginBottom: 12 }]}>
                  La IA calificará estrictamente según estos criterios (máx. {maxScore} pts). Incluye pesos o puntos por criterio.
                </Text>
                <RubricQuickPrompts onPick={setRubric} />
                <TextInput
                  value={rubric}
                  onChangeText={setRubric}
                  placeholder="Ej: Comprensión del texto 40pts, vocabulario 30pts, ortografía 30pts. Resta puntos si falta evidencia del texto."
                  placeholderTextColor={colors.textMuted}
                  multiline
                  numberOfLines={6}
                  style={[input, { height: 130, textAlignVertical: 'top', paddingTop: 10 }]}
                />
                <TouchableOpacity
                  onPress={runAiGrade}
                  disabled={aiGrading}
                  style={{
                    marginTop: 14,
                    padding: 14,
                    borderRadius: 10,
                    backgroundColor: colors.accent,
                    alignItems: 'center',
                    opacity: aiGrading ? 0.6 : 1,
                  }}
                >
                  <Text style={{ fontWeight: '800', color: '#000' }}>
                    {aiGrading ? 'Evaluando con IA…' : 'Evaluar entregas con IA'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setGradingMode(null)} style={{ marginTop: 12 }}>
                  <Text style={[typography.caption, { textAlign: 'center', color: colors.textMuted }]}>
                    Cambiar método
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                onPress={() => setShowRubric(true)}
                style={{
                  padding: 12, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed',
                  borderColor: colors.border, alignItems: 'center',
                }}
              >
                <Text style={[typography.caption, { color: colors.accent, fontWeight: '600' }]}>
                  Volver a calificar con otra rúbrica
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ) : null}

        {gradingMode !== null && !needsModeChoice ? (
          <TouchableOpacity onPress={() => { setGradingMode(null); }} style={{ marginTop: 16 }}>
            <Text style={[typography.caption, { color: colors.accent }]}>
              Cambiar método ({gradingMode === 'manual' ? 'manual' : 'IA'})
            </Text>
          </TouchableOpacity>
        ) : null}

        <Text style={[typography.captionBold, { marginTop: 20, marginBottom: 10 }]}>
          Entregas ({submissions.length})
        </Text>

        {submissions.length === 0 ? (
          <Text style={typography.caption}>Ningún alumno ha entregado aún.</Text>
        ) : (
          submissions.map((s) => {
            const displayContent = formatSubmissionContent(
              s.content,
              assignment.assignment_type,
              assignment.questions,
            );
            const hasAiDraft = s.ai_score !== null && s.released !== 1;
            const isReleased = s.released === 1 && s.status === 'graded';
            const isPending = s.status === 'pending' && !hasAiDraft;

            return (
              <View
                key={s.id}
                style={{
                  backgroundColor: colors.bgCard,
                  borderRadius: 12,
                  padding: 14,
                  borderWidth: 1,
                  borderColor: colors.border,
                  marginBottom: 12,
                }}
              >
                <Text style={typography.bodyBold}>{s.nombre} {s.apellido}</Text>
                <Text style={[typography.caption, { marginTop: 8, lineHeight: 20 }]}>{displayContent}</Text>

                {hasAiDraft && gradingMode === 'ai' ? (
                  <View style={{ marginTop: 12, gap: 8 }}>
                    <Text style={[typography.captionBold, { color: colors.accent }]}>
                      Borrador IA (según rúbrica): {s.ai_score}/{maxScore}
                    </Text>
                    <Text style={typography.caption}>{s.ai_feedback}</Text>
                    <TextInput
                      value={gradeForms[s.id]?.score ?? String(s.ai_score ?? '')}
                      onChangeText={(v) => setForm(s.id, 'score', v)}
                      placeholder={`Calificación 0-${maxScore}`}
                      placeholderTextColor={colors.textMuted}
                      keyboardType="numeric"
                      style={input}
                    />
                    <TextInput
                      value={gradeForms[s.id]?.feedback ?? s.ai_feedback ?? ''}
                      onChangeText={(v) => setForm(s.id, 'feedback', v)}
                      placeholder="Comentario (puedes editar el de la IA)"
                      placeholderTextColor={colors.textMuted}
                      style={[input, { height: 72, textAlignVertical: 'top', paddingTop: 10 }]}
                      multiline
                    />
                    <TouchableOpacity
                      onPress={() => confirmAi(s.id)}
                      disabled={gradingId === s.id}
                      style={{ padding: 12, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center' }}
                    >
                      <Text style={{ fontWeight: '800', color: '#000' }}>
                        {gradingId === s.id ? 'Publicando…' : 'Confirmar y publicar al alumno'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : isReleased ? (
                  <Text style={[typography.captionBold, { marginTop: 10, color: colors.accent }]}>
                    Calificación publicada: {s.score}/{maxScore}
                    {s.feedback ? ` · ${s.feedback}` : ''}
                  </Text>
                ) : isPending && gradingMode === 'manual' ? (
                  <View style={{ marginTop: 12, gap: 8 }}>
                    <TextInput
                      value={gradeForms[s.id]?.score ?? ''}
                      onChangeText={(v) => setForm(s.id, 'score', v)}
                      placeholder={`Calificación 0-${maxScore}`}
                      placeholderTextColor={colors.textMuted}
                      keyboardType="numeric"
                      style={input}
                    />
                    <TextInput
                      value={gradeForms[s.id]?.feedback ?? ''}
                      onChangeText={(v) => setForm(s.id, 'feedback', v)}
                      placeholder="Comentario (opcional)"
                      placeholderTextColor={colors.textMuted}
                      style={[input, { height: 72, textAlignVertical: 'top', paddingTop: 10 }]}
                      multiline
                    />
                    <TouchableOpacity
                      onPress={() => grade(s.id)}
                      disabled={gradingId === s.id}
                      style={{ padding: 12, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center' }}
                    >
                      <Text style={{ fontWeight: '800', color: '#000' }}>
                        {gradingId === s.id ? 'Guardando…' : 'Guardar calificación'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : isPending ? (
                  <Text style={[typography.caption, { marginTop: 10, color: colors.textMuted }]}>
                    {needsModeChoice
                      ? 'Selecciona manual o IA arriba para calificar.'
                      : gradingMode === 'ai'
                        ? 'Completa la rúbrica arriba para evaluar con IA.'
                        : 'Pendiente de calificación.'}
                  </Text>
                ) : s.status === 'graded' ? (
                  <Text style={[typography.caption, { marginTop: 10, color: colors.textMuted }]}>
                    Calificada pero no publicada.
                  </Text>
                ) : null}
              </View>
            );
          })
        )}

        <TouchableOpacity
          onPress={deleteAssignment}
          disabled={deleting}
          style={{
            marginTop: 24,
            padding: 14,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: '#ef4444',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            opacity: deleting ? 0.6 : 1,
          }}
        >
          <Ionicons name="trash-outline" size={20} color="#ef4444" />
          <Text style={{ fontWeight: '700', color: '#ef4444' }}>
            {deleting ? 'Eliminando…' : 'Eliminar tarea'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}
