import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { SchoolInsights } from '@/api/proposed';
import { insights } from '@/api/proposed';
import { formatDate, formatNumber, gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { Card, CardHeader, ColumnChart, EmptyState, Grid, Muted, QueryState, Select, Stack, Table, TextField } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import filterStyles from '../insights/insights.module.css';
import { GRADES } from './grades';

type SubjectRow = SchoolInsights['by_subject'][number];
const SUBJECTS = ['Saberes y pensamiento científico', 'Ética, naturaleza y sociedades', 'Lenguajes', 'De lo humano y lo comunitario'];

/** US-07: what students ask about and how deep their questions go, aggregated for the school. */
export function InsightsPage() {
  const { t, locale } = useI18n();
  const [grade, setGrade] = useState('');
  const [subject, setSubject] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const params = { grade: grade ? Number(grade) : undefined, subject: subject || undefined, from: from || undefined, to: to || undefined };
  const data = useQuery({ queryKey: ['admin', 'insights', params], queryFn: () => insights.school(params) });
  const n = (v: number) => formatNumber(v, locale);

  const columns: Column<SubjectRow>[] = [
    { key: 'group', header: t('insights.colGroup'), render: (r) => <strong>{`${t(gradeKey(r.grade))} · ${r.subject}`}</strong> },
    { key: 'count', header: t('insights.colCount'), numeric: true, render: (r) => n(r.count) },
    { key: 'units', header: t('insights.colUnits'), render: (r) => r.top_units.map((u) => `${u.unit_name} (${n(u.count)})`).join(', ') },
  ];

  return (
    <TeacherFrame surface title={t('insights.title')} subtitle={t('insights.subtitle')}>
      <div className={filterStyles.filters}>
        <Select
          label={t('insights.grade')}
          value={grade}
          onChange={(e) => setGrade(e.target.value)}
          options={[{ value: '', label: t('insights.allGrades') }, ...GRADES.map((g) => ({ value: String(g), label: t(gradeKey(g)) }))]}
        />
        <Select
          label={t('insights.subject')}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          options={[{ value: '', label: t('insights.allSubjects') }, ...SUBJECTS.map((s) => ({ value: s, label: s }))]}
        />
        <TextField label={t('insights.from')} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <TextField label={t('insights.to')} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <QueryState query={data}>
        {(d) => {
          const total = d.bloom.reduce((s, b) => s + b.count, 0);
          if (total === 0) return <EmptyState title={t('insights.empty')} />;
          const beyondRecall = total ? (total - (d.bloom.find((b) => b.level === 'remember')?.count ?? 0)) / total : 0;
          return (
            <>
              <Grid min={360}>
                <Card>
                  <CardHeader title={t('insights.volumeTitle')} />
                  <ColumnChart
                    label={t('insights.volumeLabel')}
                    data={d.weeks.map((w) => ({
                      key: w.week,
                      label: formatDate(new Date(`${w.week}T12:00:00`), locale, { day: 'numeric', month: 'short' }),
                      value: w.count,
                    }))}
                    formatValue={n}
                  />
                </Card>
                <Card>
                  <CardHeader title={t('insights.bloomTitle')} />
                  <ColumnChart
                    label={t('insights.bloomLabel')}
                    data={d.bloom.map((b) => ({ key: b.level, label: t(`insights.bloom.${b.level}`), value: b.count }))}
                    formatValue={n}
                  />
                  <p>{t('insights.depthSummary', { pct: Math.round(beyondRecall * 100) })}</p>
                </Card>
              </Grid>
              <Stack gap={3}>
                <h2>{t('insights.subjectsTitle')}</h2>
                <Table
                  caption={t('insights.subjectsCaption')}
                  columns={columns}
                  rows={d.by_subject}
                  rowKey={(r) => `${r.grade}-${r.subject}`}
                  emptyText={t('insights.empty')}
                />
                {d.suppressed_groups > 0 && <Muted>{t('insights.suppressed', { n: d.suppressed_groups, min: d.min_group_size })}</Muted>}
              </Stack>
            </>
          );
        }}
      </QueryState>
    </TeacherFrame>
  );
}
