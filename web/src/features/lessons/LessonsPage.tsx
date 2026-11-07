import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import type { LessonPlanSummary } from '@/api';
import { messageForError, teacher } from '@/api';
import type { SelectedUnit } from '@/features/assignments/CurriculumPicker';
import { CurriculumPicker } from '@/features/assignments/CurriculumPicker';
import { ClassFilter, WithClasses } from '@/features/insights/ClassFilter';
import { ResourceFrame } from '@/features/teacher/ResourceFrame';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { Button, Card, CardHeader, EmptyState, FormError, Muted, QueryState, Stack, Table, TextField } from '@/ui';
import { isLessonMinutes } from '@shared/lessons/lessonPlanContract';
import { formatLessonDate } from './lessonFormat';
import styles from './lessons.module.css';
import { useFeatureView } from '@/features/usage/useFeatureView';

/** `/docente/lecciones`: the teacher's lesson plans and a form to generate a new one from the textbook. */
export function LessonsPage() {
  useFeatureView('lesson_plans');
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const list = useQuery({ queryKey: ['teacher', 'lessons'], queryFn: () => teacher.lessons() });
  const [classId, setClassId] = useState('');
  const [unit, setUnit] = useState<SelectedUnit | null>(null);
  const [topic, setTopic] = useState('');
  const [minutes, setMinutes] = useState('50');
  const [lessonDate, setLessonDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const activeId = classId || classes.data?.[0]?.id || '';

  const generate = useMutation({
    mutationFn: () => teacher.generateLesson({
      classId: activeId, unitId: unit?.tocItemId ?? null, topic: topic.trim() || undefined, minutes: Number(minutes),
      lessonDate: lessonDate || null, language: locale,
    }),
    onSuccess: (plan) => {
      void qc.invalidateQueries({ queryKey: ['teacher', 'lessons'] });
      qc.setQueryData(['teacher', 'lesson', plan.id], plan);
      navigate(`/docente/lecciones/${encodeURIComponent(plan.id)}`);
    },
    onError: (err) => setError(messageForError(err, t('errors.generic'))),
  });

  function onGenerate() {
    if (!isLessonMinutes(Number(minutes))) return setError(t('lessons.minutesInvalid'));
    if (!unit && !topic.trim()) return setError(t('lessons.topicRequired'));
    setError(null);
    generate.mutate();
  }

  const columns: Column<LessonPlanSummary>[] = [
    {
      key: 'plan',
      header: t('lessons.colPlan'),
      render: (p) => (
        <Link to={`/docente/lecciones/${encodeURIComponent(p.id)}`}>
          <strong>{p.title}</strong>
        </Link>
      ),
    },
    { key: 'class', header: t('lessons.colClass'), render: (p) => t('assign.classOption', { grade: t(gradeKey(p.grade)), group: p.groupName, subject: p.subject }) },
    { key: 'minutes', header: t('lessons.colMinutes'), numeric: true, render: (p) => p.minutes },
    { key: 'date', header: t('lessons.colDate'), render: (p) => (p.lessonDate ? formatLessonDate(p.lessonDate, locale) : t('lessons.noDate')) },
    { key: 'updated', header: t('lessons.colUpdated'), render: (p) => formatDate(p.updatedAt, locale) },
  ];

  return (
    <ResourceFrame title={t('lessons.title')} subtitle={t('lessons.subtitle')} current={t('lessons.title')}>
      <WithClasses query={classes}>
        {(rows) => (
          <Card>
            <CardHeader title={t('lessons.newTitle')} />
            <Stack gap={5}>
              <Muted>{t('lessons.newHint')}</Muted>
              <div className={styles.form}>
                <ClassFilter
                  classes={rows}
                  value={activeId}
                  onChange={(v) => {
                    setClassId(v);
                    setUnit(null);
                  }}
                  label={t('lessons.class')}
                />
                <TextField label={t('lessons.minutes')} hint={t('lessons.minutesHint')} type="number" inputMode="numeric" min={30} max={120} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
                <TextField label={t('lessons.date')} hint={t('lessons.dateHint')} type="date" value={lessonDate} onChange={(e) => setLessonDate(e.target.value)} />
                <TextField label={t('lessons.topic')} hint={t('lessons.topicHint')} maxLength={300} value={topic} onChange={(e) => setTopic(e.target.value)} />
              </div>
              {activeId && <CurriculumPicker classId={activeId} value={unit} onChange={setUnit} hint={t('lessons.unitHint')} />}
              <FormError>{error}</FormError>
              <div>
                <Button icon={<Sparkles size={16} />} onClick={onGenerate} loading={generate.isPending} disabled={!activeId}>
                  {generate.isPending ? t('lessons.generating') : t('lessons.generate')}
                </Button>
              </div>
            </Stack>
          </Card>
        )}
      </WithClasses>
      <Card>
        <CardHeader title={t('lessons.listCaption')} />
        <QueryState query={list}>
          {({ lessons }) =>
            lessons.length === 0 ? (
              <EmptyState title={t('lessons.empty')} text={t('lessons.emptyText')} />
            ) : (
              <Table caption={t('lessons.listCaption')} columns={columns} rows={lessons} rowKey={(p) => p.id} emptyText="" />
            )
          }
        </QueryState>
      </Card>
    </ResourceFrame>
  );
}
