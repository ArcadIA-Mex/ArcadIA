import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, ScrollView, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { colors, input, typography } from '@/constants/theme';
import { student, type AssignmentQuestion, type AssignmentSubmitResult, type StudentAssignmentDetail } from '@/lib/api';
import { gradeFullSecundariaLine } from '@/constants/spanishText';
import { useLang } from '@/providers/LanguageProvider';

function isChoiceQuestion(q: AssignmentQuestion): boolean {
  return q.type === 'mcq' || q.type === 'true_false';
}

/**
 * mcq/true_false render as tappable options — a free-text box for these was
 * the whole bug: a teacher who asked for "4 preguntas MCQ" got four writing
 * prompts because the app had no way to present or capture a chosen option.
 */
function OptionPicker({
  options, value, onSelect,
}: {
  options: string[];
  value: string;
  onSelect: (opt: string) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      {options.map((opt, i) => {
        const selected = value === opt;
        return (
          <TouchableOpacity
            key={i}
            onPress={() => onSelect(opt)}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 10,
              padding: 12, borderRadius: 10,
              borderWidth: 1.5,
              borderColor: selected ? colors.accent : colors.border,
              backgroundColor: selected ? colors.accentBg : colors.bgCard,
            }}
          >
            <View style={{
              width: 20, height: 20, borderRadius: 10, borderWidth: 2,
              borderColor: selected ? colors.accent : colors.border,
              alignItems: 'center', justifyContent: 'center',
            }}>
              {selected ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent }} /> : null}
            </View>
            <Text style={[typography.body, { flex: 1, fontSize: 14 }]}>{opt}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function parseAnswers(content: string | null, count: number): string[] {
  if (!content) return Array(count).fill('');
  try {
    const parsed = JSON.parse(content) as { answers?: string[] };
    if (Array.isArray(parsed.answers)) {
      const a = parsed.answers.map((x) => String(x ?? ''));
      while (a.length < count) a.push('');
      return a.slice(0, count);
    }
  } catch { /* plain text */ }
  return Array(count).fill('');
}

export default function StudentTarea() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t: lt } = useLang();
  const [item, setItem] = useState<StudentAssignmentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState('');
  const [answers, setAnswers] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const isQA = item?.assignment_type === 'qa';
  const questionCount = item?.questions?.length ?? 0;

  const load = useCallback(() => {
    if (!id) return;
    setLoading(true);
    student.assignment(id)
      .then((a) => {
        setItem(a);
        if (a.assignment_type === 'qa') {
          setAnswers(parseAnswers(a.content, a.questions.length));
        } else if (a.content) {
          setContent(a.content);
        }
      })
      .catch(() => setItem(null))
      .finally(() => setLoading(false));
  }, [id]);

  useFocusEffect(load);

  const displayAnswers = useMemo(() => {
    if (!item || !isQA) return [];
    return parseAnswers(item.content, item.questions.length);
  }, [item, isQA]);

  /**
   * Tell the student what actually happened.
   *
   * The old copy always promised "tu maestro calificará…", which was wrong in
   * every branch: the grade may already be released, or grading may have failed.
   */
  const announceSubmission = (res: AssignmentSubmitResult) => {
    if (res.released && res.score !== null) {
      Alert.alert('Entregada y calificada', 'Ya puedes ver tu calificación y los comentarios.');
    } else if (res.grade_pending) {
      Alert.alert('Entregada', 'Tu maestro revisará tu calificación antes de publicarla.');
    } else {
      Alert.alert('Entregada', 'Tu maestro calificará la tarea cuando revise las entregas.');
    }
  };

  const submit = async () => {
    if (!id) return;
    if (isQA) {
      const trimmed = answers.slice(0, questionCount).map((a) => a.trim());
      if (trimmed.length !== questionCount || trimmed.some((a) => !a)) {
        Alert.alert('Incompleto', 'Responde todas las preguntas antes de entregar.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await student.submitAssignment(id, { answers: trimmed });
        announceSubmission(res);
        load();
      } catch (e: unknown) {
        Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo entregar.');
      }
      setSubmitting(false);
    } else {
      if (!content.trim()) {
        Alert.alert('Vacío', 'Escribe tu respuesta antes de entregar.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await student.submitAssignment(id, { content: content.trim() });
        announceSubmission(res);
        load();
      } catch (e: unknown) {
        Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo entregar.');
      }
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <TopBar title="Tarea" showBack />
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      </SafeAreaView>
    );
  }

  if (!item) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <TopBar title="Tarea" showBack />
        <Text style={[typography.caption, { padding: 20 }]}>Tarea no encontrada.</Text>
      </SafeAreaView>
    );
  }

  const submitted = !!item.submitted_at;
  const maxScore = item.max_score ?? 100;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Tarea" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={typography.bodyBold}>{item.title}</Text>
        <Text style={[typography.caption, { marginTop: 4 }]}>
          {gradeFullSecundariaLine(item.grade, lt)} · {item.subject} · {item.teacher_nombre} {item.teacher_apellido}
        </Text>
        <Text style={[typography.caption, { marginTop: 4, color: colors.accent }]}>
          {isQA ? 'Preguntas y respuestas' : 'Comprensión lectora'} · Máx. {maxScore} pts
        </Text>

        <View style={{
          marginTop: 16, padding: 14, borderRadius: 12,
          backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border,
        }}>
          <Text style={[typography.captionBold, { marginBottom: 8 }]}>Instrucciones</Text>
          <Text style={[typography.body, { lineHeight: 22 }]}>{item.instructions}</Text>
        </View>

        {submitted ? (
          <View style={{ marginTop: 16 }}>
            <Text style={[typography.captionBold, { marginBottom: 8 }]}>Tu entrega</Text>
            {isQA ? (
              item.questions.map((q, i) => {
                const given = displayAnswers[i];
                // Correctness (and the correct answer, for a miss) only shows
                // once the grade is released — the same gate the overall score
                // sits behind. mcq/true_false are graded deterministically and
                // that result exists the moment the student submits, but
                // surfacing it before the teacher releases the grade would
                // reveal grading ahead of that release for these questions
                // while everything else stayed hidden — an inconsistent leak
                // rather than a deliberate exception.
                const graded = item.score !== null;
                const isCorrect = graded && isChoiceQuestion(q) && q.answer
                  ? given?.trim().toLowerCase() === q.answer.trim().toLowerCase()
                  : null;
                return (
                  <View key={i} style={{ marginBottom: 12 }}>
                    <Text style={typography.captionBold}>{i + 1}. {q.text}</Text>
                    <Text style={[typography.body, { marginTop: 4, lineHeight: 22 }]}>
                      {given || '(sin respuesta)'}
                    </Text>
                    {isCorrect !== null ? (
                      <Text style={[typography.caption, { marginTop: 2, color: isCorrect ? colors.accent : colors.danger }]}>
                        {isCorrect ? 'Correcta' : `Incorrecta — la respuesta correcta era: "${q.answer}"`}
                      </Text>
                    ) : null}
                  </View>
                );
              })
            ) : (
              <Text style={[typography.body, { lineHeight: 22 }]}>{item.content}</Text>
            )}
            {item.score !== null ? (
              <Text style={[typography.bodyBold, { marginTop: 12, color: colors.accent }]}>
                Calificación: {item.score}/{maxScore}
                {item.feedback ? `\n${item.feedback}` : ''}
              </Text>
            ) : item.grade_pending ? (
              <Text style={[typography.caption, { marginTop: 8, color: colors.textMuted }]}>
                Calificada — tu maestro publicará la nota pronto.
              </Text>
            ) : (
              <Text style={[typography.caption, { marginTop: 8, color: colors.textMuted }]}>
                Pendiente de calificación por tu maestro.
              </Text>
            )}
          </View>
        ) : isQA ? (
          <>
            {item.questions.map((q, i) => (
              <View key={i} style={{ marginTop: 20 }}>
                <Text style={[typography.captionBold, { marginBottom: 8 }]}>
                  {i + 1}. {q.text}
                </Text>
                {isChoiceQuestion(q) ? (
                  <OptionPicker
                    options={q.options ?? []}
                    value={answers[i] ?? ''}
                    onSelect={(opt) => {
                      setAnswers((prev) => {
                        const next = [...prev];
                        next[i] = opt;
                        return next;
                      });
                    }}
                  />
                ) : (
                  <TextInput
                    value={answers[i] ?? ''}
                    onChangeText={(v) => {
                      setAnswers((prev) => {
                        const next = [...prev];
                        next[i] = v;
                        return next;
                      });
                    }}
                    placeholder={q.type === 'fill_blank' ? 'Completa el espacio…' : 'Escribe tu respuesta...'}
                    placeholderTextColor={colors.textMuted}
                    multiline
                    numberOfLines={4}
                    style={[input, { minHeight: 100, textAlignVertical: 'top', paddingTop: 12 }]}
                  />
                )}
              </View>
            ))}
            <TouchableOpacity
              onPress={submit}
              disabled={submitting}
              style={{
                marginTop: 24,
                padding: 16,
                borderRadius: 12,
                backgroundColor: colors.accent,
                alignItems: 'center',
                opacity: submitting ? 0.7 : 1,
              }}
            >
              <Text style={{ fontWeight: '800', color: '#000', fontSize: 16 }}>
                {submitting ? 'Entregando…' : 'Entregar tarea'}
              </Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <Text style={[typography.captionBold, { marginTop: 20, marginBottom: 8 }]}>Tu respuesta</Text>
            <TextInput
              value={content}
              onChangeText={setContent}
              placeholder="Escribe tu ensayo o respuesta..."
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={10}
              style={[input, { height: 200, textAlignVertical: 'top', paddingTop: 12 }]}
            />
            <TouchableOpacity
              onPress={submit}
              disabled={submitting}
              style={{
                marginTop: 20,
                padding: 16,
                borderRadius: 12,
                backgroundColor: colors.accent,
                alignItems: 'center',
                opacity: submitting ? 0.7 : 1,
              }}
            >
              <Text style={{ fontWeight: '800', color: '#000', fontSize: 16 }}>
                {submitting ? 'Entregando…' : 'Entregar tarea'}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
