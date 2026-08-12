/**
 * Exportar Examen / Tarea como PDF
 *
 * Standalone generator: teacher fills in header info, picks a document
 * type (open-ended Q&A or MCQ quiz), generates questions with AI,
 * edits inline, then exports a print-ready PDF and/or publishes it to
 * students.
 *
 * The "open-ended" path calls the exact same endpoint as Tareas → Nueva
 * (`/api/teacher/assignments/generate`), but used to send only `subject` and
 * `grade` — no class, no curriculum unit, no citations. Same route, none of
 * the grounding UI. It now uses the same CurriculumPicker + sources panel as
 * Tareas, so a topic here is exactly as verified as one created there.
 *
 * "Quiz MCQ" is a genuinely different endpoint (`/api/teacher/quiz`, its own
 * topic validation and dedup) and is left as its own mode.
 *
 * Publish: this screen used to only export a PDF — there was no way to also
 * assign the generated content to a class, so students never saw it. The
 * question editor works off the print-shaped `PdfQuestion[]` (routes by
 * `type`, collapses true_false/fill_blank into mcq/open for rendering), which
 * would lose type/citation fidelity if publishing reconstructed the payload
 * from it. So `genQuestions`/`quizQuestions` are kept as parallel,
 * index-aligned, type-preserving state — every edit callback updates both the
 * print shape and the raw shape — and publish reads from the raw shape,
 * exactly like Tareas → Nueva and Quiz → Nuevo do.
 *
 * Layout: single scrolling page that progressively reveals sections.
 */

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
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { colors, input, radius, typography } from '@/constants/theme';
import {
  teacher,
  type ClassRow,
  type QuestionSource,
  type AssignmentType,
  type GeneratedQuestion,
  type QuizQuestion,
  ApiError,
} from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import {
  openExamPrintWindow,
  assignmentQuestionsToPdf,
  quizQuestionsToPdf,
  todayMX,
  type ExamPdfOptions,
  type PdfQuestion,
  type PdfOpenQuestion,
  type PdfMcqQuestion,
} from '@/lib/exportPdf';
import { buildEssayPromptQuestion, needsEssayFallback } from '@/lib/comprehensionPdf';
import { ClassHierarchyPicker } from '@/components/ClassHierarchyPicker';
import { CurriculumPicker, type SelectedUnit } from '@/components/teacher/CurriculumPicker';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

// ── Constants ─────────────────────────────────────────────────────────────────

type DocType = 'open' | 'mcq';

const DOC_LABELS: Record<string, string> = {
  EXAMEN: 'EXAMEN',
  TAREA: 'TAREA',
  PRÁCTICA: 'PRÁCTICA',
  EVALUACIÓN: 'EVALUACIÓN',
  GUÍA: 'GUÍA DE ESTUDIO',
};

const ANSWER_LINE_OPTIONS = [2, 3, 4, 5] as const;
const MCQ_QUESTION_COUNTS = [3, 5, 8, 10] as const;

const QUICK_PROMPTS = [
  '4 preguntas MCQ',
  '5 preguntas abiertas',
  'Comprensión lectora',
  '3 preguntas de análisis',
  '6 preguntas verdadero/falso',
  'Completa los espacios',
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function sectionCard(children: React.ReactNode) {
  return (
    <View style={{
      backgroundColor: colors.bgCard,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
      marginBottom: 14,
    }}>
      {children}
    </View>
  );
}

function SectionTitle({ icon, label }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 }}>
      <Ionicons name={icon} size={15} color={colors.accent} />
      <Text style={[typography.captionBold, { fontSize: 13, color: colors.accent }]}>{label}</Text>
    </View>
  );
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={[typography.captionBold, { marginBottom: 6 }]}>{label}</Text>
      {children}
    </View>
  );
}

function Toggle({
  value,
  onChange,
  label,
  desc,
}: { value: boolean; onChange: (v: boolean) => void; label: string; desc?: string }) {
  return (
    <TouchableOpacity
      onPress={() => onChange(!value)}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 }}
    >
      <View style={{ flex: 1 }}>
        <Text style={[typography.captionBold, { fontSize: 13 }]}>{label}</Text>
        {desc ? <Text style={[typography.caption, { marginTop: 2 }]}>{desc}</Text> : null}
      </View>
      <View style={{
        width: 44, height: 24, borderRadius: 12,
        backgroundColor: value ? colors.accent : colors.bgCardElevated,
        borderWidth: 1, borderColor: value ? colors.accent : colors.border,
        justifyContent: 'center',
        paddingHorizontal: 3,
      }}>
        <View style={{
          width: 18, height: 18, borderRadius: 9,
          backgroundColor: value ? colors.bg : colors.textMuted,
          alignSelf: value ? 'flex-end' : 'flex-start',
        }} />
      </View>
    </TouchableOpacity>
  );
}

// ── Editable question cards ───────────────────────────────────────────────────

