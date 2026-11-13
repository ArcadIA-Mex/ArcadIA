import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ClipboardCheck, GraduationCap, MessagesSquare } from 'lucide-react';
import type { StudentAssignmentRow } from '@/api';
import { teacher } from '@/api';
import { formatDateTime, formatNumber, gradeKey, useI18n } from '@/i18n';
import { Badge, Button, Card, CardHeader, EmptyState, Meter, QueryState, StatCard, StatGrid } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import homeStyles from '../home/Home.module.css';
import { PromptFeed } from './PromptFeed';
import styles from './studentProfile.module.css';

const RECENT = 8;

export function StudentDetailPage() {
  const { id = '' } = useParams();
  const { t, locale } = useI18n();
  const detail = useQuery({ queryKey: ['teacher', 'student', id], queryFn: () => teacher.studentDetail(id) });
  const prompts = useQuery({ queryKey: ['teacher', 'student-prompts', id], queryFn: () => teacher.studentPrompts(id) });
  const [showAll, setShowAll] = useState(false);
  const name = detail.data ? `${detail.data.nombre} ${detail.data.apellido}` : t('monitor.title');

  return (
    <TeacherFrame surface title={name}
      subtitle={detail.data ? [`${t(gradeKey(detail.data.grade))} · ${detail.data.group_name}`, detail.data.lastActive ? t('studentProfileLastActive', { date: formatDateTime(detail.data.lastActive, locale) }) : null].filter(Boolean).join(' · ') : undefined}
      back={{ to: '/docente/monitor', label: t('tclass.studentBack'), current: name }}>
      <QueryState query={detail}>
        {(d) => {
          const total = d.subjects.reduce((s, x) => s + x.count, 0);
          const summary = d.assignmentSummary;
          const assignments = d.assignments ?? [];
          return (
            <>
              <StatGrid>
                <StatCard tint="sage" icon={<GraduationCap size={20} />}
                  value={summary?.average != null ? `${formatNumber(summary.average, locale)}%` : '—'}
                  label={t('studentProfileAverage')}
                  description={summary?.graded ? t('studentProfileAverageHint', { count: summary.graded }) : t('studentProfileNoGrades')} />
                <StatCard tint="lavender" icon={<ClipboardCheck size={20} />}
                  value={summary ? `${summary.submitted} / ${summary.assigned}` : '—'}
                  label={t('studentProfileSubmitted')}
                  description={summary?.late ? t('studentProfileLateHint', { count: summary.late }) : undefined} />
                <StatCard tint="yellow" icon={<AlertCircle size={20} />}
                  value={formatNumber(summary?.missing ?? 0, locale)}
                  label={t('studentProfileMissing')}
                  description={summary?.awaitingReview ? t('studentProfileAwaitingHint', { count: summary.awaitingReview }) : undefined} />
                <StatCard tint="sage" icon={<MessagesSquare size={20} />}
                  value={formatNumber(d.totalPrompts, locale)}
                  label={t('tclass.totalPrompts')}
                  description={t('studentProfilePromptsHint', { today: d.promptsToday, sessions: d.sessions })} />
              </StatGrid>

              <div className={styles.columns}>
                <Card>
                  <CardHeader title={t('studentProfileGrades')} />
                  {assignments.length === 0 ? <EmptyState title={t('studentProfileNoAssignments')} /> : <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <caption className="sr-only">{t('studentProfileGrades')}</caption>
                      <thead><tr>
                        <th scope="col">{t('gradeFlowColAssignment')}</th>
                        <th scope="col">{t('studentProfileDue')}</th>
                        <th scope="col">{t('studentProfileStatus')}</th>
                        <th scope="col" className={styles.num}>{t('studentProfileGrade')}</th>
                      </tr></thead>
                      <tbody>{assignments.map(item => <tr key={item.id}>
                        <th scope="row">
                          <Link to={`/docente/tareas/${encodeURIComponent(item.id)}?student=${encodeURIComponent(d.id)}`}>{item.title}</Link>
                          <span className={styles.sub}>{item.subject}</span>
                        </th>
                        <td className={styles.muted}>{item.due_at ? formatDateTime(item.due_at, locale) : '—'}</td>
                        <td><StatusBadge item={item} /></td>
                        <td className={styles.num}>{item.score != null
                          ? <span className={styles.grade}><strong>{formatNumber(item.score, locale)} / {item.max_score}</strong><Meter value={Math.min(1, item.score / item.max_score)} label={`${item.title}: ${item.score} / ${item.max_score}`} /></span>
                          : <span className={styles.muted}>—</span>}</td>
                      </tr>)}</tbody>
                    </table>
                  </div>}
                </Card>

                <Card>
                  <CardHeader title={t('tclass.subjects')} />
                  {d.subjects.length === 0 ? <EmptyState title={t('tclass.noPrompts')} /> : <ul className={homeStyles.bars}>
                    {d.subjects.map((s) => (
                      <li key={s.subject} className={homeStyles.barRow}>
                        <span>{s.subject}</span>
                        <Meter value={s.count / Math.max(1, total)} label={s.subject} />
                        <span className={homeStyles.barValue}>{s.count}</span>
                      </li>
                    ))}
                  </ul>}
                </Card>
              </div>
            </>
          );
        }}
      </QueryState>
      <Card>
        <CardHeader title={t('studentProfileRecentQuestions')} />
        <QueryState query={prompts}>
          {(p) => (p.prompts.length === 0 ? <EmptyState title={t('tclass.noPrompts')} /> : <>
            <PromptFeed label={t('tclass.studentPrompts')} prompts={showAll ? p.prompts : p.prompts.slice(0, RECENT)} showAnswer />
            {p.prompts.length > RECENT && <div><Button variant="secondary" size="sm" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>{showAll ? t('studentProfileShowFewer') : t('studentProfileShowAll', { count: p.prompts.length })}</Button></div>}
          </>)}
        </QueryState>
      </Card>
    </TeacherFrame>
  );
}

function StatusBadge({ item }: { item: StudentAssignmentRow }) {
  const { t } = useI18n();
  const tone = item.status === 'graded' ? 'success' : item.status === 'missing' ? 'danger' : item.status === 'submitted' ? 'warning' : 'info';
  return <span className={styles.status}>
    <Badge tone={tone}>{t(`studentProfileStatus_${item.status}`)}</Badge>
    {item.late && <span className={styles.late}>{t('studentProfileLate')}</span>}
  </span>;
}
