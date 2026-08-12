import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator, Alert, ScrollView, Text, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { colors, typography } from '@/constants/theme';
import { student, type StudentQuizDetail } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine, quizNumberLabel } from '@/constants/spanishText';
import { SciMathRenderer, isSciMathSubject } from '@/components/SciMathRenderer';
import { MathInline } from '@/components/MathBlock';

// Quiz options are short strings (e.g. "$2^7$") — SciMathRenderer's card/
// paragraph layout is built for full answer text, not a single MCQ option,
// so render a fully $-wrapped option straight through MathInline instead.
function OptionText({ text, style }: { text: string; style: object }) {
  const trimmed = text.trim();
  const m = trimmed.match(/^\$([^$]+)\$$/);
  if (m) return <MathInline latex={m[1]} />;
  return <Text style={style}>{text}</Text>;
}

function normAnswer(s: string) {
  return s.trim().toLowerCase();
}

function answersMatch(a: string, b: string) {
  if (!a || !b) return false;
  return normAnswer(a) === normAnswer(b);
}

export default function TakeQuiz() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t: lt } = useLang();
  const [quiz, setQuiz] = useState<StudentQuizDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(() => {
    if (!id) return;
    setLoading(true);
    student.quiz(id)
      .then((q) => {
        setQuiz(q);
        if (q.attempt?.answers) {
          const prev: Record<number, string> = {};
          q.attempt.answers.forEach((ans, i) => { prev[i] = ans ?? ''; });
          setAnswers(prev);
        } else {
          const empty: Record<number, string> = {};
          q.questions.forEach((_, i) => { empty[i] = ''; });
          setAnswers(empty);
        }
      })
      .catch(() => setQuiz(null))
      .finally(() => setLoading(false));
  }, [id]);

  useFocusEffect(load);

  const submit = async () => {
    if (!quiz || !id) return;
    const arr = quiz.questions.map((_, i) => answers[i] ?? '');
    if (arr.some((a) => !a.trim())) {
      Alert.alert('Incompleto', 'Responde todas las preguntas antes de enviar.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await student.submitQuiz(id, arr);
      Alert.alert('Quiz enviado', `Obtuviste ${result.score} de ${result.total} (${result.percent}%).`, [
        { text: 'OK', onPress: () => load() },
      ]);
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo enviar.');
    }
    setSubmitting(false);
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <TopBar title="Quiz" showBack />
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      </SafeAreaView>
    );
  }

  if (!quiz) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <TopBar title="Quiz" showBack />
        <Text style={[typography.caption, { padding: 20 }]}>Quiz no encontrado.</Text>
      </SafeAreaView>
    );
  }

  const done = !!quiz.attempt;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={quizNumberLabel(quiz.quiz_number)} showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={[typography.caption, { marginTop: 4 }]}>
          {gradeFullSecundariaLine(quiz.grade, lt)} · {quiz.subject}
        </Text>
        {done && quiz.attempt ? (
          <View style={{
            marginTop: 12, padding: 12, borderRadius: 10,
            backgroundColor: colors.accentBg, borderWidth: 1, borderColor: colors.accent,
          }}>
            <Text style={{ fontWeight: '800', color: colors.accent }}>
              Resultado: {quiz.attempt.score}/{quiz.attempt.total}
              {' '}({quiz.attempt.total > 0 ? Math.round((quiz.attempt.score / quiz.attempt.total) * 100) : 0}%)
            </Text>
            <Text style={[typography.caption, { marginTop: 6 }]}>
              Verde = respuesta correcta · Rojo = tu respuesta incorrecta
            </Text>
          </View>
        ) : null}

        {quiz.questions.map((q, qi) => {
          const studentPick = answers[qi] ?? q.student_answer ?? '';
          const correct = q.respuesta ?? '';
          const questionCorrect = done && answersMatch(studentPick, correct);

          return (
            <View key={qi} style={{
              marginTop: 16, padding: 14, borderRadius: 12,
              backgroundColor: colors.bgCard,
              borderWidth: 1,
              borderColor: done ? (questionCorrect ? '#10B981' : '#ef4444') : colors.border,
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <Text style={{ fontSize: 10, fontWeight: '800', color: colors.accent }}>
                  PREGUNTA {qi + 1}
                </Text>
                {done ? (
                  <View style={{
                    paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6,
                    backgroundColor: questionCorrect ? '#10B98122' : '#ef444422',
                  }}>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: questionCorrect ? '#10B981' : '#ef4444' }}>
                      {questionCorrect ? 'Correcta' : 'Incorrecta'}
                    </Text>
                  </View>
                ) : null}
              </View>
              {isSciMathSubject(quiz.subject) ? (
                <View style={{ marginBottom: 10 }}>
                  <SciMathRenderer content={q.pregunta} fontSize={typography.bodyBold.fontSize} />
                </View>
              ) : (
                <Text style={[typography.bodyBold, { marginBottom: 10 }]}>{q.pregunta}</Text>
              )}
              {q.opciones.map((opt, oi) => {
                const selected = !done && answers[qi] === opt;
                const isCorrect = done && !!correct && answersMatch(opt, correct);
                const isWrongPick = done && !!studentPick && answersMatch(opt, studentPick) && !isCorrect;

                let bg = colors.bgCardElevated;
                let border = colors.border;
                let textColor = colors.textPrimary;
                if (isCorrect) {
                  bg = '#10B98118';
                  border = '#10B981';
                  textColor = '#047857';
                } else if (isWrongPick) {
                  bg = '#ef444418';
                  border = '#ef4444';
                  textColor = '#b91c1c';
                } else if (selected) {
                  bg = colors.accentBg;
                  border = colors.accent;
                }

                return (
                  <TouchableOpacity
                    key={oi}
                    disabled={done}
                    onPress={() => setAnswers((prev) => ({ ...prev, [qi]: opt }))}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      padding: 10,
                      borderRadius: 8,
                      marginBottom: 6,
                      backgroundColor: bg,
                      borderWidth: 1,
                      borderColor: border,
                    }}
                  >
                    <View style={{
                      width: 22, height: 22, borderRadius: 11,
                      alignItems: 'center', justifyContent: 'center',
                      backgroundColor: isCorrect ? '#10B981' : isWrongPick ? '#ef4444' : colors.bgCard,
                      borderWidth: 1,
                      borderColor: isCorrect ? '#10B981' : isWrongPick ? '#ef4444' : colors.border,
                    }}>
                      {isCorrect ? (
                        <Ionicons name="checkmark" size={14} color="#fff" />
                      ) : isWrongPick ? (
                        <Ionicons name="close" size={14} color="#fff" />
                      ) : (
                        <Text style={{ fontWeight: '700', fontSize: 11, color: colors.textMuted }}>
                          {String.fromCharCode(65 + oi)}
                        </Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <OptionText
                        text={opt}
                        style={{ color: textColor, fontWeight: isCorrect || isWrongPick ? '600' : '400' }}
                      />
                    </View>
                  </TouchableOpacity>
                );
              })}
              {done && q.explicacion ? (
                isSciMathSubject(quiz.subject) ? (
                  <View style={{ marginTop: 8 }}>
                    <SciMathRenderer content={q.explicacion} fontSize={typography.caption.fontSize} />
                  </View>
                ) : (
                  <Text style={[typography.caption, { marginTop: 8, fontStyle: 'italic' }]}>{q.explicacion}</Text>
                )
              ) : null}
            </View>
          );
        })}

        {!done ? (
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
              {submitting ? 'Enviando…' : 'Enviar quiz'}
            </Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onPress={() => router.back()}
            style={{
              marginTop: 24,
              padding: 16,
              borderRadius: 12,
              backgroundColor: colors.bgCardElevated,
              borderWidth: 1,
              borderColor: colors.border,
              alignItems: 'center',
            }}
          >
            <Text style={{ fontWeight: '700' }}>Volver</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
