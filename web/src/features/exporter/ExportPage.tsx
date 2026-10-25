import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { messageForError, teacher } from '@/api';
import { useAuth } from '@/auth';
import { gradeKey, useI18n } from '@/i18n';
import { buildEssayPromptQuestion, needsEssayFallback } from '@/lib/comprehensionPdf';
import { assignmentQuestionsToPdf, openExamPrintWindow, todayMX } from '@/lib/exportPdf';
import { Button, Card, Checkbox, EmptyState, QueryState, Select, Stack, TextArea, useToast } from '@/ui';
import { ResourceFrame } from '@/features/teacher/ResourceFrame';

const TYPES = ['EXAMEN', 'TAREA', 'PRÁCTICA'] as const;

/** Printable exam from a published assignment (ported from Expo's exportar + exportPdf). */
export function ExportPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const list = useQuery({ queryKey: ['teacher', 'assignments'], queryFn: () => teacher.assignments() });
  const [id, setId] = useState('');
  const [docType, setDocType] = useState<(typeof TYPES)[number]>('EXAMEN');
  const [answerKey, setAnswerKey] = useState(true);
  const [points, setPoints] = useState(true);
  const [notes, setNotes] = useState('');

  const print = useMutation({
    mutationFn: async (assignmentId: string) => {
      const { assignment: a } = await teacher.assignmentSubmissions(assignmentId);
      let questions = assignmentQuestionsToPdf(a.questions.map((q) => ({ ...q, points: q.points ?? 10 })));
      if (needsEssayFallback(questions.length)) questions = [buildEssayPromptQuestion({ title: a.title, maxScore: a.max_score })];
      return openExamPrintWindow({
        docType,
        schoolName: user?.schoolName ?? '',
        teacherName: user ? `${user.nombre} ${user.apellido}` : '',
        subject: a.subject,
        grade: t(gradeKey(a.grade)),
        group: a.group_name,
        date: todayMX(),
        title: a.title,
        instructions: a.instructions,
        questions,
        showAnswerKey: answerKey,
        showPoints: points,
        teacherNotes: notes.trim() || undefined,
      });
    },
    onSuccess: (r) => {
      if (r === 'blocked') toast.error(t('exporter.blocked'));
      if (r === 'empty') toast.error(t('exporter.empty'));
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  return (
    <ResourceFrame title={t('exporter.title')} subtitle={t('exporter.subtitle')} current={t('exporter.title')}>
      <QueryState query={list}>
        {(rows) => {
          if (rows.length === 0) return <EmptyState title={t('exporter.none')} />;
          const active = id || rows[0]!.id;
          return (
            <Card>
              <Stack gap={5}>
                <Select
                  label={t('exporter.assignment')}
                  value={active}
                  onChange={(e) => setId(e.target.value)}
                  options={rows.map((a) => ({ value: a.id, label: `${a.title} · ${t(gradeKey(a.grade))} ${a.group_name}` }))}
                />
                <Select label={t('exporter.docType')} value={docType} onChange={(e) => setDocType(e.target.value as typeof docType)} options={TYPES.map((v) => ({ value: v, label: t(`exporter.types.${v}`) }))} />
                <Checkbox label={t('exporter.answerKey')} checked={answerKey} onChange={(e) => setAnswerKey(e.target.checked)} />
                <Checkbox label={t('exporter.points')} checked={points} onChange={(e) => setPoints(e.target.checked)} />
                <TextArea label={t('exporter.teacherNotes')} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
                <div>
                  <Button icon={<Printer size={16} />} onClick={() => print.mutate(active)} loading={print.isPending}>
                    {t('exporter.print')}
                  </Button>
                </div>
              </Stack>
            </Card>
          );
        }}
      </QueryState>
    </ResourceFrame>
  );
}
