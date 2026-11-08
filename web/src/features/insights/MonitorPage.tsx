import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, MessageCircleQuestion, RefreshCw, TrendingUp } from 'lucide-react';
import { teacher } from '@/api';
import { PromptFeed } from '@/features/classes/PromptFeed';
import { intlLocale, useI18n } from '@/i18n';
import { Button, Card, EmptyState, Muted, QueryState, Select, Stack } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import { ClassFilter, WithClasses } from './ClassFilter';
import styles from './insights.module.css';

const AGENTS = ['explica', 'resumia', 'destaca', 'planifica', 'busca'] as const;
const PAGE_SIZES = [10, 25, 50] as const;

export function MonitorPage() {
  const qc = useQueryClient();
  const { t, locale } = useI18n();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const [classId, setClassId] = useState('');
  const [agent, setAgent] = useState('');
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[0]);
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const offset = (cursors.length - 1) * pageSize;
  const cursor = cursors.at(-1);
  const resetPages = () => setCursors([undefined]);
  const cls = classes.data?.find((c) => c.id === classId);
  const feed = useQuery({
    queryKey: ['teacher', 'monitor', classId, agent, pageSize, cursor],
    queryFn: () => teacher.monitorPage({ classId: cls?.id, agent: agent || undefined, limit: pageSize, cursor }),
    enabled: !!classes.data,
    staleTime: cursor ? Infinity : 15000,
    refetchInterval: cursor ? false : 15000,
    refetchOnWindowFocus: false,
  });

  return (
    <TeacherFrame surface title={t('monitor.title')} subtitle={t('monitor.subtitle')} className={styles.monitorPage}>
      <Stack>
        <div className={styles.monitorLinks} aria-label={t('teacherUiStudentInsights')}>
          <Link to="/docente/tendencias" className={styles.monitorLink}>
            <span className={styles.monitorIcon}><TrendingUp size={28} aria-hidden="true" /></span>
            <span><strong>{t('trends.title')}</strong><small>{t('trends.subtitle')}</small></span>
            <ChevronRight size={24} aria-hidden="true" />
          </Link>
          <Link to="/docente/preguntas" className={styles.monitorLink}>
            <span className={styles.monitorIcon}><MessageCircleQuestion size={28} aria-hidden="true" /></span>
            <span><strong>{t('topics.title')}</strong><small>{t('topics.subtitle')}</small></span>
            <ChevronRight size={24} aria-hidden="true" />
          </Link>
        </div>
      <WithClasses query={classes}>
        {(list) => (
          <>
            <div className={styles.filters}>
              <ClassFilter classes={list} value={classId} onChange={(value) => { setClassId(value); resetPages(); }} label={t('monitor.class')} allLabel={t('monitor.allClasses')} />
              <Select
                label={t('tclass.agentFilter')}
                value={agent}
                onChange={(e) => { setAgent(e.target.value); resetPages(); }}
                options={[{ value: '', label: t('tclass.allAgents') }, ...AGENTS.map((a) => ({ value: a, label: t(`agents.${a}`) }))]}
              />
              <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => { resetPages(); void qc.invalidateQueries({ queryKey: ['teacher', 'monitor'] }); }}>{t('monitorRefresh')}</Button>
            </div>
            <QueryState query={feed}>
              {({ items: rows, nextCursor }) =>
                rows.length === 0 && !nextCursor && !cursor ? (
                  <EmptyState title={t('monitor.empty')} />
                ) : (
                  <Card>
                    <Muted aria-live="polite">{t('tclass.updated', { time: new Intl.DateTimeFormat(intlLocale(locale), { timeStyle: 'medium' }).format(feed.dataUpdatedAt) })}</Muted>
                    <PromptFeed label={t('monitor.title')} prompts={rows.slice(0, pageSize)} showAnswer />
                    <div className={styles.pagination}>
                      <Muted aria-live="polite">{t('monitorPageCount', { count: rows.length })}</Muted>
                      <div className={styles.paginationControls}>
                        <label className={styles.pageSize}>
                          <span>{t('teacherUiQuestionsPerPage')}</span>
                          <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); resetPages(); }}>
                            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
                          </select>
                        </label>
                        <nav className={styles.pageNavigation} aria-label={t('teacherUiQuestionPagination')}>
                        <Button variant="secondary" size="sm" disabled={offset === 0 || feed.isFetching} onClick={() => setCursors(current => current.slice(0, -1))}>{t('teacherUiPrevious')}</Button>
                        <span className={styles.pageNumber} aria-live="polite">{t('teacherUiPage')} {Math.floor(offset / pageSize) + 1}</span>
                        <Button variant="secondary" size="sm" disabled={!nextCursor || feed.isFetching} onClick={() => setCursors(current => [...current, nextCursor!])}>{t('teacherUiNext')}</Button>
                        </nav>
                      </div>
                    </div>
                  </Card>
                )
              }
            </QueryState>
          </>
        )}
      </WithClasses>
      </Stack>
    </TeacherFrame>
  );
}
