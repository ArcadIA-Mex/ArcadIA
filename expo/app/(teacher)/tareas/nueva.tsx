import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { PrimaryButton } from '@/components/ui';
import { TeacherCreateHistoryToggle, type TeacherWorkMode } from '@/components/TeacherCreateHistoryToggle';
import { AssignmentHistoryPanel } from '@/components/teacher/AssignmentHistoryPanel';
import { colors, input, typography } from '@/constants/theme';
import { teacher, type AssignmentType, type ClassRow } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { ClassHierarchyPicker } from '@/components/ClassHierarchyPicker';

const QUESTION_COUNTS = [3, 5, 8, 10] as const;

function isLanguageSubject(subject: string): boolean {
  const s = subject.toLowerCase();
  return /ingl[eé]s|english|espa[nñ]ol|spanish|lengua|language|lectura|comprensi[oó]n/.test(s);
}

function defaultType(subject: string): AssignmentType {
  return isLanguageSubject(subject) ? 'comprehension' : 'qa';
}

export default function TareasScreen() {
  const router = useRouter();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const { t: lt } = useLang();
  const [mode, setMode] = useState<TeacherWorkMode>(tab === 'history' ? 'history' : 'create');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classId, setClassId] = useState<string | null>(null);
  const [assignmentType, setAssignmentType] = useState<AssignmentType>('comprehension');
  const [questionCount, setQuestionCount] = useState<3 | 5 | 8 | 10>(5);
  const [questions, setQuestions] = useState<string[]>(['', '', '', '', '']);
  const [maxScore, setMaxScore] = useState('100');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const selected = classes.find((c) => c.id === classId);

  useEffect(() => {
    teacher.classes()
      .then(setClasses)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (selected) setAssignmentType(defaultType(selected.subject));
  }, [selected?.id, selected?.subject]);

  useEffect(() => {
    setQuestions((prev) => {
      const next = [...prev];
      while (next.length < questionCount) next.push('');
      return next.slice(0, questionCount);
    });
  }, [questionCount]);

  const typeHint = useMemo(() => {
    if (!selected) return '';
    if (isLanguageSubject(selected.subject)) {
      return 'Materia de lenguaje: se sugiere comprensión lectora (respuesta abierta).';
    }
    return 'Materia de contenido: se sugiere preguntas y respuestas.';
  }, [selected?.subject]);

  const save = async () => {
    if (!desc.trim()) {
      Alert.alert('Campos requeridos', 'Escribe las instrucciones.');
      return;
    }
    if (!classId) {
      Alert.alert('Sin clase', 'Necesitas una clase asignada para publicar la tarea.');
      return;
    }
    const qaQuestions = questions.slice(0, questionCount).map((t) => t.trim()).filter(Boolean);
    if (assignmentType === 'qa' && qaQuestions.length === 0) {
      Alert.alert('Preguntas', 'Escribe al menos una pregunta.');
      return;
    }
    const ms = Number(maxScore);
    if (Number.isNaN(ms) || ms < 1 || ms > 100) {
      Alert.alert('Puntaje', 'El máximo debe ser entre 1 y 100.');
      return;
    }

    setSaving(true);
    try {
      const result = await teacher.createAssignment({
        classId,
        title: title.trim() || undefined,
        instructions: desc.trim(),
        assignmentType,
        questions: assignmentType === 'qa' ? qaQuestions.map((text) => ({ text })) : undefined,
        maxScore: ms,
      });
      router.push(`/(teacher)/tareas/${result.id}` as never);
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo crear la tarea.');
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
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <Text style={[typography.caption, { marginBottom: 16 }]}>
            Los alumnos verán la tarea en Trabajo. Después de entregar, podrás calificar manualmente o con IA según una rúbrica.
          </Text>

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
            <Text style={[typography.caption, { marginBottom: 12, color: colors.accent }]}>
              Publicarás para: {selected.subject} · Sección {selected.group_name}
            </Text>
          ) : null}

          {typeHint ? <Text style={[typography.caption, { marginBottom: 12 }]}>{typeHint}</Text> : null}

          <Text style={[typography.captionBold, { marginBottom: 8 }]}>Tipo de tarea</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
            {([
              ['comprehension', 'Comprensión lectora'],
              ['qa', 'Preguntas y respuestas'],
            ] as const).map(([value, label]) => (
              <TouchableOpacity
                key={value}
                onPress={() => setAssignmentType(value)}
                style={{
                  flex: 1,
                  padding: 12,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: assignmentType === value ? colors.accent : colors.border,
                  backgroundColor: assignmentType === value ? `${colors.accent}22` : colors.bgCard,
                }}
              >
                <Text style={[typography.captionBold, { textAlign: 'center', fontSize: 12 }]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {assignmentType === 'qa' ? (
            <>
              <Text style={[typography.captionBold, { marginBottom: 8 }]}>Número de preguntas</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                {QUESTION_COUNTS.map((n) => (
                  <TouchableOpacity
                    key={n}
                    onPress={() => setQuestionCount(n)}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 8,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: questionCount === n ? colors.accent : colors.border,
                      backgroundColor: questionCount === n ? colors.accent : colors.bgCard,
                    }}
                  >
                    <Text style={{ fontWeight: '700', color: questionCount === n ? '#000' : colors.text }}>
                      {n}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {questions.slice(0, questionCount).map((q, i) => (
                <View key={i} style={{ marginBottom: 10 }}>
                  <Text style={[typography.captionBold, { marginBottom: 4 }]}>Pregunta {i + 1}</Text>
                  <TextInput
                    value={q}
                    onChangeText={(v) => {
                      setQuestions((prev) => {
                        const next = [...prev];
                        next[i] = v;
                        return next;
                      });
                    }}
                    placeholder={`Escribe la pregunta ${i + 1}...`}
                    placeholderTextColor={colors.textMuted}
                    style={input}
                  />
                </View>
              ))}
            </>
          ) : null}

          <Text style={[typography.captionBold, { marginTop: 8, marginBottom: 6 }]}>Puntaje máximo</Text>
          <TextInput
            value={maxScore}
            onChangeText={setMaxScore}
            keyboardType="numeric"
            placeholder="100"
            placeholderTextColor={colors.textMuted}
            style={[input, { marginBottom: 16 }]}
          />

          <Text style={[typography.captionBold, { marginBottom: 6 }]}>Tema (opcional)</Text>
          <Text style={[typography.caption, { marginBottom: 6, color: colors.textMuted }]}>
            Se publicará como {assignmentType === 'qa' ? 'Preguntas y respuestas N' : 'Text Analysis N'} (1, 2, 3…).
          </Text>
          <TextInput value={title} onChangeText={setTitle} placeholder="Ej: Capítulo 3 · El diario de Ana" placeholderTextColor={colors.textMuted} style={input} />

          <Text style={[typography.captionBold, { marginTop: 16, marginBottom: 6 }]}>Instrucciones</Text>
          <TextInput
            value={desc}
            onChangeText={setDesc}
            placeholder={
              assignmentType === 'qa'
                ? 'Indicaciones generales para las respuestas...'
                : 'Describe el texto o trabajo de comprensión que deben entregar...'
            }
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={6}
            style={[input, { height: 140, textAlignVertical: 'top', paddingTop: 12 }]}
          />

          <View style={{ height: 28 }} />
          <PrimaryButton label={saving ? 'Publicando…' : 'Publicar tarea'} icon="add-circle" onPress={save} disabled={saving} />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