function OpenQuestionCard({
  q,
  index,
  answerLines,
  onUpdate,
  onRemove,
}: {
  q: PdfOpenQuestion;
  index: number;
  answerLines: number;
  onUpdate: (field: 'text' | 'points', val: string) => void;
  onRemove: () => void;
}) {
  return (
    <View style={{
      backgroundColor: colors.bgCardElevated,
      borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
      padding: 12, marginBottom: 8,
    }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <Text style={[typography.captionBold, { color: colors.accent }]}>Pregunta {index + 1}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="star-outline" size={12} color={colors.textMuted} />
            <TextInput
              value={String(q.points)}
              onChangeText={(v) => onUpdate('points', v)}
              keyboardType="numeric"
              style={{
                fontSize: 12, fontWeight: '600', color: colors.textSecondary,
                borderBottomWidth: 1, borderColor: colors.border,
                minWidth: 28, textAlign: 'center', paddingVertical: 0,
              }}
            />
            <Text style={[typography.caption, { fontSize: 11 }]}>pts</Text>
          </View>
          <TouchableOpacity onPress={onRemove}>
            <Ionicons name="close-circle-outline" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      </View>
      <TextInput
        value={q.text}
        onChangeText={(v) => onUpdate('text', v)}
        multiline
        style={[input, { minHeight: 60, textAlignVertical: 'top', paddingTop: 8, fontSize: 13, backgroundColor: colors.bg }]}
        placeholder="Escribe la pregunta..."
        placeholderTextColor={colors.textMuted}
      />
      {/* Preview of answer lines */}
      <View style={{ marginTop: 6, gap: 3 }}>
        {Array.from({ length: Math.min(answerLines, 2) }, (_, i) => (
          <View key={i} style={{ height: 1, backgroundColor: colors.border }} />
        ))}
        {answerLines > 2 && (
          <Text style={[typography.caption, { color: colors.textMuted, fontSize: 10, marginTop: 2 }]}>
            + {answerLines - 2} línea(s) más en PDF
          </Text>
        )}
      </View>
    </View>
  );
}

function McqQuestionCard({
  q,
  index,
  onUpdateQuestion,
  onUpdateOption,
  onUpdatePoints,
  onRemove,
}: {
  q: PdfMcqQuestion;
  index: number;
  onUpdateQuestion: (text: string) => void;
  onUpdateOption: (optIdx: number, val: string) => void;
  onUpdatePoints: (pts: string) => void;
  onRemove: () => void;
}) {
  const optLetters = ['A', 'B', 'C', 'D'];
  const [expanded, setExpanded] = useState(true);

  return (
    <View style={{
      backgroundColor: colors.bgCardElevated,
      borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
      marginBottom: 8, overflow: 'hidden',
    }}>
      <TouchableOpacity
        onPress={() => setExpanded(v => !v)}
        style={{ flexDirection: 'row', alignItems: 'center', padding: 12, gap: 8 }}
      >
        <Text style={[typography.captionBold, { color: colors.accent, flex: 1 }]}>
          Pregunta {index + 1}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="star-outline" size={12} color={colors.textMuted} />
            <TextInput
              value={String(q.points)}
              onChangeText={onUpdatePoints}
              keyboardType="numeric"
              style={{
                fontSize: 12, fontWeight: '600', color: colors.textSecondary,
                borderBottomWidth: 1, borderColor: colors.border,
                minWidth: 28, textAlign: 'center', paddingVertical: 0,
              }}
            />
            <Text style={[typography.caption, { fontSize: 11 }]}>pts</Text>
          </View>
          <TouchableOpacity onPress={onRemove}>
            <Ionicons name="close-circle-outline" size={18} color={colors.textMuted} />
          </TouchableOpacity>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
        </View>
      </TouchableOpacity>

      {expanded && (
        <View style={{ paddingHorizontal: 12, paddingBottom: 12, gap: 8 }}>
          <TextInput
            value={q.text}
            onChangeText={onUpdateQuestion}
            multiline
            style={[input, { minHeight: 56, textAlignVertical: 'top', paddingTop: 8, fontSize: 13, backgroundColor: colors.bg }]}
            placeholder="Texto de la pregunta..."
            placeholderTextColor={colors.textMuted}
          />
          {q.options.map((opt, oi) => (
            <View key={oi} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{
                width: 20, height: 20, borderRadius: 10,
                borderWidth: 1.5, borderColor: q.correctAnswer === opt ? colors.success : colors.border,
                backgroundColor: q.correctAnswer === opt ? `${colors.success}15` : 'transparent',
                alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              }}>
                <Text style={{ fontSize: 9, fontWeight: '700', color: q.correctAnswer === opt ? colors.success : colors.textMuted }}>
                  {optLetters[oi]}
                </Text>
              </View>
              <TextInput
                value={opt}
                onChangeText={(v) => onUpdateOption(oi, v)}
                style={[input, { flex: 1, paddingVertical: 7, fontSize: 12, backgroundColor: colors.bg }]}
                placeholder={`Opción ${optLetters[oi]}...`}
                placeholderTextColor={colors.textMuted}
              />
            </View>
          ))}
          <Text style={[typography.caption, { marginTop: 2 }]}>
            ✓ Respuesta correcta resaltada en verde
          </Text>
        </View>
      )}
    </View>
  );
}

// ── Main screen ───────────────────────────────────────────────────────────────

