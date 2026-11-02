import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, MessagesSquare, Users } from 'lucide-react';
import type { ClassStats } from '@/api';
import { teacher } from '@/api';
import { formatNumber, useI18n } from '@/i18n';
import { Button, Card, Select, Skeleton, StatCard, StatGrid } from '@/ui';
import { dashboardMessages } from './dashboardMessages';
import s from './classActivityPanel.module.css';

type ClassRow = { id: string; grade: number; group_name: string; subject: string };

export function ClassActivityPanel({ classes, className = '' }: { classes: ClassRow[]; className?: string }) {
  const { locale } = useI18n();
  const t = dashboardMessages[locale];
  const [selectedId, setSelectedId] = useState('all');
  const selected = classes.find((item) => item.id === selectedId);
  const query = useQuery({ queryKey: ['teacher', 'class-stats-all'], queryFn: teacher.allClassStats });
  const isPending = query.isPending;
  const isError = query.isError;
  const stats: ClassStats = (query.data ?? []).filter(item => !selected || item.grade === selected.grade && item.group_name === selected.group_name).reduce((total, item) => ({
    totalStudents: total.totalStudents + Number(item.totalStudents),
    activeToday: total.activeToday + Number(item.activeToday),
    promptsToday: total.promptsToday + Number(item.promptsToday),
  }), { totalStudents: 0, activeToday: 0, promptsToday: 0 });
  const retry = () => { void query.refetch(); };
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
