import { useQuery } from '@tanstack/react-query';
import { Activity, GraduationCap, MessagesSquare, Users } from 'lucide-react';
import type { AdminAnalytics } from '@/api';
import { admin } from '@/api';
import { useAuth } from '@/auth';
import type { MessageKey } from '@/i18n';
import { formatNumber, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { Button, Card, CardHeader, ErrorState, Meter, PageHeader, Skeleton, StatCard, StatGrid, Table } from '@/ui';
import styles from './Home.module.css';

const DAYS = 30;
type Group = AdminAnalytics['topGroups'][number];

export function AdminHome() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const analytics = useQuery({ queryKey: ['admin', 'analytics', DAYS], queryFn: () => admin.analytics(DAYS) });

  const header = (
    <PageHeader
      overline={t('home.admin.overline')}
      title={user?.schoolName ?? t('home.greeting', { name: user?.nombre ?? '' })}
      subtitle={t('home.admin.period', { days: DAYS })}
    />
  );

  if (analytics.isPending) {
    return (
      <div className={styles.stack}>
        {header}
        <Skeleton height={140} />
        <Skeleton height={220} />
      </div>
    );
  }
  if (analytics.isError) {
    return (
      <div className={styles.stack}>
        {header}
        <ErrorState title={t('home.loadError')} action={<Button variant="secondary" size="sm" onClick={() => analytics.refetch()}>{t('ui.retry')}</Button>} />
      </div>
    );
  }

  const { totals, byAgent, topGroups } = analytics.data;
  const agentTotal = byAgent.reduce((sum, a) => sum + a.count, 0);
  const agentLabel = (agent: string) => {
    const key = `agents.${agent}` as MessageKey;
    const label = t(key);
    return label === key ? agent : label;
  };
  const columns: Column<Group>[] = [
    {
      key: 'group',
      header: t('home.admin.group'),
      render: (g) => <strong>{t('home.admin.gradeGroup', { grade: t(`gradeNames.${g.grade}` as 'gradeNames.6'), group: g.group_name })}</strong>,
    },
    { key: 'prompts', header: t('home.admin.prompts'), numeric: true, render: (g) => formatNumber(g.prompts, locale) },
    { key: 'active', header: t('home.admin.activeStudents'), numeric: true, render: (g) => formatNumber(g.active_students, locale) },
  ];

  return (
    <div className={styles.stack}>
      {header}
      <StatGrid>
        <StatCard tint="sage" icon={<GraduationCap size={20} />} value={formatNumber(totals.total_students, locale)} label={t('home.admin.students')} />
        <StatCard tint="lavender" icon={<Users size={20} />} value={formatNumber(totals.total_teachers, locale)} label={t('home.admin.teachers')} />
        <StatCard tint="yellow" icon={<MessagesSquare size={20} />} value={formatNumber(totals.total_prompts, locale)} label={t('home.admin.prompts')} />
        <StatCard tint="coral" icon={<Activity size={20} />} value={formatNumber(totals.active_users, locale)} label={t('home.admin.activeUsers')} />
      </StatGrid>

      <div className={styles.columns}>
        <Card>
          <CardHeader title={t('home.admin.byAgentTitle')} />
          {byAgent.length === 0 ? (
            <p className={styles.muted}>{t('home.admin.byAgentEmpty')}</p>
          ) : (
            <ul className={styles.bars}>
              {byAgent.map((a) => (
                <li key={a.agent} className={styles.barRow}>
                  <span>{agentLabel(a.agent)}</span>
                  <Meter value={a.count / Math.max(1, agentTotal)} label={agentLabel(a.agent)} />
                  <span className={styles.barValue}>{formatNumber(a.count, locale)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <section className={styles.stack} aria-labelledby="admin-groups">
          <h2 id="admin-groups">{t('home.admin.topGroupsTitle')}</h2>
          <Table
            caption={t('home.admin.topGroupsCaption')}
            columns={columns}
            rows={topGroups}
            rowKey={(g) => `${g.grade}-${g.group_name}`}
            emptyText={t('home.admin.groupsEmpty')}
          />
        </section>
      </div>
    </div>
  );
}