export default function ExportarScreen() {
  const { user } = useAuth();
  const { t: lt } = useLang();

  // Document metadata
  const [docType, setDocType] = useState<DocType>('open');
  const [docLabel, setDocLabel] = useState('EXAMEN');
  const [schoolName, setSchoolName] = useState(user?.schoolName ?? '');
  const [teacherName, setTeacherName] = useState(`${user?.nombre ?? ''} ${user?.apellido ?? ''}`.trim());
  const [subject, setSubject] = useState('');
  const [grade, setGrade] = useState('');
  const [group, setGroup] = useState('');
  const [dateStr, setDateStr] = useState(todayMX());
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('Lee cada pregunta con cuidado. Responde con letra clara y completa.');

  // Class selection (MCQ only)
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classId, setClassId] = useState<string | null>(null);
  const [loadingClasses, setLoadingClasses] = useState(false);
  const [topicNotFoundError, setTopicNotFoundError] = useState<{
    message: string;
    availableTopics: string[];
  } | null>(null);

  // AI generation
  const [aiPrompt, setAiPrompt] = useState('');
  const [unit, setUnit] = useState<SelectedUnit | null>(null);
  const [sources, setSources] = useState<QuestionSource[]>([]);
  const [mcqTopic, setMcqTopic] = useState('');
  const [mcqCount, setMcqCount] = useState<3 | 5 | 8 | 10>(5);
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState(false);

  // Questions (unified PdfQuestion[]) — print-shaped, used for editing/PDF.
  const [questions, setQuestions] = useState<PdfQuestion[]>([]);

  // Raw, type-preserving question data — index-aligned with `questions`,
  // kept in sync by every edit callback. Publish reads from these, never
  // from the print shape, so a true_false/fill_blank question or a citation
  // can't be silently lost or corrupted on its way to being assigned.
  const [assignmentType, setAssignmentType] = useState<AssignmentType>('qa');
  const [genQuestions, setGenQuestions] = useState<GeneratedQuestion[]>([]);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [suggestedMaxScore, setSuggestedMaxScore] = useState(100);
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState(false);

  // PDF options
  const [showAnswerKey, setShowAnswerKey] = useState(true);
  const [showPoints, setShowPoints] = useState(true);
  const [answerLines, setAnswerLines] = useState(3);

  const scrollRef = useRef<ScrollView>(null);
  const selectedClass = classes.find(c => c.id === classId);

  // Auto-fill subject/grade/group from selected class
  useEffect(() => {
    if (selectedClass) {
      setSubject(selectedClass.subject);
      setGrade(gradeFullSecundariaLine(selectedClass.grade, lt));
      setGroup(selectedClass.group_name);
    }
    setTopicNotFoundError(null);
  }, [selectedClass?.id]);

  useEffect(() => {
    setLoadingClasses(true);
    teacher.classes()
      .then(setClasses)
      .catch(() => {})
      .finally(() => setLoadingClasses(false));
  }, []);

  // ── Generation ───────────────────────────────────────────────────────────────

  const generateOpen = async () => {
    // Grounding needs a class to resolve grade + subject — this used to be
    // "optional, only improves context," which is why this path never
    // actually retrieved anything from the book. It matches Tareas → Nueva,
    // which has required a class from the start.
    if (!classId) {
      Alert.alert('Elige una clase', 'El examen se genera a partir del libro de la clase.');
      return;
    }
    if (!aiPrompt.trim()) {
      Alert.alert('Describe la tarea', 'Escribe qué tipo de preguntas quieres generar.');
      return;
    }
    setGenerating(true);
    try {
      const result = await teacher.generateAssignment({
        prompt: aiPrompt.trim(),
        classId,
        tocItemId: unit?.tocItemId,
      });
      // A "comprehension" result has questions: [] by design — the student
      // answers in one free-text box, not question by question. That used to
      // leave `pdfQs` empty, which hides the whole editor/export UI below
      // (gated on questions.length > 0) with no error and no explanation, so
      // a correctly generated reading-comprehension assignment silently
      // produced nothing exportable. Synthesize one essay-style question so
      // it exports as the single free-response prompt the student will see.
      const pdfQs = needsEssayFallback(result.questions.length)
        ? [buildEssayPromptQuestion({ title: result.title, maxScore: result.suggestedMaxScore, answerLines })]
        : assignmentQuestionsToPdf(result.questions, answerLines);
      setQuestions(pdfQs);
      setAssignmentType(result.assignmentType);
      setGenQuestions(result.questions);
      setSuggestedMaxScore(result.suggestedMaxScore || 100);
      setSources(result.fuentes ?? []);
      if (result.instructions) setInstructions(result.instructions);
      if (result.title && !title) setTitle(result.title);
      setGenerated(true);
      setPublished(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 300);
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo generar. Intenta con una descripción más específica.');
    } finally {
      setGenerating(false);
    }
  };

  const generateMcq = async () => {
    if (!mcqTopic.trim()) {
      Alert.alert('Tema requerido', 'Escribe un tema para generar el quiz.');
      return;
    }
    if (!classId) {
      Alert.alert('Clase requerida', 'Selecciona año, sección y materia para generar preguntas del libro.');
      return;
    }
    setGenerating(true);
    setTopicNotFoundError(null);
    try {
      const result = await teacher.quiz(
        mcqTopic.trim(),
        (selectedClass!.grade) as 6 | 7 | 8,
        selectedClass!.subject,
        mcqCount,
        'es',
      );
      if (!result.questions?.length) {
        Alert.alert('Sin resultados', 'No se encontró contenido del libro para ese tema. Prueba otro tema.');
        return;
      }
      const ptsPer = Math.round(100 / result.questions.length);
      const pdfQs = quizQuestionsToPdf(result.questions, ptsPer);
      setQuestions(pdfQs);
      setQuizQuestions(result.questions);
      if (!title) setTitle(`${selectedClass!.subject} – ${mcqTopic}`);
      setGenerated(true);
      setPublished(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 300);
    } catch (e: unknown) {
      if (e instanceof ApiError && (e.body as Record<string, unknown>)?.topicNotFound) {
        const body = e.body as { error?: string; availableTopics?: string[] };
        setTopicNotFoundError({
          message: body.error ?? e.message,
          availableTopics: body.availableTopics ?? [],
        });
      } else {
        const msg = e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'No se pudo generar el quiz.';
        Alert.alert('Error', msg);
      }
    } finally {
      setGenerating(false);
    }
  };

  // ── Question editing ──────────────────────────────────────────────────────────

  const updateOpenQuestion = (idx: number, field: 'text' | 'points', val: string) => {
    setQuestions(prev => {
      const next = [...prev];
      const q = { ...(next[idx] as PdfOpenQuestion) };
      if (field === 'text') q.text = val;
      if (field === 'points') {
        const n = Number(val);
        if (!Number.isNaN(n) && n >= 0) q.points = n;
      }
      next[idx] = q;
      return next;
    });
    // OpenQuestionCard only ever renders open/fill_blank questions from the
    // assignment path — quiz questions are always mcq-shaped.
    setGenQuestions(prev => {
      if (!prev[idx]) return prev;
      const next = [...prev];
      const q = { ...next[idx] };
      if (field === 'text') q.text = val;
      if (field === 'points') {
        const n = Number(val);
        if (!Number.isNaN(n) && n >= 0) q.points = n;
      }
      next[idx] = q;
      return next;
    });
  };

  const updateMcqQuestion = (idx: number, field: 'text' | 'option' | 'points', val: string, optIdx?: number) => {
    setQuestions(prev => {
      const next = [...prev];
      const q = { ...(next[idx] as PdfMcqQuestion) };
      if (field === 'text') q.text = val;
      if (field === 'option' && optIdx !== undefined) {
        const newOpts = [...q.options];
        const wasCorrect = newOpts[optIdx] === q.correctAnswer;
        newOpts[optIdx] = val;
        q.options = newOpts;
        if (wasCorrect) q.correctAnswer = val;
      }
      if (field === 'points') {
        const n = Number(val);
        if (!Number.isNaN(n) && n >= 0) q.points = n;
      }
      next[idx] = q;
      return next;
    });
    if (docType === 'open') {
      setGenQuestions(prev => {
        if (!prev[idx]) return prev;
        const next = [...prev];
        const q = { ...next[idx] };
        if (field === 'text') q.text = val;
        if (field === 'option' && optIdx !== undefined) {
          const newOpts = [...(q.options ?? [])];
          const wasCorrect = newOpts[optIdx] === q.answer;
          newOpts[optIdx] = val;
          q.options = newOpts;
          if (wasCorrect) q.answer = val;
        }
        if (field === 'points') {
          const n = Number(val);
          if (!Number.isNaN(n) && n >= 0) q.points = n;
        }
        next[idx] = q;
        return next;
      });
    } else {
      setQuizQuestions(prev => {
        if (!prev[idx]) return prev;
        const next = [...prev];
        const q = { ...next[idx] };
        if (field === 'text') q.pregunta = val;
        if (field === 'option' && optIdx !== undefined) {
          const newOpts = [...q.opciones];
          const wasCorrect = newOpts[optIdx] === q.respuesta;
          newOpts[optIdx] = val;
          q.opciones = newOpts;
          if (wasCorrect) q.respuesta = val;
        }
        next[idx] = q;
        return next;
      });
    }
  };

  const addQuestion = () => {
    if (docType === 'open') {
      setQuestions(prev => [...prev, { type: 'open', text: '', points: 5, answerLines }]);
      setGenQuestions(prev => [...prev, { type: 'open', text: '', points: 5 }]);
    } else {
      setQuestions(prev => [...prev, {
        type: 'mcq', text: '', points: 10,
        options: ['Opción A', 'Opción B', 'Opción C', 'Opción D'],
        correctAnswer: 'Opción A',
      }]);
      setQuizQuestions(prev => [...prev, {
        pregunta: '', opciones: ['Opción A', 'Opción B', 'Opción C', 'Opción D'],
        respuesta: 'Opción A', explicacion: '',
      }]);
    }
  };

  const removeQuestion = (idx: number) => {
    setQuestions(prev => prev.filter((_, i) => i !== idx));
    if (docType === 'open') {
      setGenQuestions(prev => prev.filter((_, i) => i !== idx));
    } else {
      setQuizQuestions(prev => prev.filter((_, i) => i !== idx));
    }
  };

  const reset = () => {
    setGenerated(false);
    setQuestions([]);
    setGenQuestions([]);
    setQuizQuestions([]);
    setAssignmentType('qa');
    setSuggestedMaxScore(100);
    setPublished(false);
    setAiPrompt('');
    setMcqTopic('');
    setTitle('');
    setSources([]);
    // `unit` is not cleared here on purpose — the class + topic usually carry
    // over to the next generation in the same session; the docType toggle
    // already resets it via CurriculumPicker's own classId-keyed effect.
  };

  // ── Export ────────────────────────────────────────────────────────────────────

  const handleExport = () => {
    const valid = questions.filter(q => q.text.trim().length > 0);
    if (valid.length === 0) {
      Alert.alert('Sin preguntas', 'Escribe o genera al menos una pregunta.');
      return;
    }
    // Update answer lines on open questions based on current setting
    const withLines = valid.map(q =>
      q.type === 'open' ? { ...q, answerLines } : q
    );

    const opts: ExamPdfOptions = {
      docType: DOC_LABELS[docLabel] ?? docLabel,
      schoolName,
      teacherName,
      subject,
      grade,
      group,
      date: dateStr,
      title,
      instructions,
      questions: withLines,
      showAnswerKey: docType === 'mcq' ? showAnswerKey : false,
      showPoints,
    };
    openExamPrintWindow(opts);
  };

  // ── Publish ───────────────────────────────────────────────────────────────────
  // Assigns the generated content to the class, same as Tareas → Nueva /
  // Quiz → Nuevo — the step that was entirely missing from this screen, so
  // nothing created here ever reached a student's dashboard.

  const publish = async () => {
    if (!classId) {
      Alert.alert('Elige una clase', 'Selecciona una clase para publicar.');
      return;
    }
    setPublishing(true);
    try {
      if (docType === 'open') {
        const validQ = genQuestions.filter(q => q.text.trim().length > 0);
        if (assignmentType === 'qa' && validQ.length === 0) {
          Alert.alert('Sin preguntas', 'Genera o escribe al menos una pregunta.');
          return;
        }
        if (!instructions.trim()) {
          Alert.alert('Instrucciones requeridas', 'Las instrucciones no pueden estar vacías.');
          return;
        }
        await teacher.createAssignment({
          classId,
          title: title.trim() || undefined,
          instructions: instructions.trim(),
          assignmentType,
          questions: assignmentType === 'qa'
            ? validQ.map(q => ({
                text: q.text.trim(), points: q.points, type: q.type,
                options: q.options, answer: q.answer, fuentes: q.fuentes,
              }))
            : undefined,
          maxScore: suggestedMaxScore,
        });
        setPublished(true);
        Alert.alert('Tarea publicada', 'Tus alumnos la verán en la pestaña Trabajo.');
      } else {
        const validQ = quizQuestions.filter(
          q => q.pregunta.trim() && q.opciones.filter(o => o.trim()).length >= 2 && q.respuesta.trim(),
        );
        if (validQ.length === 0) {
          Alert.alert('Quiz incompleto', 'Cada pregunta necesita texto, al menos 2 opciones y una respuesta correcta.');
          return;
        }
        const meta = await teacher.publishQuiz({
          classId,
          questions: validQ.map(q => ({ ...q, opciones: q.opciones.map(o => o.trim()).filter(Boolean).slice(0, 4) })),
          topic: mcqTopic.trim() || undefined,
        });
        setPublished(true);
        Alert.alert('Quiz publicado', `Quiz ${meta.quiz_number} — tus alumnos lo verán en la pestaña Trabajo.`);
      }
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'No se pudo publicar.';
      Alert.alert('Error al publicar', msg);
    } finally {
      setPublishing(false);
    }
  };

  // ── Computed ──────────────────────────────────────────────────────────────────

  const totalPts = questions.reduce((s, q) => s + q.points, 0);
  const validQuestions = questions.filter(q => q.text.trim().length > 0);
  // The single displayed "question" is a synthesized essay prompt, not a real
  // genQuestions entry (a comprehension assignment publishes with no discrete
  // questions at all) — adding a manual question here wouldn't have anywhere
  // real to go, so the add button is hidden rather than silently dropping it.
  const isComprehensionFallback = docType === 'open' && assignmentType === 'comprehension' && genQuestions.length === 0;
  const canPublish = classId != null && !publishing && (
    docType === 'open'
      ? (assignmentType === 'comprehension' || genQuestions.some(q => q.text.trim().length > 0))
      : quizQuestions.some(q => q.pregunta.trim().length > 0)
  );

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Generar examen / tarea PDF" showBack />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ padding: 16, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
      >

        {/* ── SECTION 1: Document type ─────────────────────────────── */}
        {sectionCard(<>
          <SectionTitle icon="document-text-outline" label="Tipo de documento" />

          {/* Open / MCQ toggle */}
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
            {(['open', 'mcq'] as DocType[]).map(t => {
              const isActive = docType === t;
              return (
                <TouchableOpacity
                  key={t}
                  onPress={() => { setDocType(t); reset(); }}
                  style={{
                    flex: 1, paddingVertical: 10, borderRadius: radius.md,
                    alignItems: 'center', justifyContent: 'center', gap: 4,
                    backgroundColor: isActive ? colors.accent : colors.bgCardElevated,
                    borderWidth: 1,
                    borderColor: isActive ? colors.accent : colors.border,
                  }}
                >
                  <Ionicons
                    name={t === 'open' ? 'create-outline' : 'list-circle-outline'}
                    size={18}
                    color={isActive ? colors.bg : colors.textMuted}
                  />
                  <Text style={{ fontSize: 12, fontWeight: '700', color: isActive ? colors.bg : colors.textMuted }}>
                    {t === 'open' ? 'Preguntas abiertas' : 'Quiz MCQ'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[typography.caption, { marginBottom: 8 }]}>Etiqueta del documento</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 2 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {Object.keys(DOC_LABELS).map(lbl => (
                <TouchableOpacity
                  key={lbl}
                  onPress={() => setDocLabel(lbl)}
                  style={{
                    paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.full,
                    backgroundColor: docLabel === lbl ? colors.accent : colors.bgCardElevated,
                    borderWidth: 1, borderColor: docLabel === lbl ? colors.accent : colors.border,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '700', color: docLabel === lbl ? colors.bg : colors.textMuted }}>
                    {lbl}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        </>)}

        {/* ── SECTION 2: Header info ───────────────────────────────── */}
        {sectionCard(<>
          <SectionTitle icon="school-outline" label="Información del encabezado" />

          {/* Class picker — auto-fills subject, grade, group */}
          <Text style={[typography.captionBold, { marginBottom: 6 }]}>
            Selecciona tu clase
          </Text>
          <Text style={[typography.caption, { marginBottom: 10, lineHeight: 16 }]}>
            Elige año, sección y materia para rellenar los campos automáticamente.
          </Text>
          {loadingClasses
            ? <ActivityIndicator color={colors.accent} style={{ marginBottom: 12 }} />
            : <ClassHierarchyPicker
                classes={classes}
                classId={classId}
                onSelectClass={setClassId}
                lt={lt}
                yearLabel="Año"
                sectionLabel="Sección"
                subjectLabel="Materia"
              />
          }

          {/* Auto-filled class summary */}
          {selectedClass ? (
            <View style={{
              flexDirection: 'row', alignItems: 'center', gap: 8,
              backgroundColor: `${colors.success}12`,
              borderRadius: radius.md, borderWidth: 1, borderColor: `${colors.success}33`,
              padding: 10, marginBottom: 12,
            }}>
              <Ionicons name="checkmark-circle" size={16} color={colors.success} />
              <View style={{ flex: 1 }}>
                <Text style={[typography.captionBold, { color: colors.success, fontSize: 12 }]}>
                  Clase seleccionada
                </Text>
                <Text style={[typography.caption, { fontSize: 11, marginTop: 1 }]}>
                  {selectedClass.subject} · {gradeFullSecundariaLine(selectedClass.grade, lt)} · Sección {selectedClass.group_name}
                </Text>
              </View>
              <TouchableOpacity onPress={() => { setClassId(null); setSubject(''); setGrade(''); setGroup(''); }}>
                <Ionicons name="close-circle-outline" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          ) : null}

          <View style={{ height: 1, backgroundColor: colors.border, marginBottom: 12 }} />

          <FieldRow label="Nombre de la escuela">
            <TextInput
              value={schoolName}
              onChangeText={setSchoolName}
              placeholder="Ej: Escuela Secundaria Técnica No. 45"
              placeholderTextColor={colors.textMuted}
              style={[input]}
            />
          </FieldRow>

          <FieldRow label="Nombre del docente">
            <TextInput
              value={teacherName}
              onChangeText={setTeacherName}
              placeholder="Prof. ..."
              placeholderTextColor={colors.textMuted}
              style={[input]}
            />
          </FieldRow>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <FieldRow label="Fecha">
                <TextInput
                  value={dateStr}
                  onChangeText={setDateStr}
                  placeholder="DD/MM/AAAA"
                  placeholderTextColor={colors.textMuted}
                  style={[input]}
                />
              </FieldRow>
            </View>
            <View style={{ flex: 2 }}>
              <FieldRow label="Título / Tema (opcional)">
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Ej: Unidad 3 · La Revolución Mexicana"
                  placeholderTextColor={colors.textMuted}
                  style={[input]}
                />
              </FieldRow>
            </View>
          </View>

          <FieldRow label="Instrucciones para el alumno">
            <TextInput
              value={instructions}
              onChangeText={setInstructions}
              multiline
              numberOfLines={3}
              style={[input, { height: 76, textAlignVertical: 'top', paddingTop: 8 }]}
              placeholderTextColor={colors.textMuted}
              placeholder="Lee cada pregunta con atención..."
            />
          </FieldRow>
        </>)}

        {/* ── SECTION 3: AI Generation ─────────────────────────────── */}
        {sectionCard(<>
          <SectionTitle icon="sparkles" label="Generar preguntas con IA" />

          {docType === 'open' ? (
            /* Open-ended: same grounded flow as Tareas → Nueva — pick the
               class (above) and the book topic, then just describe the format. */
            <>
              {!selectedClass ? (
                <View style={{
                  flexDirection: 'row', alignItems: 'center', gap: 8,
                  backgroundColor: `${colors.warning}10`,
                  borderRadius: radius.md, borderWidth: 1, borderColor: `${colors.warning}33`,
                  padding: 10, marginBottom: 12,
                }}>
                  <Ionicons name="alert-circle-outline" size={16} color={colors.warning} />
                  <Text style={[typography.caption, { flex: 1, fontSize: 12 }]}>
                    Selecciona una clase en «Información del encabezado» para continuar.
                  </Text>
                </View>
              ) : null}

              <Text style={[typography.captionBold, { marginBottom: 6 }]}>Tema del libro</Text>
              <Text style={[typography.caption, { marginBottom: 10, lineHeight: 17 }]}>
                Elige la unidad del libro SEP. La IA sólo podrá usar el contenido de ese tema,
                y cada pregunta indicará de qué página salió.
              </Text>
              <View style={{ marginBottom: 14 }}>
                <CurriculumPicker classId={classId} value={unit} onSelect={setUnit} />
              </View>

              <Text style={[typography.captionBold, { marginBottom: 6 }]}>Formato</Text>
              <Text style={[typography.caption, { marginBottom: 10, lineHeight: 17 }]}>
                Describe el formato (cuántas preguntas, de qué tipo). El tema viene del libro.
              </Text>

              <TextInput
                value={aiPrompt}
                onChangeText={setAiPrompt}
                multiline
                numberOfLines={3}
                placeholder={
                  unit
                    ? `Ej: 5 preguntas sobre ${unit.title}, 10 pts cada una`
                    : 'Ej: 5 preguntas abiertas, 10 pts cada una'
                }
                placeholderTextColor={colors.textMuted}
                style={[input, { height: 88, textAlignVertical: 'top', paddingTop: 10, marginBottom: 10 }]}
              />

              {/* Quick chips */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {QUICK_PROMPTS.map(chip => (
                    <TouchableOpacity
                      key={chip}
                      onPress={() => {
                        setAiPrompt(p => (!p.trim() ? chip : `${p}, ${chip.toLowerCase()}`));
                      }}
                      style={{
                        paddingHorizontal: 10, paddingVertical: 5,
                        borderRadius: radius.full, borderWidth: 1,
                        borderColor: colors.accent, backgroundColor: colors.bg,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '600', color: colors.accent }}>{chip}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              <TouchableOpacity
                onPress={generateOpen}
                disabled={generating || !aiPrompt.trim() || !classId}
                style={{
                  flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
                  paddingVertical: 11, borderRadius: radius.md,
                  backgroundColor: (!aiPrompt.trim() || !classId) ? colors.bgCardElevated : generating ? colors.accentSoft : colors.accent,
                }}
              >
                {generating
                  ? <ActivityIndicator size="small" color={colors.bg} />
                  : <Ionicons name="sparkles" size={15} color={(!aiPrompt.trim() || !classId) ? colors.textMuted : colors.bg} />}
                <Text style={{ fontWeight: '700', fontSize: 14, color: (!aiPrompt.trim() || !classId) ? colors.textMuted : colors.bg }}>
                  {generating ? 'Generando…' : 'Generar preguntas'}
                </Text>
              </TouchableOpacity>

              {/* Sources — the same verification guarantee Tareas provides */}
              {sources.length > 0 ? (
                <View style={{
                  marginTop: 14, padding: 12, borderRadius: radius.md,
                  backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: colors.border,
                }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <Ionicons name="library-outline" size={14} color={colors.accent} />
                    <Text style={[typography.captionBold, { fontSize: 12 }]}>
                      Fuentes del libro ({sources.length})
                    </Text>
                  </View>
                  {Object.entries(
                    sources.reduce<Record<string, number[]>>((acc, f) => {
                      const pages = acc[f.libro] ?? [];
                      if (f.pagina != null && !pages.includes(f.pagina)) pages.push(f.pagina);
                      acc[f.libro] = pages;
                      return acc;
                    }, {}),
                  ).map(([libro, pages]) => {
                    const sorted = [...pages].sort((a, b) => a - b);
                    return (
                      <Text key={libro} style={[typography.caption, { fontSize: 11, lineHeight: 17 }]}>
                        📖 {libro}
                        {sorted.length > 0 ? ` — ${sorted.length === 1 ? 'pág.' : 'págs.'} ${sorted.join(', ')}` : ''}
                      </Text>
                    );
                  })}
                </View>
              ) : null}
            </>
          ) : (
            /* MCQ: class + topic */
            <>
              <Text style={[typography.caption, { marginBottom: 10, lineHeight: 17 }]}>
                Las preguntas se generan desde el libro de la materia. Selecciona tu clase en la sección de encabezado arriba.
              </Text>

              {selectedClass ? (
                <View style={{
                  flexDirection: 'row', alignItems: 'center', gap: 8,
                  backgroundColor: `${colors.accent}10`,
                  borderRadius: radius.md, borderWidth: 1, borderColor: `${colors.accent}33`,
                  padding: 10, marginBottom: 12,
                }}>
                  <Ionicons name="school-outline" size={16} color={colors.accent} />
                  <Text style={[typography.captionBold, { flex: 1, fontSize: 12, color: colors.accent }]}>
                    {selectedClass.subject} · {gradeFullSecundariaLine(selectedClass.grade, lt)} · Sección {selectedClass.group_name}
                  </Text>
                </View>
              ) : (
                <View style={{
                  flexDirection: 'row', alignItems: 'center', gap: 8,
                  backgroundColor: `${colors.warning}10`,
                  borderRadius: radius.md, borderWidth: 1, borderColor: `${colors.warning}33`,
                  padding: 10, marginBottom: 12,
                }}>
                  <Ionicons name="alert-circle-outline" size={16} color={colors.warning} />
                  <Text style={[typography.caption, { flex: 1, fontSize: 12 }]}>
                    Selecciona una clase en «Información del encabezado» para continuar.
                  </Text>
                </View>
              )}

              <FieldRow label="Tema">
                <TextInput
                  value={mcqTopic}
                  onChangeText={(v) => { setMcqTopic(v); setTopicNotFoundError(null); }}
                  placeholder="Ej: Comprensión lectora, Revolución Industrial"
                  placeholderTextColor={colors.textMuted}
                  style={[input]}
                />
              </FieldRow>

              {/* Error card: backend confirmed topic is not in the book index */}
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
                            onPress={() => { setMcqTopic(t); setTopicNotFoundError(null); }}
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

              <Text style={[typography.captionBold, { marginBottom: 8 }]}>Número de preguntas</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                {MCQ_QUESTION_COUNTS.map(n => (
                  <TouchableOpacity
                    key={n}
                    onPress={() => setMcqCount(n)}
                    style={{
                      flex: 1, paddingVertical: 10, borderRadius: radius.md, alignItems: 'center',
                      backgroundColor: mcqCount === n ? `${colors.accent}22` : colors.bgCardElevated,
                      borderWidth: 1,
                      borderColor: mcqCount === n ? colors.accent : colors.border,
                    }}
                  >
                    <Text style={{ fontSize: 14, fontWeight: '700', color: mcqCount === n ? colors.accent : colors.textMuted }}>
                      {n}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TouchableOpacity
                onPress={generateMcq}
                disabled={generating || !mcqTopic.trim() || !classId}
                style={{
                  flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
                  paddingVertical: 11, borderRadius: radius.md,
                  backgroundColor: (!mcqTopic.trim() || !classId)
                    ? colors.bgCardElevated
                    : generating ? colors.accentSoft : colors.accent,
                }}
              >
                {generating
                  ? <ActivityIndicator size="small" color={colors.bg} />
                  : <Ionicons name="sparkles" size={15}
                      color={(!mcqTopic.trim() || !classId) ? colors.textMuted : colors.bg}
                    />}
                <Text style={{
                  fontWeight: '700', fontSize: 14,
                  color: (!mcqTopic.trim() || !classId) ? colors.textMuted : colors.bg,
                }}>
                  {generating ? 'Generando…' : 'Generar quiz MCQ'}
                </Text>
              </TouchableOpacity>
            </>
          )}
        </>)}

        {/* ── SECTION 4: Question editor ───────────────────────────── */}
        {questions.length > 0 && (
          sectionCard(<>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="list-outline" size={15} color={colors.accent} />
                <Text style={[typography.captionBold, { fontSize: 13, color: colors.accent }]}>
                  Preguntas ({questions.length}) · {totalPts} pts
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                <TouchableOpacity onPress={reset}>
                  <Text style={[typography.caption, { color: '#ef4444', fontSize: 12, fontWeight: '600' }]}>
                    Borrar todo
                  </Text>
                </TouchableOpacity>
                {!isComprehensionFallback && (
                  <TouchableOpacity onPress={addQuestion} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                    <Ionicons name="add-circle-outline" size={15} color={colors.accent} />
                    <Text style={[typography.link, { fontSize: 12 }]}>Agregar</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Answer lines setting (open only) */}
            {docType === 'open' && (
              <View style={{ marginBottom: 12 }}>
                <Text style={[typography.captionBold, { marginBottom: 8, fontSize: 12 }]}>
                  Líneas de respuesta por pregunta
                </Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {ANSWER_LINE_OPTIONS.map(n => (
                    <TouchableOpacity
                      key={n}
                      onPress={() => setAnswerLines(n)}
                      style={{
                        flex: 1, paddingVertical: 8, borderRadius: radius.md, alignItems: 'center',
                        backgroundColor: answerLines === n ? `${colors.accent}22` : colors.bgCardElevated,
                        borderWidth: 1, borderColor: answerLines === n ? colors.accent : colors.border,
                      }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '700', color: answerLines === n ? colors.accent : colors.textMuted }}>
                        {n}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            {questions.map((q, i) =>
              q.type === 'open'
                ? <OpenQuestionCard
                    key={i} q={q as PdfOpenQuestion} index={i} answerLines={answerLines}
                    onUpdate={(f, v) => updateOpenQuestion(i, f, v)}
                    onRemove={() => removeQuestion(i)}
                  />
                : <McqQuestionCard
                    key={i} q={q as PdfMcqQuestion} index={i}
                    onUpdateQuestion={text => updateMcqQuestion(i, 'text', text)}
                    onUpdateOption={(oi, v) => updateMcqQuestion(i, 'option', v, oi)}
                    onUpdatePoints={pts => updateMcqQuestion(i, 'points', pts)}
                    onRemove={() => removeQuestion(i)}
                  />
            )}
          </>)
        )}

        {/* ── SECTION 5: PDF options ───────────────────────────────── */}
        {questions.length > 0 && sectionCard(<>
          <SectionTitle icon="settings-outline" label="Opciones del PDF" />

          <Toggle
            value={showPoints}
            onChange={setShowPoints}
            label="Mostrar puntaje por pregunta"
            desc="Ej: (10 pts) al lado de cada pregunta"
          />
          <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 8 }} />

          {docType === 'mcq' && <>
            <Toggle
              value={showAnswerKey}
              onChange={setShowAnswerKey}
              label="Incluir clave de respuestas"
              desc="Página separada al final solo para el docente"
            />
            <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 8 }} />
          </>}

          {docType === 'open' && <>
            <View>
              <Text style={[typography.captionBold, { marginBottom: 8, fontSize: 13 }]}>
                Líneas de respuesta
              </Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {ANSWER_LINE_OPTIONS.map(n => (
                  <TouchableOpacity
                    key={n}
                    onPress={() => setAnswerLines(n)}
                    style={{
                      flex: 1, paddingVertical: 8, borderRadius: radius.md, alignItems: 'center',
                      backgroundColor: answerLines === n ? `${colors.accent}22` : colors.bgCardElevated,
                      borderWidth: 1, borderColor: answerLines === n ? colors.accent : colors.border,
                    }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '700', color: answerLines === n ? colors.accent : colors.textMuted }}>{n}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </>}
        </>)}

        {/* ── SECTION 6: Export ─────────────────────────────────────── */}
        {questions.length > 0 && (
          <View style={{ gap: 10, marginTop: 4 }}>
            {/* Summary badge */}
            <View style={{
              flexDirection: 'row', alignItems: 'center', gap: 10,
              backgroundColor: colors.accentBg, borderRadius: radius.md,
              padding: 12, borderWidth: 1, borderColor: `${colors.accent}33`,
            }}>
              <Ionicons name="document-text" size={20} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={[typography.captionBold, { color: colors.accent }]}>
                  {docLabel} listo para exportar
                </Text>
                <Text style={[typography.caption, { marginTop: 2 }]}>
                  {validQuestions.length} pregunta(s) · {totalPts} pts totales
                  {docType === 'mcq' && showAnswerKey ? ' · Incluye clave de respuestas' : ''}
                </Text>
              </View>
            </View>

            {!classId && (
              <View style={{
                flexDirection: 'row', alignItems: 'center', gap: 8,
                backgroundColor: `${colors.warning}10`,
                borderRadius: radius.md, borderWidth: 1, borderColor: `${colors.warning}33`,
                padding: 10,
              }}>
                <Ionicons name="alert-circle-outline" size={16} color={colors.warning} />
                <Text style={[typography.caption, { flex: 1, fontSize: 12 }]}>
                  Selecciona una clase para poder publicar esto a tus alumnos.
                </Text>
              </View>
            )}

            <TouchableOpacity
              onPress={publish}
              disabled={!canPublish}
              style={{
                flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                paddingVertical: 14, borderRadius: radius.md,
                backgroundColor: canPublish ? colors.accent : colors.bgCardElevated,
              }}
            >
              {publishing
                ? <ActivityIndicator size="small" color={colors.bg} />
                : <Ionicons
                    name="cloud-upload-outline"
                    size={20}
                    color={canPublish ? colors.bg : colors.textMuted}
                  />}
              <Text style={{
                fontWeight: '800', fontSize: 15,
                color: canPublish ? colors.bg : colors.textMuted,
              }}>
                {publishing ? 'Publicando…' : published ? 'Publicado ✓ — Publicar de nuevo' : 'Publicar para alumnos'}
              </Text>
            </TouchableOpacity>
            {published && (
              <Text style={[typography.caption, { textAlign: 'center', color: colors.success, fontSize: 12 }]}>
                Tus alumnos ya pueden verlo en la pestaña Trabajo.
              </Text>
            )}

            <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 2 }} />

            <TouchableOpacity
              onPress={handleExport}
              disabled={validQuestions.length === 0}
              style={{
                flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                paddingVertical: 14, borderRadius: radius.md,
                backgroundColor: validQuestions.length > 0 ? colors.accent : colors.bgCardElevated,
                opacity: validQuestions.length > 0 ? 0.85 : 1,
              }}
            >
              <Ionicons
                name="print-outline"
                size={20}
                color={validQuestions.length > 0 ? colors.bg : colors.textMuted}
              />
              <Text style={{
                fontWeight: '800', fontSize: 15,
                color: validQuestions.length > 0 ? colors.bg : colors.textMuted,
              }}>
                Exportar / Imprimir PDF
              </Text>
            </TouchableOpacity>

            {Platform.OS === 'web' && (
              <Text style={[typography.caption, { textAlign: 'center', lineHeight: 17 }]}>
                Se abrirá una vista previa del examen. Usa el botón «Imprimir / Guardar PDF»
                {'\n'}o el menú de tu navegador (Ctrl+P) para guardar como PDF.
              </Text>
            )}
            {Platform.OS !== 'web' && (
              <View style={{
                backgroundColor: '#fef2f2', borderRadius: radius.md, padding: 12,
                borderWidth: 1, borderColor: '#fca5a5',
              }}>
                <Text style={{ fontSize: 12, color: '#dc2626', textAlign: 'center' }}>
                  La exportación PDF está disponible en la versión web de Arcadia.
                  Abre arcadia.app en tu navegador para exportar.
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Empty state prompt */}
        {questions.length === 0 && generated === false && (
          <View style={{ alignItems: 'center', paddingVertical: 24, gap: 8 }}>
            <Ionicons name="document-outline" size={40} color={colors.textMuted} />
            <Text style={[typography.caption, { textAlign: 'center', lineHeight: 18 }]}>
              Llena la información del encabezado y genera{'\n'}preguntas con IA para continuar.
            </Text>
          </View>
        )}

      </ScrollView>
    </SafeAreaView>
  );
}
