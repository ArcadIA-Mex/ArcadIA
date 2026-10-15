import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Flame, MessagesSquare, NotebookPen, Timer } from 'lucide-react';
import { student } from '@/api';
import { useAuth } from '@/auth';
import { MVP_MODE } from '@/lib/env';
import { formatDate, formatNumber, useI18n } from '@/i18n';
import {
  Badge,
  buttonClass,
  Row,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  IconBox,
  Meter,
  PageHeader,
  Skeleton,
  StatCard,
  StatGrid,
} from '@/ui';
import styles from './Home.module.css';

export function StudentHome() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const limits = useQuery({ queryKey: ['student', 'limits'], queryFn: () => student.limits() });
  const stats = useQuery({ queryKey: ['student', 'stats'], queryFn: () => student.stats() });
  const work = useQuery({ queryKey: ['student', 'work'], queryFn: () => student.work() });

  const pending = [
    ...(MVP_MODE ? [] : work.data?.quizzes ?? [])
      .filter((q) => q.submitted_at === null)
      .map((q) => ({ id: `q-${q.id}`, kind: 'quiz' as const, title: q.title, subject: q.subject, due: null, teacher: `${q.teacher_nombre} ${q.teacher_apellido}` })),
    ...(work.data?.assignments ?? [])
      .filter((a) => a.submission_id === null)
      .map((a) => ({ id: `a-${a.id}`, kind: 'assignment' as const, title: a.title, subject: a.subject, due: a.due_at, teacher: `${a.teacher_nombre} ${a.teacher_apellido}` })),
  ];
  const totalSubjectPrompts = stats.data?.subjects.reduce((sum, s) => sum + s.count, 0) ?? 0;

  return (
    <div className={styles.stack}>
      <PageHeader
        overline={t('home.student.overline')}
        title={t('home.greeting', { name: user?.nombre ?? '' })}
        subtitle={user?.grade ? `${t(`gradeNames.${user.grade}` as 'gradeNames.6')} · ${user.groupName ?? ''}` : undefined}
      />

      <Row gap={3} wrap>
        <Link to="/estudiante/trabajo" className={buttonClass('primary')}>{t('navigation.openWork')}</Link>
        <Link to="/estudiante/agentes" className={buttonClass('secondary')}>{t('navigation.openAgents')}</Link>
      </Row>
      <div className={styles.columns}>
        <Card>
          <CardHeader title={t('home.student.usageTitle')} />
          {limits.isPending ? (
            <Skeleton height={48} />
          ) : limits.isError ? (
            <ErrorState title={t('home.loadError')} action={<Button variant="secondary" size="sm" onClick={() => limits.refetch()}>{t('ui.retry')}</Button>} />
          ) : !limits.data.isEnabled ? (
            <p className={styles.muted}>{t('home.student.disabled')}</p>
          ) : (
            <div className={styles.usage}>
              <p>
                {t('home.student.usageText', {
                  used: formatNumber(limits.data.promptsUsedToday, locale),
                  limit: formatNumber(limits.data.dailyLimit, locale),
                })}
              </p>
              <Meter value={limits.data.promptsUsedToday / Math.max(1, limits.data.dailyLimit)} label={t('home.student.usageTitle')} />
              <p className={styles.muted}>
                {t('home.student.buscaText', { used: limits.data.buscaUsedToday, limit: limits.data.buscaDailyLimit })}
              </p>
              {limits.data.promptsUsedToday >= limits.data.dailyLimit && (
                <Badge tone="warning">{t('home.student.limitReached')}</Badge>
              )}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title={t('home.student.pendingTitle')} />
          {work.isPending ? (
            <Skeleton height={96} />
          ) : work.isError ? (
            <ErrorState title={t('home.loadError')} action={<Button variant="secondary" size="sm" onClick={() => work.refetch()}>{t('ui.retry')}</Button>} />
          ) : pending.length === 0 ? (
            <EmptyState title={t('home.student.pendingEmpty')} text={t('home.student.pendingEmptyText')} />
          ) : (
            <ul className={styles.list}>
              {pending.map((item) => (
                <li key={item.id} className={styles.listItem}>
                  <IconBox tint={item.kind === 'quiz' ? 'yellow' : 'lavender'}>
                    {item.kind === 'quiz' ? <Timer size={18} /> : <NotebookPen size={18} />}
                  </IconBox>
                  <div className={styles.itemText}>
                    <Link className={styles.itemTitle} to={`/estudiante/trabajo/${item.kind === 'quiz' ? 'quiz' : 'tarea'}/${item.id.slice(2)}`}>{item.title}</Link>
                    <span className={styles.itemMeta}>
                      {item.subject} · {t('home.student.from', { name: item.teacher })}
                    </span>
                  </div>
                  {item.due ? (
                    <Badge tone="warning">{t('home.student.due', { date: formatDate(item.due, locale, { day: 'numeric', month: 'short' }) })}</Badge>
                  ) : (
                    <Badge tone="info">{t(item.kind === 'quiz' ? 'home.student.quiz' : 'home.student.assignment')}</Badge>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <section className={styles.stack} aria-labelledby="student-stats">
        <h2 id="student-stats">{t('home.student.statsTitle')}</h2>
        {stats.isPending ? (
          <Skeleton height={140} />
        ) : stats.isError ? (
          <ErrorState title={t('home.loadError')} action={<Button variant="secondary" size="sm" onClick={() => stats.refetch()}>{t('ui.retry')}</Button>} />
        ) : (
          <>
            <StatGrid>
              <StatCard tint="sage" icon={<MessagesSquare size={20} />} value={formatNumber(stats.data.totalPrompts, locale)} label={t('home.student.totalPrompts')} />
              <StatCard tint="lavender" icon={<ClipboardList size={20} />} value={formatNumber(stats.data.sessions, locale)} label={t('home.student.sessions')} />
              <StatCard tint="coral" icon={<Flame size={20} />} value={formatNumber(stats.data.streak, locale)} label={t('home.student.streak')} />
            </StatGrid>
            <Card>
              <CardHeader title={t('home.student.subjectsTitle')} />
              {stats.data.subjects.length === 0 ? (
                <p className={styles.muted}>{t('home.student.subjectsEmpty')}</p>
              ) : (
                <ul className={styles.bars}>
                  {stats.data.subjects.map((s) => (
                    <li key={s.subject} className={styles.barRow}>
                      <span>{s.subject}</span>
                      <Meter value={s.count / Math.max(1, totalSubjectPrompts)} label={s.subject} />
                      <span className={styles.barValue}>{formatNumber(s.count, locale)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </>
        )}
      </section>
    </div>
  );
}
