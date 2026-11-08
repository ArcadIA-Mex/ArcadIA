import { useState } from 'react';
import { Upload } from 'lucide-react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { teacher } from '@/api';
import { classLabel } from '@shared/classes/classLabel';
import { useI18n } from '@/i18n';
import { Badge, Card, EmptyState, QueryState, Select, Stack, buttonClass } from '@/ui';
import { TeacherFrame } from './TeacherFrame';
import { PaginatedSection } from './massGrading/PaginatedSection';
import styles from './assessments.module.css';

type AssignmentClass = { subject: string; grade: number; group_name: string };
// A class can have several timetable rows; assignments use this identity.
const classKey = (item: AssignmentClass) => JSON.stringify([item.subject, item.grade, item.group_name]);
/** Nine cards fill three rows of the grid on a laptop. */
const ASSESSMENTS_PER_PAGE = 9;

export function AssessmentsPage() {
  const { t, locale } = useI18n();
  const [selectedClass, setSelectedClass] = useState('');
  const [assignmentKind, setAssignmentKind] = useState('');
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const list = useQuery({ queryKey: ['teacher', 'assignments'], queryFn: () => teacher.assignments() });
  const createLink = <Link className={buttonClass()} to="/docente/tareas/nueva?from=assessments">{t('teacherUiCreateAssignment')}</Link>;

  return <TeacherFrame surface title={t('teacherUiAssessments')} subtitle={t('teacherUiAssessmentsSubtitle')} className={styles.page}>
    <QueryState query={classes}>{classRows => <QueryState query={list}>{assignments => {
      // Retain classes with past assignments as well as classes with no work yet.
      const availableClasses = [...new Map([...classRows, ...assignments].map(item => [classKey(item), item])).entries()];
      // Work waiting for review first, most papers first; then the newest.
      const rows = assignments.filter(item => (!selectedClass || classKey(item) === selectedClass) &&
        (!assignmentKind || (assignmentKind === 'upload' ? item.assignment_type === 'upload' : item.assignment_type !== 'upload')))
        .sort((a, b) => b.pending_count - a.pending_count || b.created_at - a.created_at);
      return <>
        <div className={styles.filters}>
          <div className={styles.filterControls}>
            <Select label={t('teacherUiClass')} value={selectedClass} onChange={event => setSelectedClass(event.target.value)} options={[
              { value: '', label: t('teacherUiAllClasses') },
              ...availableClasses.map(([value, item]) => ({ value, label: classLabel(item, locale) })),
            ]} />
          <Select label={t('teacherUiAssignmentType')} value={assignmentKind} onChange={event => setAssignmentKind(event.target.value)} options={[
            { value: '', label: t('teacherUiAllTypes') },
            { value: 'regular', label: t('teacherUiQuestionAndAnswerAssignments') },
            { value: 'upload', label: t('teacherUiUploadAssignments') },
          ]} />
          </div>
          <Card className={styles.massGrader}>
            <div><h2>{t('teacherUiMassGrader')}</h2><p>{t('teacherUiMassGraderDescription')}</p></div>
            <Link className={buttonClass('primary')} to="/docente/calificar/subir">
              <Upload size={20} aria-hidden="true" />
              <span>{t('teacherUiMassGraderUpload')}</span>
            </Link>
          </Card>
        </div>
        <div className={styles.layout}>
          {rows.length ? <PaginatedSection key={`${selectedClass}|${assignmentKind}`} items={rows} pageSize={ASSESSMENTS_PER_PAGE} label={t('teacherUiAssessments')}>
            {visible => <div className={styles.grid}>{visible.map(a => <Card key={a.id}><Stack gap={3}>
              <h2>{a.title}</h2><p>{classLabel(a, locale)}</p>
              <Badge tone={a.pending_count ? 'warning' : 'info'}>{a.pending_count} {t('teacherUiToReview')}</Badge>
              <Link className={buttonClass('secondary')} to={`/docente/tareas/${a.id}?from=assessments`}>{t('teacherUiReviewAssignment')}</Link>
            </Stack></Card>)}</div>}
          </PaginatedSection> : <EmptyState title={selectedClass ? (t('teacherUiNoAssignmentsForThisClassYet')) : (t('teacherUiNoAssignmentsYet'))} />}
          <aside>
            <section className={styles.summary} aria-label={t('teacherUiReviewSummary')}><h2>{t('teacherUiReviewSummary')}</h2>
            <strong aria-live="polite">{rows.reduce((total, item) => total + item.pending_count, 0)}</strong>
            <p>{t('teacherUiSubmissionsWaitingForReview')}</p>
            {createLink}
            </section>
          </aside>
        </div>
      </>;
    }}</QueryState>}</QueryState>
  </TeacherFrame>;
}
