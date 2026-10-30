import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { Activity, MessagesSquare, Users } from 'lucide-react';
import type { ClassStats } from '@/api';
import { teacher } from '@/api';
import { formatNumber, useI18n } from '@/i18n';
import { Button, Card, Select, Skeleton, StatCard, StatGrid } from '@/ui';
import { dashboardMessages } from './dashboardMessages';
import s from './dashboard.module.css';

type ClassRow = { id: string; grade: number; group_name: string; subject: string };

export function ClassActivityPanel({ classes, className = '' }: { classes: ClassRow[]; className?: string }) {
  const { locale } = useI18n();
  const t = dashboardMessages[locale];
  const [selectedId, setSelectedId] = useState('all');
  const cohorts = Array.from(new Map(classes.map((item) => [`${item.grade}:${item.group_name}`, item])).values());
  const selected = classes.find((item) => item.id === selectedId);
  const requestedCohorts = selected ? cohorts.filter((item) => item.grade === selected.grade && item.group_name === selected.group_name) : cohorts;
  const statsQueries = useQueries({ queries: requestedCohorts.map((item) => ({
    queryKey: ['teacher', 'class-stats', item.grade, item.group_name],
    queryFn: () => teacher.classStats(item.grade, item.group_name),
  })) });
  const isPending = statsQueries.some((query) => query.isPending);
  const isError = statsQueries.some((query) => query.isError);
  const stats: ClassStats = statsQueries.reduce((total, query) => ({
    totalStudents: total.totalStudents + (query.data?.totalStudents ?? 0),
    activeToday: total.activeToday + (query.data?.activeToday ?? 0),
    promptsToday: total.promptsToday + (query.data?.promptsToday ?? 0),
  }), { totalStudents: 0, activeToday: 0, promptsToday: 0 });
  const retry = () => statsQueries.forEach((query) => { void query.refetch(); });
  return <Card className={`${s.activityPanel} ${className}`}>
    <div className={s.activityHeader}>
      <div><h2>{t.activityTitle}</h2><p>{selected ? `${selected.subject} · ${t.grade} ${selected.grade} · ${t.group} ${selected.group_name}` : t.allClassesSummary}</p></div>
      <Select className={s.activitySelector} label={t.selectClass} hideLabel options={[{ value: 'all', label: t.allClasses }, ...classes.map((item) => ({ value: item.id, label: `${item.subject} · ${t.grade} ${item.grade} · ${t.group} ${item.group_name}` }))]} value={selectedId} onChange={(event) => setSelectedId(event.target.value)} />
    </div>
    {isPending ? <Skeleton height={110} /> : isError ? <div role="alert" className={s.state}><p>{t.loadError}</p><Button variant="secondary" size="sm" onClick={retry}>{t.retry}</Button></div> : <StatGrid>
      <StatCard tint="sage" icon={<Users size={20} />} value={formatNumber(stats.totalStudents, locale)} label={t.totalStudents} />
      <StatCard tint="mint" icon={<Activity size={20} />} value={formatNumber(stats.activeToday, locale)} label={t.activeToday} />
      <StatCard tint="lavender" icon={<MessagesSquare size={20} />} value={formatNumber(stats.promptsToday, locale)} label={t.promptsToday} />
    </StatGrid>}
  </Card>;
}
