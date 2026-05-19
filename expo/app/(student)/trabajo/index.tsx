import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator, RefreshControl, ScrollView, Text, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronDown, ChevronRight, ClipboardList, FileText } from 'lucide-react-native';
import { colors, typography } from '@/constants/theme';
import { student, type StudentWork, type StudentWorkQuiz } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { assignmentNumberLabel, gradeFullSecundariaLine, quizNumberLabel } from '@/constants/spanishText';

type Tab = 'quiz' | 'assignment';

function fmtDate(ts: number) {
  return new Date(ts * 1000).toLocaleDateString('es-MX', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

export default function TrabajoIndex() {
  const router = useRouter();
  const { t: lt } = useLang();
  const [tab, setTab] = useState<Tab>('quiz');
  const [work, setWork] = useState<StudentWork | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [gradeOpen, setGradeOpen] = useState(false);
  const [subjectOpen, setSubjectOpen] = useState(false);
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const data = await student.work();
      setWork(data);
      const grades = [...new Set(data.quizzes.map((q) => q.grade))].sort();
      if (grades.length > 0) {
        setSelectedGrade((prev) => (prev !== null && grades.includes(prev) ? prev : grades[0]));
      }
    } catch {
      setWork({ quizzes: [], assignments: [] });
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const subjectsForGrade = useMemo(() => {
    if (!work || selectedGrade === null) return [];
    return [...new Set(work.quizzes.filter((q) => q.grade === selectedGrade).map((q) => q.subject))].sort();
  }, [work, selectedGrade]);

  const quizzesFiltered = useMemo(() => {
    if (!work || selectedGrade === null || !selectedSubject) return [];
    return work.quizzes
      .filter((q) => q.grade === selectedGrade && q.subject === selectedSubject)
      .sort((a, b) => a.quiz_number - b.quiz_number);
  }, [work, selectedGrade, selectedSubject]);

  React.useEffect(() => {
    if (subjectsForGrade.length > 0 && (!selectedSubject || !subjectsForGrade.includes(selectedSubject))) {
      setSelectedSubject(subjectsForGrade[0]);
    }
  }, [subjectsForGrade, selectedSubject]);

  const grades = useMemo(
    () => [...new Set(work?.quizzes.map((q) => q.grade) ?? [])].sort(),
    [work],
  );

  const renderQuizRow = (q: StudentWorkQuiz) => {
    const done = !!q.submitted_at;
    const percent = done && q.total ? Math.round(((q.score ?? 0) / q.total) * 100) : 0;
    return (
      <View
        key={q.id}
        style={{
          marginBottom: 10,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bgCard,
          overflow: 'hidden',
        }}
      >
        <TouchableOpacity
          onPress={() => router.push(`/(student)/trabajo/quiz/${q.id}` as never)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            padding: 14,
            gap: 10,
          }}
        >
          <View style={{
            width: 36, height: 36, borderRadius: 8, backgroundColor: colors.accentBg,
            alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.accent,
          }}>
            <Text style={{ fontWeight: '900', color: colors.accent, fontSize: 12 }}>{q.quiz_number}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={typography.bodyBold}>{quizNumberLabel(q.quiz_number)}</Text>
            <Text style={[typography.caption, { marginTop: 2 }]}>
              {q.teacher_nombre} {q.teacher_apellido}
            </Text>
          </View>
          <ChevronRight size={18} color={colors.textMuted} />
        </TouchableOpacity>
        {done ? (
          <TouchableOpacity
            onPress={() => router.push(`/(student)/trabajo/quiz/${q.id}` as never)}
            style={{
              paddingHorizontal: 14,
              paddingBottom: 12,
              paddingTop: 0,
              marginLeft: 46,
            }}
          >
            <View style={{
              padding: 10,
              borderRadius: 8,
              backgroundColor: colors.accentBg,
              borderWidth: 1,
              borderColor: colors.accent,
            }}>
              <Text style={{ fontWeight: '700', color: colors.accent, fontSize: 13 }}>
                Completado · {q.score}/{q.total} ({percent}%)
              </Text>
              <Text style={[typography.caption, { marginTop: 4 }]}>
                {fmtDate(q.submitted_at!)}
              </Text>
            </View>
          </TouchableOpacity>
        ) : (
          <View style={{ paddingHorizontal: 14, paddingBottom: 12, marginLeft: 46 }}>
            <Text style={[typography.caption, { color: colors.textMuted }]}>Pendiente</Text>
          </View>
        )}
      </View>
    );
  };

  const Dropdown = ({
    label,
    value,
    open,
    setOpen,
    options,
    onSelect,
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
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: 12,
          borderRadius: 10,
          backgroundColor: colors.bgCard,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <Text style={typography.bodyBold}>{value}</Text>
        <ChevronDown size={18} color={colors.textMuted} style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }} />
      </TouchableOpacity>
      {open ? (
        <View style={{ marginTop: 6, borderRadius: 10, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
          {options.map((opt) => (
            <TouchableOpacity
              key={opt.key}
              onPress={() => { onSelect(opt.key); setOpen(false); }}
              style={{
                padding: 12,
                borderBottomWidth: 1,
                borderBottomColor: colors.border,
                backgroundColor: value === opt.label ? colors.accentBg : colors.bgCard,
              }}
            >
              <Text style={{ fontWeight: value === opt.label ? '700' : '400', color: value === opt.label ? colors.accent : colors.textPrimary }}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.accent} />}
      >
        <Text style={[typography.screenTitle, { marginBottom: 4 }]}>Trabajo</Text>
        <Text style={[typography.caption, { marginBottom: 16 }]}>
          Quizzes y tareas de tus maestros
        </Text>

        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 20 }}>
          {([
            { id: 'quiz' as Tab, label: 'Quizzes', Icon: ClipboardList },
            { id: 'assignment' as Tab, label: 'Tareas', Icon: FileText },
          ]).map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <TouchableOpacity
                key={id}
                onPress={() => setTab(id)}
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  paddingVertical: 10,
                  borderRadius: 10,
                  backgroundColor: active ? colors.accent : colors.bgCardElevated,
                  borderWidth: 1,
                  borderColor: active ? colors.accent : colors.border,
                }}
              >
                <Icon size={16} color={active ? '#000' : colors.textMuted} />
                <Text style={{ fontWeight: '700', color: active ? '#000' : colors.textSecondary, fontSize: 13 }}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading ? (
          <ActivityIndicator color={colors.accent} />
        ) : tab === 'quiz' ? (
          work?.quizzes.length === 0 ? (
            <Text style={typography.caption}>No hay quizzes publicados para tu clase.</Text>
          ) : (
            <>
              <Dropdown
                label="Grado"
                value={selectedGrade !== null ? gradeFullSecundariaLine(selectedGrade, lt) : '—'}
                open={gradeOpen}
                setOpen={setGradeOpen}
                options={grades.map((g) => ({
                  key: String(g),
                  label: gradeFullSecundariaLine(g, lt),
                }))}
                onSelect={(k) => {
                  setSelectedGrade(Number(k));
                  setSelectedSubject(null);
                }}
              />
              {subjectsForGrade.length > 0 ? (
                <Dropdown
                  label="Materia"
                  value={selectedSubject ?? '—'}
                  open={subjectOpen}
                  setOpen={setSubjectOpen}
                  options={subjectsForGrade.map((s) => ({ key: s, label: s }))}
                  onSelect={setSelectedSubject}
                />
              ) : null}
              <Text style={[typography.captionBold, { marginBottom: 8, marginTop: 4 }]}>Quizzes</Text>
              {quizzesFiltered.length === 0 ? (
                <Text style={typography.caption}>Selecciona grado y materia.</Text>
              ) : (
                quizzesFiltered.map(renderQuizRow)
              )}
            </>
          )
        ) : work?.assignments.length === 0 ? (
          <Text style={typography.caption}>No hay tareas publicadas.</Text>
        ) : (
          work?.assignments.map((a) => (
            <TouchableOpacity
              key={a.id}
              onPress={() => router.push(`/(student)/trabajo/tarea/${a.id}` as never)}
              style={{
                padding: 14,
                backgroundColor: colors.bgCard,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: colors.border,
                marginBottom: 10,
              }}
            >
              <Text style={typography.bodyBold}>
                {a.assignment_number
                  ? assignmentNumberLabel(a.assignment_number, a.assignment_type)
                  : a.title}
              </Text>
              <Text style={[typography.caption, { marginTop: 4 }]}>{a.subject}</Text>
              <Text style={[typography.caption, { marginTop: 4, color: colors.accent }]}>
                {a.submitted_at
                  ? a.status === 'graded' && a.score !== null
                    ? `Calificación: ${a.score}/${a.max_score ?? 100}`
                    : 'Entregada · pendiente de calificar'
                  : 'Pendiente de entregar'}
              </Text>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
