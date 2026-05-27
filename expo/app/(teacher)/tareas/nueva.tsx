import React, { useEffect, useState } from 'react';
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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { PrimaryButton } from '@/components/ui';
import { TeacherCreateHistoryToggle, type TeacherWorkMode } from '@/components/TeacherCreateHistoryToggle';
import { AssignmentHistoryPanel } from '@/components/teacher/AssignmentHistoryPanel';
import { colors, input, radius, typography } from '@/constants/theme';
import { teacher, type AssignmentType, type ClassRow, type GeneratedQuestion } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { ClassHierarchyPicker } from '@/components/ClassHierarchyPicker';
import { useAuth } from '@/providers/AuthProvider';
import { openExamPrintWindow, assignmentQuestionsToPdf, todayMX } from '@/lib/exportPdf';

const QUICK_PROMPTS = [
  '4 preguntas MCQ',
  '5 preguntas abiertas',
  'Comprensión lectora',
  'Completa los espacios',
  '3 preguntas de análisis',
  '6 preguntas verdadero/falso',
];

export default function TareasScreen() {
  const router = useRouter();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const { t: lt } = useLang();
  const { user } = useAuth();
  const [mode, setMode] = useState<TeacherWorkMode>(tab === 'history' ? 'history' : 'create');

  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classId, setClassId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [aiPrompt, setAiPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState(false);

  const [assignmentType, setAssignmentType] = useState<AssignmentType>('qa');
  const [questions, setQuestions] = useState<GeneratedQuestion[]>([]);
  const [maxScore, setMaxScore] = useState('100');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [saving, setSaving] = useState(false);

  const selected = classes.find((c) => c.id === classId);

  useEffect(() => {
    teacher.classes()
      .then(setClasses)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const appendToPrompt = (chip: string) => {
    setAiPrompt((prev) => {
      if (!prev.trim()) return chip;
      if (prev.trim().endsWith(',') || prev.trim().endsWith('.')) return `${prev} ${chip}`;
      return `${prev}, ${chip.toLowerCase()}`;
    });
  };

  const generate = async () => {
    if (!aiPrompt.trim()) {
      Alert.alert('Describe la tarea', 'Escribe qué tipo de tarea quieres crear para los alumnos.');
      return;
    }
    setGenerating(true);
    try {
      const result = await teacher.generateAssignment({
        prompt: aiPrompt.trim(),
        subject: selected?.subject,
        grade: selected?.grade,
      });
      setAssignmentType(result.assignmentType);
      setQuestions(result.questions);
      setMaxScore(String(result.suggestedMaxScore));
      setDesc(result.instructions);
      if (result.title) setTitle(result.title);
      setGenerated(true);
    } catch (e: unknown) {
      Alert.alert('Error al generar', e instanceof Error ? e.message : 'No se pudo generar la tarea. Intenta con una descripción más específica.');
    } finally {
      setGenerating(false);
    }
  };

  const updateQuestion = (index: number, text: string) => {
    setQuestions((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], text };
      return next;
    });
  };

  const updatePoints = (index: number, pts: string) => {
    const n = Number(pts);
    if (!Number.isNaN(n) && n > 0) {
      setQuestions((prev) => {
        const next = [...prev];
        next[index] = { ...next[index], points: n };
        return next;
      });
    }
  };

  const removeQuestion = (index: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== index));
  };

  const addQuestion = () => {
    setQuestions((prev) => [...prev, { text: '', points: 5 }]);
  };

  const save = async () => {
    if (!classId) {
      Alert.alert('Sin clase', 'Selecciona una clase para publicar la tarea.');
      return;
    }
    if (!desc.trim()) {
      Alert.alert('Instrucciones requeridas', 'Las instrucciones no pueden estar vacías.');
      return;
    }
    const validQuestions = questions.filter((q) => q.text.trim().length > 0);
    if (assignmentType === 'qa' && validQuestions.length === 0) {
      Alert.alert('Sin preguntas', 'Genera o escribe al menos una pregunta.');
      return;
    }
    const ms = Number(maxScore);
    if (Number.isNaN(ms) || ms < 1 || ms > 100) {
      Alert.alert('Puntaje inválido', 'El puntaje máximo debe ser entre 1 y 100.');
      return;
    }

    setSaving(true);
    try {
      const result = await teacher.createAssignment({
        classId,
        title: title.trim() || undefined,
        instructions: desc.trim(),
        assignmentType,
        questions: assignmentType === 'qa' ? validQuestions.map((q) => ({ text: q.text.trim() })) : undefined,
        maxScore: ms,
      });
      router.push(`/(teacher)/tareas/${result.id}` as never);
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo publicar la tarea.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar
        title="Tareas"
        showBack
        rightLabel={mode === 'create' ? (saving ? '…' : 'Publicar') : undefined}
        rightAction={mode === 'create' ? save : undefined}
      />
      <TeacherCreateHistoryToggle
        mode={mode}
        onChange={setMode}
        createLabel="Crear tarea"
        historyLabel="Historial"
      />

      {mode === 'history' ? (
        <View style={{ flex: 1 }}>
          <AssignmentHistoryPanel lt={lt} active />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
          {/* Class picker */}
          {loading ? (
            <ActivityIndicator color={colors.accent} size="small" style={{ marginBottom: 16 }} />
          ) : (
            <ClassHierarchyPicker
              classes={classes}
              classId={classId}
              onSelectClass={setClassId}
              lt={lt}
              yearLabel="Año"
              sectionLabel="Sección"
              subjectLabel="Materia"
            />
          )}
          {selected ? (
            <Text style={[typography.caption, { marginBottom: 16, color: colors.accent }]}>
              Publicarás para: {selected.subject} · Sección {selected.group_name}
            </Text>
          ) : null}

          {/* AI prompt section */}
          <View style={{
            backgroundColor: colors.accentBg,
            borderRadius: radius.lg,
            padding: 16,
            marginBottom: 16,
            borderWidth: 1,
            borderColor: `${colors.accent}33`,
          }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, gap: 6 }}>
              <Ionicons name="sparkles" size={16} color={colors.accent} />
              <Text style={[typography.captionBold, { color: colors.accent, fontSize: 13 }]}>
                Describe la tarea con IA
              </Text>
            </View>
            <Text style={[typography.caption, { marginBottom: 10, lineHeight: 17 }]}>
              Escribe qué quieres crear y la IA generará las preguntas, instrucciones y puntajes automáticamente.
            </Text>

            <TextInput
              value={aiPrompt}
              onChangeText={setAiPrompt}
              placeholder={'Ej: Crea 4 preguntas de opción múltiple sobre fotosíntesis, 5 puntos cada una'}
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={3}
              style={[input, {
                height: 88,
                textAlignVertical: 'top',
                paddingTop: 10,
                marginBottom: 10,
                backgroundColor: colors.bg,
              }]}
            />

            {/* Quick chips */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {QUICK_PROMPTS.map((chip) => (
                  <TouchableOpacity
                    key={chip}
                    onPress={() => appendToPrompt(chip)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: radius.full,
                      borderWidth: 1,
                      borderColor: colors.accent,
                      backgroundColor: colors.bg,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '600', color: colors.accent }}>
                      {chip}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <TouchableOpacity
              onPress={generate}
              disabled={generating}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                backgroundColor: generating ? colors.accentSoft : colors.accent,
                borderRadius: radius.md,
                paddingVertical: 11,
              }}
            >
              {generating ? (
                <ActivityIndicator size="small" color={colors.bg} />
              ) : (
                <Ionicons name="sparkles" size={16} color={colors.bg} />
              )}
              <Text style={{ color: colors.bg, fontWeight: '700', fontSize: 14 }}>
                {generating ? 'Generando tarea…' : 'Generar con IA'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Generated questions preview + edit */}
          {generated && questions.length > 0 ? (
            <View style={{ marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <Text style={[typography.captionBold, { fontSize: 13 }]}>
                  Preguntas generadas ({questions.length})
                </Text>
                <TouchableOpacity onPress={addQuestion} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <Ionicons name="add-circle-outline" size={15} color={colors.accent} />
                  <Text style={[typography.link, { fontSize: 12 }]}>Agregar</Text>
                </TouchableOpacity>
              </View>

              {questions.map((q, i) => (
                <View
                  key={i}
                  style={{
                    backgroundColor: colors.bgCardElevated,
                    borderRadius: radius.md,
                    padding: 12,
                    marginBottom: 8,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                    <Text style={[typography.captionBold, { color: colors.accent }]}>Pregunta {i + 1}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Ionicons name="star-outline" size={12} color={colors.textMuted} />
                        <TextInput
                          value={String(q.points)}
                          onChangeText={(v) => updatePoints(i, v)}
                          keyboardType="numeric"
                          style={{
                            fontSize: 12,
                            fontWeight: '600',
                            color: colors.textSecondary,
                            borderBottomWidth: 1,
                            borderColor: colors.border,
                            minWidth: 28,
                            textAlign: 'center',
                            paddingVertical: 0,
                          }}
                        />
                        <Text style={[typography.caption, { fontSize: 11 }]}>pts</Text>
                      </View>
                      <TouchableOpacity onPress={() => removeQuestion(i)}>
                        <Ionicons name="close-circle-outline" size={18} color={colors.textMuted} />
                      </TouchableOpacity>
                    </View>
                  </View>
                  <TextInput
                    value={q.text}
                    onChangeText={(v) => updateQuestion(i, v)}
                    multiline
                    style={[input, {
                      minHeight: 60,
                      textAlignVertical: 'top',
                      paddingTop: 8,
                      fontSize: 13,
                      backgroundColor: colors.bg,
                    }]}
                    placeholderTextColor={colors.textMuted}
                    placeholder="Escribe la pregunta..."
                  />
                </View>
              ))}
            </View>
          ) : generated && assignmentType === 'comprehension' ? (
            <View style={{
              backgroundColor: colors.bgCardElevated,
              borderRadius: radius.md,
              padding: 12,
              marginBottom: 16,
              borderWidth: 1,
              borderColor: colors.border,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
            }}>
              <Ionicons name="document-text-outline" size={20} color={colors.accent} />
              <Text style={[typography.caption, { flex: 1 }]}>
                Tarea de comprensión generada. Los alumnos responderán en texto libre.
              </Text>
            </View>
          ) : null}

          {/* Fields shown after generation (or always for manual edits) */}
          {generated ? (
            <>
              <Text style={[typography.captionBold, { marginBottom: 6 }]}>Puntaje máximo</Text>
              <TextInput
                value={maxScore}
                onChangeText={setMaxScore}
                keyboardType="numeric"
                placeholder="100"
                placeholderTextColor={colors.textMuted}
                style={[input, { marginBottom: 16 }]}
              />

              <Text style={[typography.captionBold, { marginBottom: 6 }]}>Tema (opcional)</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Ej: Capítulo 3 · El diario de Ana"
                placeholderTextColor={colors.textMuted}
                style={[input, { marginBottom: 16 }]}
              />

              <Text style={[typography.captionBold, { marginBottom: 6 }]}>Instrucciones</Text>
              <TextInput
                value={desc}
                onChangeText={setDesc}
                placeholder="Instrucciones para los alumnos…"
                placeholderTextColor={colors.textMuted}
                multiline
                numberOfLines={5}
                style={[input, { height: 120, textAlignVertical: 'top', paddingTop: 12, marginBottom: 20 }]}
              />

              <PrimaryButton
                label={saving ? 'Publicando…' : 'Publicar tarea'}
                icon="add-circle"
                onPress={save}
                disabled={saving}
              />

              {/* ── Export as PDF ── */}
              {(assignmentType === 'qa' ? questions.filter(q => q.text.trim()).length > 0 : true) && (
                <TouchableOpacity
                  onPress={() => {
                    const pdfQs = assignmentType === 'qa'
                      ? assignmentQuestionsToPdf(
                          questions.filter(q => q.text.trim()),
                          4,
                        )
                      : [];
                    if (assignmentType !== 'qa' || pdfQs.length === 0) {
                      Alert.alert(
                        'Sin preguntas',
                        'Genera al menos una pregunta antes de exportar como PDF.',
                      );
                      return;
                    }
                    const teacherName = [user?.nombre, user?.apellido].filter(Boolean).join(' ');
                    openExamPrintWindow({
                      docType: 'TAREA',
                      schoolName: user?.schoolName || '',
                      teacherName,
                      subject: selected?.subject || '',
                      grade: selected?.grade ? `${selected.grade}°` : '',
                      group: selected?.group_name ? `Sección ${selected.group_name}` : '',
                      date: todayMX(),
                      title: title.trim(),
                      instructions: desc.trim(),
                      questions: pdfQs,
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
                    paddingVertical: 13,
                    borderRadius: radius.md,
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
              )}
            </>
          ) : (
            <Text style={[typography.caption, { textAlign: 'center', color: colors.textMuted, marginTop: 8 }]}>
              Genera la tarea con IA para continuar
            </Text>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
