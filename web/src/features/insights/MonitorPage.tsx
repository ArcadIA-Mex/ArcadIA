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

export function MonitorPage() {
  const { t, locale } = useI18n();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const [classId, setClassId] = useState('');
  const [agent, setAgent] = useState('');
  const [paused, setPaused] = useState(false);
  const cls = classes.data?.find((c) => c.id === classId);
  const feed = useQuery({
    queryKey: ['teacher', 'monitor', classId, agent],
    queryFn: () => teacher.monitor({ grade: cls?.grade, group: cls?.group_name, agent: agent || undefined, limit: 50 }),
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
              <ClassFilter classes={list} value={classId} onChange={setClassId} label={t('monitor.class')} allLabel={t('monitor.allClasses')} />
              <Select
                label={t('tclass.agentFilter')}
                value={agent}
                onChange={(e) => setAgent(e.target.value)}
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
                    <PromptFeed label={t('monitor.title')} prompts={rows} showAnswer />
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
