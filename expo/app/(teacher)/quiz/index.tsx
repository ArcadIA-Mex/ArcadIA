import React, { useEffect, useRef, useState } from 'react';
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
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { colors, input, typography } from '@/constants/theme';
import {
  ApiError,
  teacher,
  type BookContextResponse,
  type ClassRow,
  type QuizLanguage,
  type QuizQuestion,
  type QuizResponse,
} from '@/lib/api';
import { EditableQuizPreview } from '@/components/teacher/EditableQuizPreview';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';
import { ClassHierarchyPicker } from '@/components/ClassHierarchyPicker';
import { TeacherCreateHistoryToggle, type TeacherWorkMode } from '@/components/TeacherCreateHistoryToggle';
import { QuizHistoryPanel } from '@/components/teacher/QuizHistoryPanel';
import { useAuth } from '@/providers/AuthProvider';
import { openExamPrintWindow, quizQuestionsToPdf, todayMX } from '@/lib/exportPdf';

const QUESTION_COUNTS = [3, 5, 8, 10] as const;

function showMessage(title: string, message: string) {
  if (Platform.OS === 'web') {
    window.alert(`${title}\n\n${message}`);
  } else {
    Alert.alert(title, message);
  }
}

export default function QuizGenerator() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const { t: lt } = useLang();
  const { user } = useAuth();
  const [mode, setMode] = useState<TeacherWorkMode>(tab === 'history' ? 'history' : 'create');
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classId, setClassId] = useState<string | null>(null);
  const [topic, setTopic] = useState('');
  const [topicWarning, setTopicWarning] = useState<string | null>(null);
  const [topicNotFoundError, setTopicNotFoundError] = useState<{
    message: string;
    availableTopics: string[];
  } | null>(null);
  const [questionCount, setQuestionCount] = useState<3 | 5 | 8 | 10>(5);
  const [questionLang, setQuestionLang] = useState<QuizLanguage>('en');
  const [quiz, setQuiz] = useState<QuizResponse | null>(null);
  const [draftQuestions, setDraftQuestions] = useState<QuizQuestion[]>([]);
  const [bookContext, setBookContext] = useState<BookContextResponse | null>(null);
  const [bookLoading, setBookLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishTarget, setPublishTarget] = useState<ClassRow | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  const selectedClass = classes.find((c) => c.id === classId);
  const targetClass = publishTarget ?? selectedClass;
  const grade = (selectedClass?.grade ?? 7) as 6 | 7 | 8;

  useEffect(() => {
    teacher.classes()
      .then((cls) => setClasses(cls))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedClass) {
      setBookContext(null);
      return;
    }
    setTopicWarning(null);
    setTopicNotFoundError(null);
    setBookLoading(true);
    teacher.bookContext(selectedClass.grade, selectedClass.subject)
      .then(setBookContext)
      .catch(() => setBookContext(null))
      .finally(() => setBookLoading(false));
  }, [selectedClass?.id, selectedClass?.grade, selectedClass?.subject]);

  // Client-side topic validation against the already-fetched TOC.
  // Runs on every keystroke; clears the backend error so the card disappears
  // while the teacher is actively editing the topic.
  useEffect(() => {
    setTopicNotFoundError(null);
    if (!bookContext?.toc?.length || !topic.trim()) {
      setTopicWarning(null);
      return;
    }
    const norm = (s: string) =>
      s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, ' ').trim();
    const words = norm(topic).split(/\s+/).filter((w) => w.length >= 4);
    if (words.length === 0) { setTopicWarning(null); return; }
    const matched = bookContext.toc.some((item) => {
      const unitNorm = norm(item.unit_name.trim());
      return words.some((w) => unitNorm.includes(w));
    });
    setTopicWarning(
      matched ? null : 'Este tema no aparece en el índice del libro. El quiz podría no corresponder al curriculum SEP.',
    );
  }, [topic, bookContext]);

  const generate = async () => {
    if (!topic.trim()) {
      showMessage('Tema requerido', 'Escribe un tema antes de generar.');
      return;
    }
    if (!selectedClass) {
      showMessage('Clase requerida', 'Selecciona año, sección y materia antes de generar.');
      return;
    }
    if (!bookContext?.chunkCount) {
      showMessage(
        'Sin libro',
        `No hay contenido del libro para ${selectedClass.subject} en este grado. El administrador debe ingresar el PDF.`,
      );
      return;
    }
    setLoading(true);
    setQuiz(null);
    setDraftQuestions([]);
    setPublishTarget(null);
    setTopicNotFoundError(null);
    try {
      const result = await teacher.quiz(
        topic.trim(),
        grade,
        selectedClass.subject,
        questionCount,
        questionLang,
      );
      const valid = result.questions?.filter((q) => q.pregunta && q.opciones?.length >= 2) ?? [];
      if (valid.length === 0) {
        showMessage('Sin preguntas', 'No se encontró suficiente contenido en el libro para ese tema. Prueba con otro tema o palabras del libro.');
        return;
      }
      setPublishTarget(selectedClass);
      setDraftQuestions(valid);
      setQuiz({ ...result, questions: valid });
      setTimeout(() => scrollRef.current?.scrollTo({ y: 0, animated: true }), 100);
    } catch (e: unknown) {
      if (e instanceof ApiError && (e.body as Record<string, unknown>)?.topicNotFound) {
        const body = e.body as { error?: string; availableTopics?: string[] };
        setTopicNotFoundError({
          message: body.error ?? e.message,
          availableTopics: body.availableTopics ?? [],
        });
      } else {
        const msg = e instanceof ApiError ? e.message : 'No se pudo generar el quiz.';
        showMessage('Error', msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const publish = async () => {
    if (!quiz) return;
    if (!targetClass) {
      showMessage(
        'Clase no seleccionada',
        'Vuelve atrás (Nuevo), elige año → sección → materia, genera de nuevo y luego publica.',
      );
      return;
    }
    setPublishing(true);
    try {
      const toPublish = draftQuestions.filter(
        (q) => q.pregunta.trim() && q.opciones.filter((o) => o.trim()).length >= 2 && q.respuesta.trim(),
      );
      if (toPublish.length === 0) {
        showMessage('Quiz incompleto', 'Cada pregunta necesita texto, al menos 2 opciones y una respuesta correcta.');
        setPublishing(false);
        return;
      }
      const meta = await teacher.publishQuiz({
        classId: targetClass.id,
        questions: toPublish.map((q) => ({
          ...q,
          opciones: q.opciones.map((o) => o.trim()).filter(Boolean).slice(0, 4),
        })),
      });
      setPublishing(false);
      reset();
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      showMessage(
        'Quiz publicado',
        `${gradeFullSecundariaLine(meta.grade, lt)} · ${meta.subject} · Grupo ${meta.group_name} · Quiz ${meta.quiz_number}\n\nTus alumnos lo verán en la pestaña Trabajo.`,
      );
    } catch (e: unknown) {
      setPublishing(false);
      const msg = e instanceof ApiError
        ? e.message
        : e instanceof Error
          ? e.message
          : 'No se pudo publicar. ¿Está el servidor en marcha (puerto 3001)?';
      showMessage('Error al publicar', msg);
    }
  };

  const reset = () => {
    setQuiz(null);
    setDraftQuestions([]);
    setTopic('');
    setPublishTarget(null);
    // Scroll back to the top so the class picker and topic input are visible.
    // Without this the ScrollView stays at the bottom of the quiz preview,
    // showing only the disabled generate button — which looks like a freeze.
    setTimeout(() => scrollRef.current?.scrollTo({ y: 0, animated: false }), 50);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar
        title="Quizzes"
        showBack
        rightLabel={mode === 'create' && quiz ? 'Nuevo' : undefined}
        rightAction={mode === 'create' && quiz ? reset : undefined}
      />
      <TeacherCreateHistoryToggle
        mode={mode}
        onChange={setMode}
        createLabel="Crear quiz"
        historyLabel="Historial"
      />
      {mode === 'history' ? (
        <View style={{ flex: 1 }}>
          <QuizHistoryPanel lt={lt} active />
        </View>
      ) : (
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 48, flexGrow: 1 }}
      >
        {!quiz ? (
          <>
            <Text style={[typography.caption, { marginBottom: 20 }]}>
              Escribe un tema: las preguntas se generan a partir del libro de la materia, no de forma aleatoria.
            </Text>

            <ClassHierarchyPicker
              classes={classes}
              classId={classId}
              onSelectClass={setClassId}
              lt={lt}
              yearLabel="Año"
              sectionLabel="Sección"
              subjectLabel="Materia"
            />

            {selectedClass ? (
              bookLoading ? (
                <ActivityIndicator color={colors.accent} style={{ marginBottom: 12 }} />
              ) : bookContext && bookContext.chunkCount > 0 ? (
                <View style={{
                  marginBottom: 16, padding: 12, borderRadius: 10,
                  backgroundColor: colors.accentBg, borderWidth: 1, borderColor: colors.accent,
                }}>
                  <Text style={[typography.captionBold, { color: colors.accent, fontSize: 11 }]}>
                    Libro de la materia
                  </Text>
                  <Text style={[typography.caption, { marginTop: 4 }]}>
                    {bookContext.books.join(' · ') || selectedClass.subject}
                  </Text>
                </View>
              ) : (
                <View style={{
                  marginBottom: 16, padding: 12, borderRadius: 10,
                  backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#ef4444',
                }}>
                  <Text style={{ fontSize: 12, color: '#dc2626' }}>
                    No hay libro cargado para {selectedClass.subject}. Contacta al administrador.
                  </Text>
                </View>
              )
            ) : null}

            <Text style={[typography.captionBold, { marginBottom: 8 }]}>
              Question language
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
              {([
                { id: 'en' as const, label: 'English' },
                { id: 'es' as const, label: 'Español' },
              ]).map(({ id, label }) => {
                const active = questionLang === id;
                return (
                  <TouchableOpacity
                    key={id}
                    onPress={() => setQuestionLang(id)}
                    style={{
                      flex: 1,
                      paddingVertical: 10,
                      borderRadius: 10,
                      alignItems: 'center',
                      backgroundColor: active ? colors.accent : colors.bgCard,
                      borderWidth: 1,
                      borderColor: active ? colors.accent : colors.border,
                    }}
                  >
                    <Text style={{ fontWeight: '700', color: active ? '#000' : colors.textSecondary }}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[typography.captionBold, { marginBottom: 6 }]}>
              Topic (book content is in Spanish; questions use the language above)
            </Text>
            <TextInput
              value={topic}
              onChangeText={(t) => { setTopic(t); setTopicNotFoundError(null); }}
              placeholder={questionLang === 'en' ? 'e.g. reading comprehension, text commentary' : 'Ej. comprensión lectora, comentario de textos'}
              placeholderTextColor={colors.textMuted}
              style={[
                input,
                { marginBottom: 10, height: undefined, paddingVertical: 14 },
              ]}
              multiline
              numberOfLines={2}
            />

            {/* TOC chips — tap to fill topic from the book's actual index */}
            {bookContext?.toc && bookContext.toc.length > 0 && (
              <View style={{ marginBottom: 12 }}>
                <Text style={[typography.caption, { marginBottom: 6, color: colors.textMuted }]}>
                  Temas del índice · toca para elegir
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 6, paddingBottom: 4 }}
                >
                  {bookContext.toc
                    // Top-level units only. `depth` replaces the old
                    // leading-space convention; rows imported before that
                    // change fall back to the string check.
                    .filter((item) =>
                      item.depth != null ? item.depth === 1 : !item.unit_name.startsWith(' '),
                    )
                    .slice(0, 20)
                    .map((item, i) => {
                      const name = item.unit_name.trim();
                      const active = topic.trim() === name;
                      return (
                        <TouchableOpacity
                          key={i}
                          onPress={() => { setTopic(name); setTopicWarning(null); setTopicNotFoundError(null); }}
                          style={{
                            backgroundColor: active ? colors.accent : colors.bgCardElevated,
                            borderRadius: 20,
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderWidth: 1,
                            borderColor: active ? colors.accent : colors.border,
                          }}
                        >
                          <Text
                            style={{ fontSize: 12, fontWeight: '600', color: active ? '#000' : colors.textSecondary }}
                            numberOfLines={1}
                          >
                            {name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                </ScrollView>
              </View>
            )}

            {/* Soft warning: typed topic not found in TOC (client-side check) */}
            {topicWarning && !topicNotFoundError && (
              <View style={{
                marginBottom: 10, padding: 10, borderRadius: 8,
                backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#F59E0B',
              }}>
                <Text style={{ fontSize: 12, color: '#92400E' }}>⚠️ {topicWarning}</Text>
              </View>
            )}

            {/* Hard error: backend confirmed topic is not in corpus */}
            {topicNotFoundError && (
              <View style={{
                marginBottom: 12, padding: 14, borderRadius: 10,
                backgroundColor: '#FEF2F2', borderWidth: 1.5, borderColor: '#EF4444',
              }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#DC2626', marginBottom: 6 }}>
                  Tema no disponible
                </Text>
                <Text style={{ fontSize: 12, color: '#7F1D1D', marginBottom: topicNotFoundError.availableTopics.length > 0 ? 10 : 0 }}>
                  {topicNotFoundError.message}
                </Text>
                {topicNotFoundError.availableTopics.length > 0 && (
                  <>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#DC2626', marginBottom: 6 }}>
                      Temas disponibles:
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {topicNotFoundError.availableTopics.slice(0, 10).map((t, i) => (
                        <TouchableOpacity
                          key={i}
                          onPress={() => { setTopic(t); setTopicNotFoundError(null); setTopicWarning(null); }}
                          style={{
                            backgroundColor: '#FECACA', borderRadius: 16,
                            paddingHorizontal: 10, paddingVertical: 4,
                            borderWidth: 1, borderColor: '#FCA5A5',
                          }}
                        >
                          <Text style={{ fontSize: 11, color: '#7F1D1D', fontWeight: '600' }}>{t}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </>
                )}
              </View>
            )}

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
              disabled={loading || !topic.trim() || !classId || !bookContext?.chunkCount}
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
        ) : quiz.questions.length === 0 ? (
          <Text style={typography.caption}>No hay preguntas para mostrar.</Text>
        ) : (
          <>
            {targetClass ? (
              <View style={{
                marginBottom: 12, padding: 12, borderRadius: 10,
                backgroundColor: colors.accentBg, borderWidth: 1, borderColor: colors.accent,
              }}>
                <Text style={[typography.captionBold, { color: colors.accent, fontSize: 11 }]}>
                  Publicar para
                </Text>
                <Text style={[typography.bodyBold, { marginTop: 4, fontSize: 13 }]}>
                  {gradeFullSecundariaLine(targetClass.grade, lt)} · {targetClass.subject} · Sección {targetClass.group_name}
                </Text>
              </View>
            ) : (
              <View style={{
                marginBottom: 12, padding: 12, borderRadius: 10,
                backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#ef4444',
              }}>
                <Text style={{ fontSize: 12, color: '#dc2626', fontWeight: '600' }}>
                  No hay clase seleccionada. Pulsa «Nuevo», elige materia y genera de nuevo.
                </Text>
              </View>
            )}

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
                  {gradeFullSecundariaLine(quiz.grade, lt)}
                  {quiz.books?.length ? ` · ${quiz.books[0]}` : ''}
                  {' · '}{draftQuestions.length} preguntas
                </Text>
              </View>
            </View>

            <EditableQuizPreview
              questions={draftQuestions}
              onChange={setDraftQuestions}
              language={quiz.language ?? questionLang}
            />

            <TouchableOpacity
              onPress={publish}
              disabled={publishing || !targetClass}
              style={{
                marginTop: 8,
                padding: 16,
                borderRadius: 12,
                alignItems: 'center',
                backgroundColor: targetClass ? colors.accent : colors.bgCardElevated,
                opacity: publishing ? 0.7 : 1,
              }}
            >
              {publishing ? (
                <ActivityIndicator color="#000" size="small" />
              ) : (
                <Text style={{ color: '#000', fontWeight: '800', fontSize: 15 }}>
                  Publicar para alumnos
                </Text>
              )}
            </TouchableOpacity>

            {/* ── Export quiz as PDF ── */}
            <TouchableOpacity
              onPress={() => {
                if (!quiz || draftQuestions.length === 0) {
                  Alert.alert('Sin preguntas', 'No hay preguntas para exportar.');
                  return;
                }
                const pointsEach = draftQuestions.length > 0
                  ? Math.round(100 / draftQuestions.length)
                  : 10;
                const teacherName = [user?.nombre, user?.apellido].filter(Boolean).join(' ');
                openExamPrintWindow({
                  docType: 'QUIZ',
                  schoolName: user?.schoolName || '',
                  teacherName,
                  subject: targetClass?.subject || '',
                  grade: targetClass?.grade ? `${targetClass.grade}°` : quiz.grade ? `${quiz.grade}°` : '',
                  group: targetClass?.group_name ? `Sección ${targetClass.group_name}` : '',
                  date: todayMX(),
                  title: quiz.topic || '',
                  instructions: 'Lee cada pregunta con atención y elige la opción correcta.',
                  questions: quizQuestionsToPdf(draftQuestions, pointsEach),
                  showAnswerKey: false,
                  showPoints: true,
                });
              }}
              style={{
                marginTop: 10,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                padding: 14,
                borderRadius: 12,
                borderWidth: 1.5,
                borderColor: colors.accent,
                backgroundColor: `${colors.accent}10`,
              }}
            >
              <Ionicons name="print-outline" size={18} color={colors.accent} />
              <Text style={{ fontWeight: '700', fontSize: 14, color: colors.accent }}>
                {Platform.OS === 'web' ? 'Exportar / Imprimir PDF' : 'Exportar como PDF (web)'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={reset}
              style={{
                marginTop: 10,
                padding: 16,
                borderRadius: 12,
                alignItems: 'center',
                backgroundColor: colors.bgCardElevated,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }}>
                Crear otro quiz
              </Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
      )}
    </SafeAreaView>
  );
}
