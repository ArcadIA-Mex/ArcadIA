import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { MessagesSquare } from 'lucide-react';
import { teacher } from '@/api';
import { formatNumber, gradeKey, useI18n } from '@/i18n';
import { Card, CardHeader, EmptyState, Meter, QueryState, StatCard, StatGrid } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import homeStyles from '../home/Home.module.css';
import { PromptFeed } from './PromptFeed';

export function StudentDetailPage() {
  const { id = '' } = useParams();
  const { t, locale } = useI18n();
  const detail = useQuery({ queryKey: ['teacher', 'student', id], queryFn: () => teacher.studentDetail(id) });
  const prompts = useQuery({ queryKey: ['teacher', 'student-prompts', id], queryFn: () => teacher.studentPrompts(id) });

  return (
    <TeacherFrame surface title={detail.data ? `${detail.data.nombre} ${detail.data.apellido}` : t('monitor.title')}
      subtitle={detail.data ? `${t(gradeKey(detail.data.grade))} · ${detail.data.group_name}` : undefined}
      back={{ to: '/docente/monitor', label: t('tclass.studentBack'), current: detail.data ? `${detail.data.nombre} ${detail.data.apellido}` : t('monitor.title') }}>
      <QueryState query={detail}>
        {(d) => {
          const total = d.subjects.reduce((s, x) => s + x.count, 0);
          return (
            <>
              <StatGrid>
                <StatCard tint="sage" icon={<MessagesSquare size={20} />} value={formatNumber(d.promptsToday, locale)} label={t('tclass.promptsToday')} />
                <StatCard tint="lavender" icon={<MessagesSquare size={20} />} value={formatNumber(d.totalPrompts, locale)} label={t('tclass.totalPrompts')} />
                <StatCard tint="yellow" icon={<MessagesSquare size={20} />} value={formatNumber(d.sessions, locale)} label={t('tclass.sessions')} />
              </StatGrid>
              {d.subjects.length > 0 && (
                <Card>
                  <CardHeader title={t('tclass.subjects')} />
                  <ul className={homeStyles.bars}>
                    {d.subjects.map((s) => (
                      <li key={s.subject} className={homeStyles.barRow}>
                        <span>{s.subject}</span>
                        <Meter value={s.count / Math.max(1, total)} label={s.subject} />
                        <span className={homeStyles.barValue}>{s.count}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          );
        }}
      </QueryState>
      <Card>
        <CardHeader title={t('tclass.studentPrompts')} />
        <QueryState query={prompts}>
          {(p) => (p.prompts.length === 0 ? <EmptyState title={t('tclass.noPrompts')} /> : <PromptFeed label={t('tclass.studentPrompts')} prompts={p.prompts} showAnswer />)}
        </QueryState>
      </Card>
    </TeacherFrame>
  );
}
