import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { messageForError, teacher } from '@/api';
import type { MessageKey } from '@/i18n';
import { formatDate, formatNumber, gradeKey, useI18n } from '@/i18n';
import type { Tone } from '@/ui';
import { Badge, Button, Card, CardHeader, ColumnChart, EmptyState, Grid, Meter, Muted, PageHeader, QueryState, Select, Stack, useToast } from '@/ui';
import homeStyles from '../home/Home.module.css';
import { ClassFilter, WithClasses } from './ClassFilter';
import styles from './insights.module.css';

const SEVERITY_TONE: Record<'high' | 'medium' | 'low', Tone> = { high: 'danger', medium: 'warning', low: 'neutral' };

export function TrendsPage() {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const [classId, setClassId] = useState('');
  const [days, setDays] = useState(7);
  const cls = classes.data?.find((c) => c.id === classId);
  const params = { grade: cls?.grade, group: cls?.group_name, days };
  const trends = useQuery({ queryKey: ['teacher', 'trends', params], queryFn: () => teacher.trends(params), enabled: !!classes.data });
  const pedagogy = useQuery({ queryKey: ['teacher', 'pedagogy', params], queryFn: () => teacher.pedagogy(params), enabled: !!classes.data });
  const refresh = useMutation({
    mutationFn: () => teacher.refreshPedagogy(params),
    onSuccess: (r) => {
      toast.success(t('trends.refreshed', { n: r.prompt_count }));
      void qc.invalidateQueries({ queryKey: ['teacher', 'pedagogy'] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });
  const agentLabel = (agent: string) => {
    const key = `agents.${agent}` as MessageKey;
    const v = t(key);
    return v === key ? agent : v;
  };

  return (
    <Stack>
      <PageHeader title={t('trends.title')} subtitle={t('trends.subtitle')} />
      <WithClasses query={classes}>
        {(list) => (
          <>
            <div className={styles.filters}>
              <ClassFilter classes={list} value={classId} onChange={setClassId} label={t('trends.class')} allLabel={t('trends.allClasses')} />
              <Select label={t('trends.period')} value={String(days)} onChange={(e) => setDays(Number(e.target.value))} options={[7, 30].map((n) => ({ value: String(n), label: t('trends.days', { n }) }))} />
            </div>
            <QueryState query={trends}>
              {(d) => {
                if (d.agentStats.length === 0) return <EmptyState title={t('trends.empty')} />;
                const agentTotal = d.agentStats.reduce((s, x) => s + x.count, 0);
                const unitTotal = d.unitStats.reduce((s, x) => s + x.count, 0);
                return (
                  <>
                    <Card>
                      <CardHeader title={t('trends.dailyTitle')} />
                      <ColumnChart
                        label={t('trends.dailyLabel')}
                        data={d.dailyUsage.map((x) => ({ key: x.day, label: formatDate(new Date(`${x.day}T12:00:00`), locale, { day: 'numeric', month: 'short' }), value: x.count }))}
                        formatValue={(v) => formatNumber(v, locale)}
                      />
                    </Card>
                    <Grid min={320}>
                      <Card>
                        <CardHeader title={t('trends.agentsTitle')} />
                        <ul className={homeStyles.bars}>
                          {d.agentStats.map((x) => (
                            <li key={x.agent} className={homeStyles.barRow}>
                              <span>{agentLabel(x.agent)}</span>
                              <Meter value={x.count / Math.max(1, agentTotal)} label={agentLabel(x.agent)} />
                              <span className={homeStyles.barValue}>{formatNumber(x.count, locale)}</span>
                            </li>
                          ))}
                        </ul>
                      </Card>
                      <Card>
                        <CardHeader title={t('trends.unitsTitle')} />
                        <ul className={homeStyles.bars}>
                          {d.unitStats.slice(0, 6).map((x) => (
                            <li key={x.unit_name} className={homeStyles.barRow}>
                              <span>{x.unit_name}</span>
                              <Meter value={x.count / Math.max(1, unitTotal)} label={x.unit_name} />
                              <span className={homeStyles.barValue}>{formatNumber(x.count, locale)}</span>
                            </li>
                          ))}
                        </ul>
                      </Card>
                    </Grid>
                    <Card>
                      <CardHeader title={t('trends.keywordsTitle')} />
                      <ul className={styles.chips}>
                        {d.keywords.map((k) => (
                          <li key={k.word} className={styles.chip}>
                            {k.word} · {k.count}
                          </li>
                        ))}
                      </ul>
                    </Card>
                  </>
                );
              }}
            </QueryState>

            <QueryState query={pedagogy}>
              {(p) => (
                <Card>
                  <CardHeader
                    title={t('trends.pedagogyTitle')}
                    action={
                      <Button variant="secondary" size="sm" icon={<RefreshCw size={14} />} onClick={() => refresh.mutate()} loading={refresh.isPending}>
                        {refresh.isPending ? t('trends.refreshing') : t('trends.refresh')}
                      </Button>
                    }
                  />
                  <Stack gap={5}>
                    <Muted>{p.analysis_pending ? t('trends.analysisPending') : p.analysis_age_hours !== null ? t('trends.analysisAge', { n: p.analysis_age_hours }) : null}</Muted>
                    {p.monday_opener && (
                      <Stack gap={2}>
                        <h3>{t('trends.opener')}</h3>
                        <p className={styles.opener}>{p.monday_opener}</p>
                      </Stack>
                    )}
                    <Stack gap={2}>
                      <h3>{t('trends.clusters')}</h3>
                      {p.friction_clusters.map((c) => (
                        <div key={c.concept} className={styles.cluster}>
                          <div className={styles.clusterHead}>
                            <strong>{c.concept}</strong>
                            <Badge tone={SEVERITY_TONE[c.severity]}>{t(`trends.severity.${c.severity}`)}</Badge>
                          </div>
                          <Muted>{t('trends.students', { n: c.student_count, prompts: c.prompt_count, rate: c.reask_rate })}</Muted>
                          <dl className={styles.dl}>
                            {c.misconception && (
                              <>
                                <dt>{t('trends.misconception')}</dt>
                                <dd>{c.misconception}</dd>
                              </>
                            )}
                            {c.suggestion && (
                              <>
                                <dt>{t('trends.suggestion')}</dt>
                                <dd>{c.suggestion}</dd>
                              </>
                            )}
                            {c.prescription && (
                              <>
                                <dt>{t('trends.prescription')}</dt>
                                <dd>{c.prescription}</dd>
                              </>
                            )}
                          </dl>
                        </div>
                      ))}
                    </Stack>
                    <Grid min={280}>
                      <Stack gap={2}>
                        <h3>{t('trends.atRisk')}</h3>
                        <ul className={styles.list}>
                          {p.at_risk.map((s) => (
                            <li key={s.id}>
                              <Link to={`/docente/alumnos/${s.id}`}>
                                {s.nombre} {s.apellido}
                              </Link>
                              <Muted>{s.reason === 'rephrase' ? t('trends.rephrase', { n: s.rephrase_count ?? 0 }) : t('trends.silent')}</Muted>
                            </li>
                          ))}
                        </ul>
                      </Stack>
                      <Stack gap={2}>
                        <h3>{t('trends.gaps')}</h3>
                        <ul className={styles.list}>
                          {p.coverage_gaps.map((g) => (
                            <li key={`${g.grade}-${g.group_name}-${g.subject}`}>
                              {t(gradeKey(g.grade))} · {g.group_name} <Muted>{g.subject}</Muted>
                            </li>
                          ))}
                        </ul>
                      </Stack>
                    </Grid>
                  </Stack>
                </Card>
              )}
            </QueryState>
          </>
        )}
      </WithClasses>
    </Stack>
  );
}
