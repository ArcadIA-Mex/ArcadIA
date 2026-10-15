import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { NotebookPen, Timer } from 'lucide-react';
import { student } from '@/api';
import { formatDate, useI18n } from '@/i18n';
import { nowSeconds } from '@/lib/time';
import { MVP_MODE } from '@/lib/env';
import { Badge, EmptyState, IconBox, PageHeader, QueryState, Stack, Tabs } from '@/ui';
import styles from './work.module.css';

type Tab = 'pending' | 'submitted' | 'graded';

interface Item {
  key: string;
  kind: 'quiz' | 'assignment';
  href: string;
  title: string;
  subject: string;
  teacher: string;
  tab: Tab;
  due: number | null;
  submittedAt: number | null;
  score: number | null;
  max: number | null;
  sortAt: number;
}

export function WorkPage() {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<Tab>('pending');
  const work = useQuery({ queryKey: ['student', 'work'], queryFn: () => student.work() });

  return (
    <Stack>
      <PageHeader title={t('work.title')} subtitle={t('work.subtitle')} />
      <Tabs
        label={t('work.title')}
        value={tab}
        onChange={setTab}
        tabs={(['pending', 'submitted', 'graded'] as const).map((v) => ({ value: v, label: t(`work.tabs.${v}`) }))}
      />
      <QueryState query={work}>
        {(data) => {
          const items: Item[] = [
            ...data.assignments.map<Item>((a) => ({
              key: `a-${a.id}`,
              kind: 'assignment',
              href: `/estudiante/trabajo/tarea/${a.id}`,
              title: a.title,
              subject: a.subject,
              teacher: `${a.teacher_nombre} ${a.teacher_apellido}`,
              tab: !a.submission_id ? 'pending' : a.status === 'graded' && a.score !== null ? 'graded' : 'submitted',
              due: a.due_at,
              submittedAt: a.submitted_at,
              score: a.score,
              max: a.max_score ?? 100,
              sortAt: a.due_at ?? a.created_at,
            })),
            ...(MVP_MODE ? [] : data.quizzes).map<Item>((q) => ({
              key: `q-${q.id}`,
              kind: 'quiz',
              href: `/estudiante/trabajo/quiz/${q.id}`,
              title: q.title,
              subject: q.subject,
              teacher: `${q.teacher_nombre} ${q.teacher_apellido}`,
              tab: q.submitted_at === null ? 'pending' : 'graded',
              due: null,
              submittedAt: q.submitted_at,
              score: q.score,
              max: q.total,
              sortAt: q.created_at,
            })),
          ]
            .filter((i) => i.tab === tab)
            .sort((a, b) => (tab === 'pending' ? a.sortAt - b.sortAt : (b.submittedAt ?? 0) - (a.submittedAt ?? 0)));

          if (items.length === 0) return <EmptyState title={t(`work.empty.${tab}`)} text={t('work.emptyText')} />;

          const now = nowSeconds();
          return (
            <ul className={styles.list} aria-label={t('work.listCaption')}>
              {items.map((i) => (
                <li key={i.key}>
                  <Link to={i.href} className={styles.item}>
                    <IconBox tint={i.kind === 'quiz' ? 'yellow' : 'lavender'}>{i.kind === 'quiz' ? <Timer size={18} /> : <NotebookPen size={18} />}</IconBox>
                    <span className={styles.itemText}>
                      <span className={styles.itemTitle}>{i.title}</span>
                      <span className={styles.itemMeta}>
                        {t(i.kind === 'quiz' ? 'work.quiz' : 'work.assignment')} · {t('work.from', { subject: i.subject, teacher: i.teacher })}
                      </span>
                    </span>
                    {tab === 'pending' && i.due ? (
                      <Badge tone={i.due < now ? 'danger' : 'warning'}>
                        {t(i.due < now ? 'work.overdue' : 'work.due', { date: formatDate(i.due, locale, { day: 'numeric', month: 'short' }) })}
                      </Badge>
                    ) : tab === 'submitted' ? (
                      <Badge tone="info">{t('work.pendingReview')}</Badge>
                    ) : tab === 'graded' && i.score !== null ? (
                      <span className={styles.score}>{t('work.score', { score: i.score, max: i.max ?? '—' })}</span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          );
        }}
      </QueryState>
    </Stack>
  );
}
