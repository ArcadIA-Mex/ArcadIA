import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, RefreshControl, ScrollView, Text, TouchableOpacity, View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ChevronDown } from 'lucide-react-native';
import { ClassHierarchyPicker } from '@/components/ClassHierarchyPicker';
import { colors, typography } from '@/constants/theme';
import { confirmAction, showAlert } from '@/lib/alert';
import {
  teacher,
  type ClassRow,
  type StudentStat,
  type TeacherQuizHistoryAttempt,
  type TeacherQuizHistoryQuiz,
} from '@/lib/api';
import { gradeFullSecundariaLine, quizNumberLabel } from '@/constants/spanishText';

function fmtDate(ts: number) {
  return new Date(ts * 1000).toLocaleDateString('es-MX', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

function pct(score: number, total: number) {
  return total > 0 ? Math.round((score / total) * 100) : 0;
}

type Props = {
  lt: (key: string) => string;
  active: boolean;
};

export function QuizHistoryPanel({ lt, active }: Props) {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classId, setClassId] = useState<string | null>(null);
  const [students, setStudents] = useState<StudentStat[]>([]);
  const [quizzes, setQuizzes] = useState<TeacherQuizHistoryQuiz[]>([]);
  const [attempts, setAttempts] = useState<TeacherQuizHistoryAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [studentId, setStudentId] = useState<string | null>(null);
  const [studentOpen, setStudentOpen] = useState(false);
  const [expandedQuizId, setExpandedQuizId] = useState<string | null>(null);
  const [deletingQuizId, setDeletingQuizId] = useState<string | null>(null);

  const selectedClass = classes.find((c) => c.id === classId);

  useEffect(() => {
    teacher.classes().then(setClasses).catch(() => setClasses([]));
  }, []);

  useEffect(() => {
    if (!selectedClass) {
      setStudents([]);
      return;
    }
    teacher.students(selectedClass.grade, selectedClass.group_name)
      .then(setStudents)
      .catch(() => setStudents([]));
    setStudentId(null);
  }, [selectedClass?.grade, selectedClass?.group_name, selectedClass?.id]);

  const load = useCallback(async (isRefresh = false) => {
    if (!active) return;
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const params = selectedClass
        ? {
            grade: selectedClass.grade,
            group: selectedClass.group_name,
            subject: selectedClass.subject,
            ...(studentId ? { studentId } : {}),
          }
        : undefined;
      const data = await teacher.quizHistory(params);
      setQuizzes(data.quizzes.sort((a, b) => a.quiz_number - b.quiz_number));
      setAttempts(data.attempts);
    } catch {
      setQuizzes([]);
      setAttempts([]);
    }
    setLoading(false);
    setRefreshing(false);
  }, [active, selectedClass, studentId]);

  useFocusEffect(useCallback(() => {
    if (active) load();
  }, [active, load]));

  const attemptsByQuiz = useMemo(() => {
    const map = new Map<string, TeacherQuizHistoryAttempt[]>();
    for (const a of attempts) {
      const list = map.get(a.quiz_id) ?? [];
      list.push(a);
      map.set(a.quiz_id, list);
    }
    for (const [, list] of map) {
      list.sort((a, b) => b.submitted_at - a.submitted_at);
    }
    return map;
  }, [attempts]);

  const studentLabel = useMemo(() => {
    if (!studentId) return 'Todos los alumnos';
    const s = students.find((x) => x.id === studentId);
    return s ? `${s.nombre} ${s.apellido}` : 'Alumno';
  }, [studentId, students]);

  const handleDeleteQuiz = async (q: TeacherQuizHistoryQuiz) => {
    const ok = await confirmAction(
      'Eliminar quiz',
      `¿Eliminar ${quizNumberLabel(q.quiz_number)}? Se borrarán todos los intentos.`,
    );
    if (!ok) return;

    setDeletingQuizId(q.id);
    try {
      await teacher.deletePublishedQuiz(q.id);
      if (expandedQuizId === q.id) setExpandedQuizId(null);
      await load(true);
    } catch (e: unknown) {
      showAlert('Error', e instanceof Error ? e.message : 'No se pudo eliminar el quiz.');
    }
    setDeletingQuizId(null);
  };

  const Dropdown = ({
    label, value, open, setOpen, options, onSelect,
  }: {
    label: string;
    value: string;
    open: boolean;
    setOpen: (v: boolean) => void;
    options: Array<{ key: string; label: string }>;
    onSelect: (key: string) => void;
  }) => (
    <View style={{ marginBottom: 10 }}>
      <Text style={[typography.captionBold, { marginBottom: 6 }]}>{label}</Text>
      <TouchableOpacity
        onPress={() => setOpen(!open)}
        style={{
          flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          padding: 12, borderRadius: 10, backgroundColor: colors.bgCard,
          borderWidth: 1, borderColor: colors.border,
        }}
      >
        <Text style={[typography.bodyBold, { flex: 1 }]} numberOfLines={2}>{value}</Text>
        <ChevronDown size={18} color={colors.textMuted} />
      </TouchableOpacity>
      {open ? (
        <View style={{ marginTop: 6, borderRadius: 10, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
          {options.map((opt) => (
            <TouchableOpacity
              key={opt.key}
              onPress={() => { onSelect(opt.key); setOpen(false); }}
              style={{
                padding: 12, borderBottomWidth: 1, borderBottomColor: colors.border,
                backgroundColor: colors.bgCard,
              }}
            >
              <Text style={typography.body}>{opt.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
    </View>
  );

  if (!active) return null;

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.accent} />}
    >
      <Text style={[typography.caption, { marginBottom: 16 }]}>
        Quizzes publicados e intentos de alumnos. Toca un quiz para ver quién lo completó.
      </Text>

      <ClassHierarchyPicker classes={classes} classId={classId} onSelectClass={setClassId} lt={lt} />

      {selectedClass ? (
        <Dropdown
          label="Alumno"
          value={studentLabel}
          open={studentOpen}
          setOpen={setStudentOpen}
          options={[
            { key: '', label: 'Todos los alumnos' },
            ...students.map((s) => ({ key: s.id, label: `${s.nombre} ${s.apellido}` })),
          ]}
          onSelect={(k) => setStudentId(k || null)}
        />
      ) : (
        <Text style={[typography.caption, { marginTop: 8 }]}>Selecciona año, sección y materia.</Text>
      )}

      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 24 }} />
      ) : !selectedClass ? null : quizzes.length === 0 ? (
        <Text style={[typography.caption, { marginTop: 16 }]}>No hay quizzes publicados para esta clase.</Text>
      ) : (
        quizzes.map((q) => {
          const quizAttempts = attemptsByQuiz.get(q.id) ?? [];
          const expanded = expandedQuizId === q.id;
          return (
            <View
              key={q.id}
              style={{
                marginBottom: 12, borderRadius: 12, borderWidth: 1,
                borderColor: colors.border, backgroundColor: colors.bgCard, overflow: 'hidden',
              }}
            >
              <TouchableOpacity
                onPress={() => setExpandedQuizId(expanded ? null : q.id)}
                style={{ padding: 14 }}
              >
                <Text style={typography.bodyBold}>{quizNumberLabel(q.quiz_number)}</Text>
                <Text style={[typography.caption, { marginTop: 4 }]}>
                  {gradeFullSecundariaLine(q.grade, lt)} · Grupo {q.group_name} · {quizAttempts.length} intento{quizAttempts.length === 1 ? '' : 's'}
                </Text>
              </TouchableOpacity>

              {expanded ? (
                <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>
                  {quizAttempts.length === 0 ? (
                    <Text style={typography.caption}>Ningún alumno ha completado este quiz.</Text>
                  ) : (
                    quizAttempts.map((a) => (
                      <View
                        key={a.id}
                        style={{
                          padding: 10, marginTop: 6,
                          borderRadius: 8, backgroundColor: colors.bgCardElevated,
                          borderWidth: 1, borderColor: colors.border,
                        }}
                      >
                        <Text style={typography.bodyBold}>{a.student_nombre} {a.student_apellido}</Text>
                        <Text style={[typography.caption, { marginTop: 2, color: colors.accent }]}>
                          {a.score}/{a.total} ({pct(a.score, a.total)}%) · {fmtDate(a.submitted_at)}
                        </Text>
                      </View>
                    ))
                  )}
                  {quizzes.length > 1 ? (
                    <TouchableOpacity
                      onPress={() => handleDeleteQuiz(q)}
                      disabled={deletingQuizId === q.id}
                      style={{
                        marginTop: 12,
                        padding: 12,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: '#ef4444',
                        alignItems: 'center',
                        flexDirection: 'row',
                        justifyContent: 'center',
                        gap: 8,
                        opacity: deletingQuizId === q.id ? 0.6 : 1,
                      }}
                    >
                      <Ionicons name="trash-outline" size={18} color="#ef4444" />
                      <Text style={{ fontWeight: '700', color: '#ef4444' }}>
                        {deletingQuizId === q.id ? 'Eliminando…' : 'Eliminar quiz'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : quizAttempts.length > 0 ? (
                <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    Toca para ver {quizAttempts.length} intento{quizAttempts.length === 1 ? '' : 's'}
                  </Text>
                </View>
              ) : null}
            </View>
          );
        })
      )}
    </ScrollView>
  );
}
