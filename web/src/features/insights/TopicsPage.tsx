import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { teacher } from '@/api';
import { topics } from '@/api/proposed';
import { formatDateTime, useI18n } from '@/i18n';
import { Badge, Card, CardHeader, EmptyState, Meter, Muted, QueryState, Stack, Tabs } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import { ClassFilter, WithClasses } from './ClassFilter';
import styles from './insights.module.css';

/** US-06: top question topics per unit for the teacher's own classes, anonymised. */
export function TopicsPage() {
  const { t, locale } = useI18n();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const [classId, setClassId] = useState('');
  const [days, setDays] = useState<'7' | '30'>('7');
  const activeId = classId || classes.data?.[0]?.id || '';
  const data = useQuery({ queryKey: ['teacher', 'topics', activeId, days], queryFn: () => topics.forClass(activeId, Number(days) as 7 | 30), enabled: !!activeId });

  return (
    <TeacherFrame surface title={t('topics.title')} subtitle={t('topics.subtitle')}
      back={{ to: '/docente/monitor', label: t('monitor.title'), current: t('topics.title') }}>
      <WithClasses query={classes}>
        {(list) => (
          <>
            <div className={styles.filters}>
              <ClassFilter classes={list} value={activeId} onChange={setClassId} label={t('topics.class')} />
              <Tabs label={t('topics.period')} value={days} onChange={setDays} tabs={[{ value: '7', label: t('topics.last7') }, { value: '30', label: t('topics.last30') }]} />
            </div>
            <QueryState optionalService query={data}>
              {(d) =>
                d.units.length === 0 ? (
                  <EmptyState title={t('topics.empty')} />
                ) : (
                  <Stack gap={5}>
                    <Muted>{t('topics.refreshed', { date: formatDateTime(d.refreshed_at, locale) })}</Muted>
                    {d.units.map((u) => {
                      const max = Math.max(1, ...u.topics.map((x) => x.count));
                      return (
                        <Card key={u.unit_id}>
                          <CardHeader title={u.unit_name} action={<Badge>{t('topics.promptCount', { n: u.prompt_count })}</Badge>} />
                          {u.topics.length === 0 ? (
                            <Muted>{t('topics.notEnough')}</Muted>
                          ) : (
                            <ol className={styles.list}>
                              {u.topics.map((topic) => (
                                <li key={topic.label} className={styles.topic}>
                                  <div className={styles.topicHead}>
                                    <strong>{topic.label}</strong>
                                    <Meter value={topic.count / max} label={topic.label} />
                                    <span className="tabular">{t('topics.topicCount', { n: topic.count })}</span>
                                  </div>
                                  <ul className={styles.examples} aria-label={t('topics.examples')}>
                                    {topic.examples.map((e) => (
                                      <li key={e}>“{e}”</li>
                                    ))}
                                  </ul>
                                </li>
                              ))}
                            </ol>
                          )}
                        </Card>
                      );
                    })}
                  </Stack>
                )
              }
            </QueryState>
            <Muted>{t('topics.privacy')}</Muted>
          </>
        )}
      </WithClasses>
    </TeacherFrame>
  );
}
