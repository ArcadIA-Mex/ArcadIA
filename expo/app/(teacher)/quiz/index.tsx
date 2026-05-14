import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { colors, input, typography } from '@/constants/theme';
import { teacher, type QuizResponse } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

const GRADES = [6, 7, 8] as const;
const QUESTION_COUNTS = [3, 5, 8, 10] as const;

export default function QuizGenerator() {
  const { t: lt } = useLang();
  const [grade, setGrade] = useState<6 | 7 | 8>(7);
  const [topic, setTopic] = useState('');
  const [questionCount, setQuestionCount] = useState<3 | 5 | 8 | 10>(5);
  const [quiz, setQuiz] = useState<QuizResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const generate = async () => {
    if (!topic.trim()) return;
    setLoading(true);
    setQuiz(null);
    setExpandedIndex(null);
    try {
      const result = await teacher.quiz(topic.trim(), grade, questionCount);
      setQuiz(result);
    } catch {}
    setLoading(false);
  };

  const reset = () => {
    setQuiz(null);
    setTopic('');
    setExpandedIndex(null);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar
        title="Crear Quiz / Tarea"
        showBack
        rightLabel={quiz ? 'Nuevo' : undefined}
        rightAction={quiz ? reset : undefined}
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {!quiz ? (
          <>
            <Text style={[typography.caption, { marginBottom: 20 }]}>
              Genera preguntas de opción múltiple con IA para evaluar a tus alumnos sobre
              cualquier tema del programa.
            </Text>

            {/* Grade selector */}
            <Text style={[typography.captionBold, { marginBottom: 8 }]}>Grado</Text>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
              {GRADES.map((g) => (
                <TouchableOpacity
                  key={g}
                  onPress={() => setGrade(g)}
                  style={{
                    flex: 1,
                    paddingVertical: 10,
                    paddingHorizontal: 6,
                    borderRadius: 10,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: grade === g ? colors.accent + '22' : colors.bgCard,
                    borderWidth: 1,
                    borderColor: grade === g ? colors.accent : colors.border,
                    minHeight: 56,
                  }}
                >
                  <Text
                    style={{
                      color: grade === g ? colors.accent : colors.textMuted,
                      fontWeight: '800',
                      fontSize: 10,
                      textAlign: 'center',
                    }}
                    numberOfLines={3}
                  >
                    {gradeFullSecundariaLine(g, lt)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Topic input */}
            <Text style={[typography.captionBold, { marginBottom: 6 }]}>
              Tema o concepto
            </Text>
            <TextInput
              value={topic}
              onChangeText={setTopic}
              placeholder="Ej. La Revolución Mexicana, Ecuaciones cuadráticas"
              placeholderTextColor={colors.textMuted}
              style={[
                input,
                { marginBottom: 16, height: undefined, paddingVertical: 14 },
              ]}
              multiline
              numberOfLines={2}
            />

            {/* Number of questions */}
            <Text style={[typography.captionBold, { marginBottom: 8 }]}>
              Número de preguntas
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 28 }}>
              {QUESTION_COUNTS.map((n) => (
                <TouchableOpacity
                  key={n}
                  onPress={() => setQuestionCount(n)}
                  style={{
                    flex: 1,
                    padding: 12,
                    borderRadius: 10,
                    alignItems: 'center',
                    backgroundColor:
                      questionCount === n ? colors.accent + '22' : colors.bgCard,
                    borderWidth: 1,
                    borderColor: questionCount === n ? colors.accent : colors.border,
                  }}
                >
                  <Text
                    style={{
                      color: questionCount === n ? colors.accent : colors.textMuted,
                      fontWeight: '700',
                      fontSize: 15,
                    }}
                  >
                    {n}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Generate button */}
            <TouchableOpacity
              onPress={generate}
              disabled={loading || !topic.trim()}
              style={{
                padding: 16,
                borderRadius: 12,
                alignItems: 'center',
                backgroundColor: !topic.trim() ? colors.bgCardElevated : colors.accent,
                opacity: loading ? 0.7 : 1,
                flexDirection: 'row',
                justifyContent: 'center',
                gap: 10,
              }}
            >
              {loading ? (
                <>
                  <ActivityIndicator color="#000" size="small" />
                  <Text
                    style={{ color: '#000', fontWeight: '800', fontSize: 16 }}
                  >
                    Generando quiz...
                  </Text>
                </>
              ) : (
                <>
                  <Ionicons
                    name="sparkles"
                    size={18}
                    color={!topic.trim() ? colors.textMuted : '#000'}
                  />
                  <Text
                    style={{
                      color: !topic.trim() ? colors.textMuted : '#000',
                      fontWeight: '800',
                      fontSize: 16,
                    }}
                  >
                    Generar quiz
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </>
        ) : (
          <>
            {/* Quiz header */}
            <View
              style={{
                backgroundColor: colors.bgCard,
                borderRadius: 12,
                padding: 14,
                borderWidth: 1,
                borderColor: colors.border,
                marginBottom: 16,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 10,
                  backgroundColor: colors.accent + '22',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 1,
                  borderColor: colors.accent + '44',
                }}
              >
                <Ionicons name="document-text" size={22} color={colors.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={typography.bodyBold} numberOfLines={2}>
                  {quiz.topic}
                </Text>
                <Text style={typography.caption}>
                  {gradeFullSecundariaLine(quiz.grade, lt)} · {quiz.questions.length} preguntas
                </Text>
              </View>
            </View>

            <Text style={[typography.caption, { marginBottom: 14, fontStyle: 'italic' }]}>
              Toca una pregunta para ver las opciones y la respuesta correcta.
            </Text>

            {quiz.questions.map((q, i) => (
              <TouchableOpacity
                key={i}
                onPress={() =>
                  setExpandedIndex(expandedIndex === i ? null : i)
                }
                activeOpacity={0.85}
                style={{
                  backgroundColor: colors.bgCard,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor:
                    expandedIndex === i ? colors.accent : colors.border,
                  marginBottom: 10,
                  overflow: 'hidden',
                }}
              >
                <View
                  style={{
                    padding: 14,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 10,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        color: colors.accent,
                        fontSize: 10,
                        fontWeight: '800',
                        marginBottom: 5,
                        letterSpacing: 0.5,
                      }}
                    >
                      PREGUNTA {i + 1}
                    </Text>
                    <Text style={typography.bodyBold}>{q.pregunta}</Text>
                  </View>
                  <Ionicons
                    name={expandedIndex === i ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={colors.textMuted}
                  />
                </View>

                {expandedIndex === i && (
                  <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>
                    <View
                      style={{
                        height: 1,
                        backgroundColor: colors.border,
                        marginBottom: 12,
                      }}
                    />
                    {q.opciones.map((opt, j) => {
                      const isAnswer = opt === q.respuesta;
                      return (
                        <View
                          key={j}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 10,
                            padding: 10,
                            borderRadius: 8,
                            marginBottom: 6,
                            backgroundColor: isAnswer
                              ? '#10B98115'
                              : colors.bgCardElevated,
                            borderWidth: 1,
                            borderColor: isAnswer ? '#10B981' : colors.border,
                          }}
                        >
                          <View
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: 12,
                              backgroundColor: isAnswer
                                ? '#10B981'
                                : colors.bgCard,
                              borderWidth: 1,
                              borderColor: isAnswer
                                ? '#10B981'
                                : colors.border,
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {isAnswer ? (
                              <Ionicons
                                name="checkmark"
                                size={14}
                                color="#000"
                              />
                            ) : (
                              <Text
                                style={{
                                  color: colors.textMuted,
                                  fontSize: 11,
                                  fontWeight: '700',
                                }}
                              >
                                {String.fromCharCode(65 + j)}
                              </Text>
                            )}
                          </View>
                          <Text
                            style={{
                              color: isAnswer
                                ? '#10B981'
                                : colors.textSecondary,
                              fontSize: 14,
                              flex: 1,
                              fontWeight: isAnswer ? '600' : '400',
                            }}
                          >
                            {opt}
                          </Text>
                        </View>
                      );
                    })}

                    {q.explicacion ? (
                      <View
                        style={{
                          marginTop: 8,
                          padding: 10,
                          backgroundColor: colors.bgCardElevated,
                          borderRadius: 8,
                          borderLeftWidth: 3,
                          borderLeftColor: colors.accent,
                        }}
                      >
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 6,
                            marginBottom: 4,
                          }}
                        >
                          <Ionicons
                            name="information-circle"
                            size={14}
                            color={colors.accent}
                          />
                          <Text
                            style={[
                              typography.caption,
                              {
                                color: colors.accent,
                                fontWeight: '700',
                                fontSize: 10,
                              },
                            ]}
                          >
                            EXPLICACIÓN
                          </Text>
                        </View>
                        <Text
                          style={[
                            typography.caption,
                            { fontStyle: 'italic', lineHeight: 18 },
                          ]}
                        >
                          {q.explicacion}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                )}
              </TouchableOpacity>
            ))}

            <TouchableOpacity
              onPress={reset}
              style={{
                marginTop: 8,
                padding: 16,
                borderRadius: 12,
                alignItems: 'center',
                backgroundColor: colors.bgCardElevated,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Text
                style={{
                  color: colors.textPrimary,
                  fontWeight: '700',
                  fontSize: 15,
                }}
              >
                Crear otro quiz
              </Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
