import { useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { teacher } from '@/api';
import { classLabel } from '@shared/classes/classLabel';
import { useI18n } from '@/i18n';
import { Card, EmptyState, QueryState, Select, buttonClass } from '@/ui';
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
              <Sparkles size={18} aria-hidden="true" />
              <span>{t('teacherUiMassGraderUpload')}</span>
            </Link>
          </Card>
        </div>
        <div className={styles.layout}>
          {rows.length ? <PaginatedSection key={`${selectedClass}|${assignmentKind}`} items={rows} pageSize={ASSESSMENTS_PER_PAGE} label={t('teacherUiAssessments')}>
            {visible => <div className={styles.grid}>{visible.map(a => {
              const reviewed = Math.max(0, a.submission_count - a.pending_count);
              const percent = a.submission_count ? Math.round(reviewed / a.submission_count * 100) : 0;
              return <article key={a.id} className={styles.card}>
                <h2><Link to={`/docente/tareas/${a.id}?from=assessments&tab=resumen`}>{a.title}</Link></h2>
                <p className={styles.cardMeta}>{classLabel(a, locale)}</p>
                <div className={styles.progress}>
                  <span className={styles.progressLabel}>{a.submission_count ? t('gradeFlowReviewed', { reviewed, total: a.submission_count }) : t('gradeFlowNoSubmissions')}</span>
                  <span className={styles.progressTrack} role="progressbar" aria-label={t('gradeFlowReviewProgress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ width: `${percent}%` }} /></span>
                </div>
                <Link className={`${buttonClass('primary')} ${styles.reviewButton}`} to={`/docente/tareas/${a.id}?from=assessments&tab=entregas`}>{t('teacherUiReviewAssignment')}<ArrowRight size={18} aria-hidden="true" /></Link>
              </article>;
            })}</div>}
          </PaginatedSection> : <EmptyState title={selectedClass ? (t('teacherUiNoAssignmentsForThisClassYet')) : (t('teacherUiNoAssignmentsYet'))} />}
          <section className={styles.summary} aria-label={t('teacherUiReviewSummary')}>
            <h2>{t('gradeFlowReviewQueue')}</h2>
            <strong aria-live="polite">{rows.reduce((total, item) => total + item.pending_count, 0)}</strong>
            <p>{t('teacherUiSubmissionsWaitingForReview')}</p>
            {createLink}
          </section>
        </div>
      </>;
    }}</QueryState>}</QueryState>
  </TeacherFrame>;
}
