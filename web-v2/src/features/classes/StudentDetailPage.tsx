import { useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { MessagesSquare } from 'lucide-react';
import { teacher } from '@/api';
import { formatNumber, gradeKey, useI18n } from '@/i18n';
import { Button, Card, CardHeader, EmptyState, Meter, PageHeader, QueryState, Stack, StatCard, StatGrid } from '@/ui';
import homeStyles from '../home/Home.module.css';
import { PromptFeed } from './PromptFeed';

export function StudentDetailPage() {
  const { id = '' } = useParams();
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const detail = useQuery({ queryKey: ['teacher', 'student', id], queryFn: () => teacher.studentDetail(id) });
  const prompts = useQuery({ queryKey: ['teacher', 'student-prompts', id], queryFn: () => teacher.studentPrompts(id) });

  return (
    <Stack>
      <div>
        <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
          ← {t('tclass.studentBack')}
        </Button>
      </div>
      <QueryState query={detail}>
        {(d) => {
          const total = d.subjects.reduce((s, x) => s + x.count, 0);
          return (
            <>
              <PageHeader overline={`${t(gradeKey(d.grade))} · ${d.group_name}`} title={`${d.nombre} ${d.apellido}`} />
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
    </Stack>
  );
}
