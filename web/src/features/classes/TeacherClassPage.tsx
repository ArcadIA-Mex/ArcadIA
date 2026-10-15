import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Activity, Radio } from 'lucide-react';
import type { StudentStat } from '@/api';
import { teacher } from '@/api';
import type { MessageKey } from '@/i18n';
import { formatDateTime, formatNumber, gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { BackLink, buttonClass, Card, CardHeader, Grid, Meter, Muted, PageHeader, QueryState, Row, Stack, StatCard, StatGrid, Table } from '@/ui';
import homeStyles from '../home/Home.module.css';
import styles from './classes.module.css';
import { PromptFeed } from './PromptFeed';

export function TeacherClassPage() {
  const { id = '' } = useParams();
  const { t, locale } = useI18n();
  const cls = useQuery({ queryKey: ['teacher', 'class', id], queryFn: () => teacher.classById(id) });

  return (
    <Stack>
      <BackLink to="/docente/clases">{t('tclass.back')}</BackLink>
      <QueryState query={cls}>
        {(c) => (
          <>
            <PageHeader
              overline={c.subject}
              title={`${t(gradeKey(c.grade))} · ${c.group_name}`}
              actions={
                <Row gap={3}>
                  <Link to={`/docente/tareas/nueva?classId=${encodeURIComponent(c.id)}`} className={buttonClass('primary')}>{t('assign.new')}</Link>
                  <Link to={`/docente/clases/${c.id}/sesion`} className={buttonClass('secondary')}>
                    <Radio size={16} aria-hidden /> <span>{t('tclass.live')}</span>
                  </Link>
                </Row>
              }
            />
            <ClassBody grade={c.grade} group={c.group_name} locale={locale} />
          </>
        )}
      </QueryState>
    </Stack>
  );
}

function ClassBody({ grade, group, locale }: { grade: number; group: string; locale: 'es' | 'en' }) {
  const { t } = useI18n();
  const stats = useQuery({ queryKey: ['teacher', 'class-stats', grade, group], queryFn: () => teacher.classStats(grade, group) });
  const students = useQuery({ queryKey: ['teacher', 'students', grade, group], queryFn: () => teacher.students(grade, group) });
  const activity = useQuery({ queryKey: ['teacher', 'class-activity', grade, group], queryFn: () => teacher.classActivity(grade, group) });
  const agentLabel = (agent: string) => {
    const key = `agents.${agent}` as MessageKey;
    const v = t(key);
    return v === key ? agent : v;
  };

  const columns: Column<StudentStat>[] = [
    {
      key: 'name',
      header: t('home.teacher.student'),
      render: (s) => (
        <Link to={`/docente/alumnos/${s.id}`} className={styles.nameLink}>
          {s.nombre} {s.apellido}
        </Link>
      ),
    },
    { key: 'today', header: t('home.teacher.prompts'), numeric: true, render: (s) => formatNumber(s.prompts_today, locale) },
    { key: 'last', header: t('home.teacher.lastActivity'), render: (s) => (s.last_activity ? formatDateTime(s.last_activity, locale) : <Muted>{t('home.teacher.never')}</Muted>) },
  ];

  return (
    <>
      <QueryState query={stats}>
        {(s) => (
          <StatGrid>
            <StatCard tint="sage" icon={<Activity size={20} />} value={formatNumber(s.totalStudents, locale)} label={t('home.teacher.totalStudents')} />
            <StatCard tint="mint" icon={<Activity size={20} />} value={formatNumber(s.activeToday, locale)} label={t('home.teacher.activeToday')} />
            <StatCard tint="lavender" icon={<Activity size={20} />} value={formatNumber(s.promptsToday, locale)} label={t('home.teacher.promptsToday')} />
          </StatGrid>
        )}
      </QueryState>
      <Grid min={360}>
        <Stack gap={3}>
          <h2>{t('tclass.studentsTitle')}</h2>
          <QueryState query={students}>
            {(rows) => <Table caption={t('tclass.studentsCaption')} columns={columns} rows={rows} rowKey={(s) => s.id} emptyText={t('home.teacher.studentsEmpty')} />}
          </QueryState>
        </Stack>
        <QueryState query={activity}>
          {(a) => {
            const agentTotal = a.agentUsage.reduce((s, x) => s + x.count, 0);
            return (
              <Stack gap={5}>
                <Card>
                  <CardHeader title={t('tclass.agentsTitle')} />
                  {a.agentUsage.length === 0 ? (
                    <Muted>{t('tclass.noActivity')}</Muted>
                  ) : (
                    <ul className={homeStyles.bars}>
                      {a.agentUsage.map((x) => (
                        <li key={x.agent} className={homeStyles.barRow}>
                          <span>{agentLabel(x.agent)}</span>
                          <Meter value={x.count / Math.max(1, agentTotal)} label={agentLabel(x.agent)} />
                          <span className={homeStyles.barValue}>{x.count}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
                <Card>
                  <CardHeader title={t('tclass.recentTitle')} />
                  {a.recentPrompts.length === 0 ? (
                    <Muted>{t('tclass.noActivity')}</Muted>
                  ) : (
                    <PromptFeed label={t('tclass.recentTitle')} prompts={a.recentPrompts} />
                  )}
                </Card>
              </Stack>
            );
          }}
        </QueryState>
      </Grid>
    </>
  );
}
