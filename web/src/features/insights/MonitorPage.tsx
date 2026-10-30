import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, MessageCircleQuestion, Pause, Play, TrendingUp } from 'lucide-react';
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
  const { t, locale } = useI18n();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const [classId, setClassId] = useState('');
  const [agent, setAgent] = useState('');
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[0]);
  const [offset, setOffset] = useState(0);
  const [paused, setPaused] = useState(false);
  const cls = classes.data?.find((c) => c.id === classId);
  const feed = useQuery({
    queryKey: ['teacher', 'monitor', classId, agent, pageSize, offset],
    queryFn: () => teacher.monitor({ grade: cls?.grade, group: cls?.group_name, agent: agent || undefined, limit: pageSize + 1, offset }),
    enabled: !!classes.data,
    refetchInterval: paused ? false : 15_000,
  });

  return (
    <TeacherFrame surface title={t('monitor.title')} subtitle={t('monitor.subtitle')} className={styles.monitorPage}>
      <Stack>
        <div className={styles.monitorLinks} aria-label={locale === 'es' ? 'Análisis de estudiantes' : 'Student insights'}>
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
              <ClassFilter classes={list} value={classId} onChange={(value) => { setClassId(value); setOffset(0); }} label={t('monitor.class')} allLabel={t('monitor.allClasses')} />
              <Select
                label={t('tclass.agentFilter')}
                value={agent}
                onChange={(e) => { setAgent(e.target.value); setOffset(0); }}
                options={[{ value: '', label: t('tclass.allAgents') }, ...AGENTS.map((a) => ({ value: a, label: t(`agents.${a}`) }))]}
              />
              <Button variant="secondary" icon={paused ? <Play size={16} /> : <Pause size={16} />} onClick={() => setPaused((p) => !p)}>
                {paused ? t('tclass.resume') : t('tclass.pause')}
              </Button>
            </div>
            <QueryState query={feed}>
              {(rows) =>
                rows.length === 0 ? (
                  <EmptyState title={t('monitor.empty')} />
                ) : (
                  <Card>
                    <Muted aria-live="polite">{t('tclass.updated', { time: new Intl.DateTimeFormat(intlLocale(locale), { timeStyle: 'medium' }).format(feed.dataUpdatedAt) })}</Muted>
                    <PromptFeed label={t('monitor.title')} prompts={rows.slice(0, pageSize)} showAnswer />
                    <div className={styles.pagination}>
                      <Muted aria-live="polite">{locale === 'es' ? `Mostrando ${offset + 1}–${offset + Math.min(rows.length, pageSize)}` : `Showing ${offset + 1}–${offset + Math.min(rows.length, pageSize)}`}</Muted>
                      <div className={styles.paginationControls}>
                        <label className={styles.pageSize}>
                          <span>{locale === 'es' ? 'Preguntas por página' : 'Questions per page'}</span>
                          <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setOffset(0); }}>
                            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
                          </select>
                        </label>
                        <nav className={styles.pageNavigation} aria-label={locale === 'es' ? 'Paginación de preguntas' : 'Question pagination'}>
                        <Button variant="secondary" size="sm" disabled={offset === 0 || feed.isFetching} onClick={() => setOffset((current) => Math.max(0, current - pageSize))}>{locale === 'es' ? 'Anterior' : 'Previous'}</Button>
                        <span className={styles.pageNumber} aria-live="polite">{locale === 'es' ? 'Página' : 'Page'} {Math.floor(offset / pageSize) + 1}</span>
                        <Button variant="secondary" size="sm" disabled={rows.length <= pageSize || feed.isFetching} onClick={() => setOffset((current) => current + pageSize)}>{locale === 'es' ? 'Siguiente' : 'Next'}</Button>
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
