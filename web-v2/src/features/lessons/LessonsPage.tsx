import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { messageForError, teacher } from '@/api';
import type { LessonPlan } from '@/api/proposed';
import { lessons } from '@/api/proposed';
import type { SelectedUnit } from '@/features/assignments/CurriculumPicker';
import { CurriculumPicker } from '@/features/assignments/CurriculumPicker';
import { ClassFilter } from '@/features/insights/ClassFilter';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { Button, Card, CardHeader, EmptyState, FormError, QueryState, Select, Stack, Table, TextField, useToast } from '@/ui';
import { ResourceFrame } from '@/features/teacher/ResourceFrame';
import styles from './lessons.module.css';

/** US-11: generate a lesson outline and script for a unit. */
export function LessonsPage() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const list = useQuery({ queryKey: ['teacher', 'lessons'], queryFn: () => lessons.list() });
  const [classId, setClassId] = useState('');
  const [unit, setUnit] = useState<SelectedUnit | null>(null);
  const [minutes, setMinutes] = useState('50');
  const [source, setSource] = useState<'textbook' | 'materials'>('textbook');
  const [error, setError] = useState<string | null>(null);
  const activeId = classId || classes.data?.[0]?.id || '';

  const generate = useMutation({
    mutationFn: () => lessons.generate({ classId: activeId, unitId: unit!.tocItemId, minutes: Number(minutes), source }),
    onSuccess: (plan) => {
      void qc.invalidateQueries({ queryKey: ['teacher', 'lessons'] });
      navigate(`/docente/lecciones/${plan.id}`);
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  function onGenerate() {
    const m = Number(minutes);
    if (!unit) return setError(t('lessons.unitRequired'));
    if (!Number.isInteger(m) || m < 30 || m > 120) return setError(t('lessons.minutesInvalid'));
    setError(null);
    generate.mutate();
  }

  const columns: Column<LessonPlan>[] = [
    {
      key: 'unit',
      header: t('lessons.listCaption'),
      render: (p) => (
        <Link to={`/docente/lecciones/${p.id}`}>
          <strong>{p.unit_name}</strong>
        </Link>
      ),
    },
    { key: 'class', header: t('lessons.class'), render: (p) => `${t(gradeKey(p.grade))} · ${p.subject}` },
    { key: 'minutes', header: t('lessons.minutes'), numeric: true, render: (p) => p.minutes },
    { key: 'date', header: t('quizGen.colCreated'), render: (p) => formatDate(p.created_at, locale) },
  ];

  return (
    <ResourceFrame title={t('lessons.title')} subtitle={t('lessons.subtitle')} current={t('lessons.title')}>
      <Card>
        <CardHeader title={t('lessons.newTitle')} />
        <Stack gap={5}>
          <div className={styles.form}>
            <ClassFilter
              classes={classes.data ?? []}
              value={activeId}
              onChange={(v) => {
                setClassId(v);
                setUnit(null);
              }}
              label={t('lessons.class')}
            />
            <TextField label={t('lessons.minutes')} hint={t('lessons.minutesHint')} type="number" min={30} max={120} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            <Select
              label={t('lessons.source')}
              value={source}
              onChange={(e) => setSource(e.target.value as typeof source)}
              options={[
                { value: 'textbook', label: t('lessons.sourceTextbook') },
                { value: 'materials', label: t('lessons.sourceMaterials') },
              ]}
            />
          </div>
          {activeId && <CurriculumPicker classId={activeId} value={unit} onChange={setUnit} />}
          <FormError>{error}</FormError>
          <div>
            <Button icon={<Sparkles size={16} />} onClick={onGenerate} loading={generate.isPending} disabled={!list.isSuccess || !classes.isSuccess || !activeId}>
              {generate.isPending ? t('lessons.generating') : t('lessons.generate')}
            </Button>
          </div>
        </Stack>
      </Card>
      <QueryState optionalService query={list}>
        {(rows) => (rows.length === 0 ? <EmptyState title={t('lessons.empty')} text={t('lessons.emptyText')} /> : <Table caption={t('lessons.listCaption')} columns={columns} rows={rows} rowKey={(p) => p.id} emptyText="" />)}
      </QueryState>
    </ResourceFrame>
  );
}
