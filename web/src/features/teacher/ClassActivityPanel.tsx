import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { ClassStats } from '@/api';
import { teacher } from '@/api';
import { formatDateTime, formatNumber, useI18n } from '@/i18n';
import { Button, Card, Select, Skeleton } from '@/ui';
import arrow from '@/assets/teacher/arrow.svg';
import { dashboardMessages } from './dashboardMessages';
import s from './classActivityPanel.module.css';

type ClassRow = { id: string; grade: number; group_name: string; subject: string };

function FolderIcon() {
  return <svg width="24" height="18" viewBox="0 0 27.83 20.08" fill="none" aria-hidden="true" focusable="false">
    <path d="M1 19.08V1h9.04l2.59 2.58h14.2v15.5H1Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M6.17 10.04h15.5M6.17 13.92H16.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

export function ClassActivityPanel({ classes, className = '' }: { classes: ClassRow[]; className?: string }) {
  const { locale } = useI18n();
  const t = dashboardMessages[locale];
  const [selectedId, setSelectedId] = useState('all');
  const selected = classes.find((item) => item.id === selectedId);
  const query = useQuery({ queryKey: ['teacher', 'class-stats-all'], queryFn: teacher.allClassStats });
  const students = useQuery({
    queryKey: ['teacher', 'students', selected?.grade, selected?.group_name],
    queryFn: () => teacher.students(selected!.grade, selected!.group_name),
    enabled: Boolean(selected),
  });
  const activity = useQuery({
    queryKey: ['teacher', 'class-activity', selected?.grade, selected?.group_name],
    queryFn: () => teacher.classActivity(selected!.grade, selected!.group_name),
    enabled: Boolean(selected),
  });
  const stats: ClassStats = (query.data ?? []).filter(item => !selected || item.grade === selected.grade && item.group_name === selected.group_name).reduce((total, item) => ({
    totalStudents: total.totalStudents + Number(item.totalStudents),
    activeToday: total.activeToday + Number(item.activeToday),
    promptsToday: total.promptsToday + Number(item.promptsToday),
  }), { totalStudents: 0, activeToday: 0, promptsToday: 0 });
  const errorState = (refetch: () => unknown) => <div role="alert" className={s.state}><p>{t.loadError}</p><Button variant="secondary" size="sm" onClick={() => { void refetch(); }}>{t.retry}</Button></div>;
  const ranked = [...(students.data ?? [])].sort((a, b) => b.prompts_today - a.prompts_today).slice(0, 5);
  const maxPrompts = Math.max(1, ...ranked.map((student) => student.prompts_today));
  const topics = (activity.data?.topSubjects ?? []).filter((item) => item.subject).slice(0, 3);
  const statItems = [
    { value: stats.totalStudents, label: t.totalStudents },
    { value: stats.activeToday, label: t.activeToday },
    { value: stats.promptsToday, label: t.promptsToday },
  ];
  return <Card className={`${s.activityPanel} ${className}`}>
    <div className={s.activityHeader}>
      <div className={s.activityHeading}><h2>{t.activityTitle}</h2><p>{selected ? `${selected.subject} · ${t.grade} ${selected.grade} · ${t.group} ${selected.group_name}` : t.allClassesSummary}</p></div>
      <Select className={s.activitySelect} label={t.selectClass} hideLabel options={[{ value: 'all', label: t.allClasses }, ...classes.map((item) => ({ value: item.id, label: `${item.subject} · ${t.grade} ${item.grade} · ${t.group} ${item.group_name}` }))]} value={selectedId} onChange={(event) => setSelectedId(event.target.value)} />
      {selected && <Link to={`/docente/clases/${encodeURIComponent(selected.id)}`} className={s.activityAll}>{t.all}<img src={arrow} alt="" /></Link>}
    </div>
    {query.isPending ? <Skeleton height={124} /> : query.isError ? errorState(query.refetch) : <ul className={s.statRow} aria-label={t.activityTitle}>
      {statItems.map((item) => <li key={item.label} className={s.statTile}>
        <span className={s.statIcon}><FolderIcon /></span>
        <span className={s.statCopy}><strong>{formatNumber(item.value, locale)}</strong><span>{item.label}</span></span>
      </li>)}
    </ul>}
    {selected && <div className={s.activityDetail}>
      <section className={s.detailCard} aria-labelledby="class-activity-students">
        <h3 id="class-activity-students">{t.byStudent}</h3>
        {students.isPending ? <Skeleton height={190} /> : students.isError ? errorState(students.refetch)
          : ranked.length === 0 ? <p className={s.empty}>{t.studentsEmpty}</p>
          : <ul className={s.studentBars}>{ranked.map((student) => {
            const percent = student.prompts_today / maxPrompts * 100;
            return <li key={student.id}>
              <span className={s.studentName}>
                <Link to={`/docente/alumnos/${student.id}`}>{student.nombre} {student.apellido}</Link>
                <small><span className="sr-only">{t.lastActivity}: </span>{student.last_activity ? formatDateTime(student.last_activity, locale) : t.never}</small>
              </span>
              <span className={s.barTrack} aria-hidden="true"><span className={s.barFill} style={{ width: `${percent}%`, opacity: student.prompts_today === 0 ? 0 : 0.45 + 0.55 * (percent / 100) }} /></span>
              <span className={s.barValue} aria-label={`${formatNumber(student.prompts_today, locale)} ${t.prompts}`}>{formatNumber(student.prompts_today, locale)}</span>
            </li>;
          })}</ul>}
      </section>
      <section className={s.detailCard} aria-labelledby="class-activity-topics">
        <h3 id="class-activity-topics">{t.topTopics}</h3>
        {activity.isPending ? <Skeleton height={150} /> : activity.isError ? errorState(activity.refetch)
          : topics.length === 0 ? <p className={s.empty}>{t.noTopics}</p>
          : <ol className={s.topicList}>{topics.map((topic, index) => <li key={topic.subject}>
            <span className={s.topicRank} aria-hidden="true">{index + 1}</span>
            <span className={s.topicName}>{topic.subject}</span>
            <span className={s.topicCount}>({formatNumber(topic.count, locale)})</span>
          </li>)}</ol>}
      </section>
    </div>}
  </Card>;
}
