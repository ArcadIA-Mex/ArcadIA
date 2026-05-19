import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, ScrollView, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { colors, input, typography } from '@/constants/theme';
import { student, type StudentAssignmentDetail } from '@/lib/api';
import { gradeFullSecundariaLine } from '@/constants/spanishText';
import { useLang } from '@/providers/LanguageProvider';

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
        await student.submitAssignment(id, { answers: trimmed });
        Alert.alert('Entregada', 'Tu maestro calificará la tarea cuando revise las entregas.');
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
        await student.submitAssignment(id, { content: content.trim() });
        Alert.alert('Entregada', 'Tu maestro calificará la tarea cuando revise las entregas.');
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
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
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
              item.questions.map((q, i) => (
                <View key={i} style={{ marginBottom: 12 }}>
                  <Text style={typography.captionBold}>{i + 1}. {q.text}</Text>
                  <Text style={[typography.body, { marginTop: 4, lineHeight: 22 }]}>
                    {displayAnswers[i] || '(sin respuesta)'}
                  </Text>
                </View>
              ))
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
                <TextInput
                  value={answers[i] ?? ''}
                  onChangeText={(v) => {
                    setAnswers((prev) => {
                      const next = [...prev];
                      next[i] = v;
                      return next;
                    });
                  }}
                  placeholder="Escribe tu respuesta..."
                  placeholderTextColor={colors.textMuted}
                  multiline
                  numberOfLines={4}
                  style={[input, { minHeight: 100, textAlignVertical: 'top', paddingTop: 12 }]}
                />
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
