import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Lightbulb, ListChecks, NotebookPen, Search, Sparkles, Timer } from 'lucide-react';
import type { AgentName } from '@/api';
import { student } from '@/api';
import { MVP_MODE } from '@/lib/env';
import { formatDate, formatNumber, useI18n } from '@/i18n';
import type { RowTint } from '@/ui';
import { Button, buttonClass, ErrorState, PromoCard, SideCard, SideList, SideRow, Skeleton } from '@/ui';
import styles from './Home.module.css';

/** "Próxima tarea": the student's pending assignments and quizzes. */
export function NextTasksCard({ limit = 4 }: { limit?: number }) {
  const { t, locale } = useI18n();
  const work = useQuery({ queryKey: ['student', 'work'], queryFn: () => student.work() });
  const pending = [
    ...(MVP_MODE ? [] : work.data?.quizzes ?? [])
      .filter((q) => q.submitted_at === null)
      .map((q) => ({ id: q.id, kind: 'quiz' as const, title: q.title, subject: q.subject, due: null })),
    ...(work.data?.assignments ?? [])
      .filter((a) => a.submission_id === null)
      .map((a) => ({ id: a.id, kind: 'assignment' as const, title: a.title, subject: a.subject, due: a.due_at })),
  ];

  return (
    <SideCard title={t('screens.student.nextTask')} action={{ to: '/estudiante/trabajo', label: t('screens.viewAll') }}>
      {work.isPending ? (
        <Skeleton height={160} />
      ) : work.isError ? (
        <ErrorState
          title={t('home.loadError')}
          action={
            <Button variant="secondary" size="sm" onClick={() => work.refetch()}>
              {t('ui.retry')}
            </Button>
          }
        />
      ) : pending.length === 0 ? (
        <p className={styles.muted}>{t('screens.student.nextEmpty')}</p>
      ) : (
        <SideList>
          {pending.slice(0, limit).map((item) => (
            <li key={`${item.kind}-${item.id}`}>
              <SideRow
                to={`/estudiante/trabajo/${item.kind === 'quiz' ? 'quiz' : 'tarea'}/${item.id}`}
                icon={item.kind === 'quiz' ? <Timer size={20} /> : <NotebookPen size={20} />}
                tint={item.kind === 'quiz' ? 'yellow' : 'coral'}
                title={item.title}
                meta={
                  <>
                    {item.subject}
                    {item.due
                      ? ` · ${formatDate(item.due, locale, { day: 'numeric', month: 'short' })}`
                      : item.kind === 'quiz'
                        ? ` · ${t('screens.student.quiz')}`
                        : ''}
                  </>
                }
              />
            </li>
          ))}
        </SideList>
      )}
    </SideCard>
  );
}

/** "Explora con IA" with today's agent usage. */
export function ExplorePromo() {
  const { t, locale } = useI18n();
  const limits = useQuery({ queryKey: ['student', 'limits'], queryFn: () => student.limits() });
  return (
    <PromoCard
      title={t('screens.student.exploreTitle')}
      text={t('screens.student.exploreText')}
      action={
        <Link to="/estudiante/agentes" className={buttonClass('primary', { size: 'sm' })}>
          {t('screens.student.exploreCta')}
        </Link>
      }
    >
      {limits.data?.isEnabled && (
        <p className={styles.usage}>
          {t('home.student.usageText', {
            used: formatNumber(limits.data.promptsUsedToday, locale),
            limit: formatNumber(limits.data.dailyLimit, locale),
          })}
        </p>
      )}
      {limits.data && !limits.data.isEnabled && <p className={styles.usage}>{t('home.student.disabled')}</p>}
    </PromoCard>
  );
}

const AGENT_ROWS: Array<{ agent: AgentName; icon: ReactNode; tint: RowTint }> = [
  { agent: 'explica', icon: <Lightbulb size={20} />, tint: 'mint' },
  { agent: 'resumia', icon: <Sparkles size={20} />, tint: 'yellow' },
  { agent: 'destaca', icon: <ListChecks size={20} />, tint: 'lavender' },
  { agent: 'busca', icon: <Search size={20} />, tint: 'coral' },
];

/**
 * "Asistente IA": the four agents. Rows link to each agent's page, or select the agent in place
 * when `onPick` is given (unit reader).
 */
export function AssistantCard({ onPick, active }: { onPick?: (agent: AgentName) => void; active?: AgentName }) {
  const { t } = useI18n();
  return (
    <SideCard title={t('screens.subjects.assistant')} action={{ to: '/estudiante/agentes', label: t('screens.viewAll') }}>
      <SideList>
        {AGENT_ROWS.map(({ agent, icon, tint }) => (
          <li key={agent}>
            <SideRow
              icon={icon}
              tint={tint}
              title={t(`agents.${agent}`)}
              meta={t(`screens.agentHints.${agent}`)}
              to={onPick ? undefined : `/estudiante/agentes/${agent}`}
              onClick={onPick ? () => onPick(agent) : undefined}
              active={onPick ? active === agent : undefined}
            />
          </li>
        ))}
      </SideList>
    </SideCard>
  );
}

