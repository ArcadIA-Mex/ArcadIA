import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AdminAnalytics, RagStatus, TeacherStat } from '@/api';
import { admin } from '@/api';
import type { MessageKey } from '@/i18n';
import { formatNumber, gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { Badge, Card, CardHeader, Grid, Meter, Muted, QueryState, Select, Stack, Table } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import homeStyles from '../home/Home.module.css';

type GradeRow = AdminAnalytics['byGrade'][number];

export function AnalyticsPage() {
  const { t, locale } = useI18n();
  const [days, setDays] = useState(30);
  const analytics = useQuery({ queryKey: ['admin', 'analytics', days], queryFn: () => admin.analytics(days) });
  const teachers = useQuery({ queryKey: ['admin', 'teacher-stats'], queryFn: () => admin.teacherStats() });
  const content = useQuery({ queryKey: ['admin', 'rag-status'], queryFn: () => admin.ragStatus() });

  const n = (v: number) => formatNumber(v, locale);
  const agentLabel = (agent: string) => {
    const key = `agents.${agent}` as MessageKey;
    const label = t(key);
    return label === key ? agent : label;
  };

  const gradeColumns: Column<GradeRow>[] = [
    { key: 'grade', header: t('analytics.colGrade'), render: (g) => <strong>{t(gradeKey(g.grade))}</strong> },
    { key: 'prompts', header: t('analytics.colPrompts'), numeric: true, render: (g) => n(g.prompts) },
    { key: 'active', header: t('analytics.colActive'), numeric: true, render: (g) => n(g.active_students) },
  ];
  const teacherColumns: Column<TeacherStat>[] = [
    { key: 'name', header: t('analytics.colTeacher'), render: (r) => <strong>{`${r.nombre} ${r.apellido}`}</strong> },
    { key: 'classes', header: t('analytics.colClasses'), numeric: true, render: (r) => r.class_count },
    { key: 'students', header: t('analytics.colStudents'), numeric: true, render: (r) => n(r.student_count) },
    { key: 'prompts', header: t('analytics.colPrompts30'), numeric: true, render: (r) => n(r.prompts_30d) },
    { key: 'active', header: t('analytics.colActive30'), numeric: true, render: (r) => n(r.active_students_30d) },
  ];
  const contentColumns: Column<RagStatus>[] = [
    { key: 'book', header: t('analytics.colBook'), render: (r) => <strong>{r.book_title}</strong> },
    { key: 'grade', header: t('analytics.colGrade'), render: (r) => t(gradeKey(r.grade)) },
    {
      key: 'chunks',
      header: t('analytics.colChunks'),
      numeric: true,
      render: (r) => (r.chunk_count ? n(r.chunk_count) : <Badge tone="danger">{t('analytics.noContent')}</Badge>),
    },
  ];

  return (
    <TeacherFrame
      surface
      title={t('analytics.title')}
      subtitle={t('analytics.subtitle')}
      actions={
        <Select
          label={t('analytics.period')}
          value={String(days)}
          onChange={(e) => setDays(Number(e.target.value))}
          options={[7, 30, 90].map((d) => ({ value: String(d), label: t('analytics.days', { n: d }) }))}
        />
      }
    >
      <QueryState query={analytics}>
        {(a) => {
          const agentTotal = a.byAgent.reduce((s, x) => s + x.count, 0);
          return (
            <Grid min={340}>
              <Stack gap={3}>
                <h2>{t('analytics.byGradeTitle')}</h2>
                <Table
                  caption={t('analytics.byGradeCaption')}
                  columns={gradeColumns}
                  rows={a.byGrade}
                  rowKey={(g) => String(g.grade)}
                  emptyText={t('home.admin.groupsEmpty')}
                />
              </Stack>
              <Card>
                <CardHeader title={t('home.admin.byAgentTitle')} />
                <ul className={homeStyles.bars}>
                  {a.byAgent.map((x) => (
                    <li key={x.agent} className={homeStyles.barRow}>
                      <span>{agentLabel(x.agent)}</span>
                      <Meter value={x.count / Math.max(1, agentTotal)} label={agentLabel(x.agent)} />
                      <span className={homeStyles.barValue}>{n(x.count)}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </Grid>
          );
        }}
      </QueryState>
      <Stack gap={3}>
        <h2>{t('analytics.teachersTitle')}</h2>
        <QueryState query={teachers}>
          {(rows) => <Table caption={t('analytics.teachersCaption')} columns={teacherColumns} rows={rows} rowKey={(r) => r.id} emptyText={t('users.empty')} />}
        </QueryState>
      </Stack>
      <Stack gap={3}>
        <h2>{t('analytics.contentTitle')}</h2>
        <QueryState query={content}>
          {(rows) => (
            <>
              <Table
                caption={t('analytics.contentCaption')}
                columns={contentColumns}
                rows={rows}
                rowKey={(r) => `${r.grade}-${r.book_title}`}
                emptyText={t('users.empty')}
              />
              <Muted>{t('analytics.contentNote')}</Muted>
            </>
          )}
        </QueryState>
      </Stack>
    </TeacherFrame>
  );
}
