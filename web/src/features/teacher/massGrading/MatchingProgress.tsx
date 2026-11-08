import { useState } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { Link } from 'react-router';
import { messageForError, teacher } from '@/api';
import type { MassGradingProgress } from '@/api';
import { RetryGrading } from '@/features/assignments/RetryGrading';
import { useI18n } from '@/i18n';
import { Button, Card, QueryState, buttonClass } from '@/ui';
import styles from '../massGrading.module.css';
import { PaginatedSection } from './PaginatedSection';
import { PaperRow } from './PaperRow';

/** After upload: grading progress, each paper's match, and the students still missing a paper. */
export function MatchingProgress({ assignmentId, progress, onPaperRemoved, onError }: {
  assignmentId: string;
  progress: UseQueryResult<MassGradingProgress>;
  onPaperRemoved: (paperId: string) => void;
  onError: (message: string) => void;
}) {
  const { t } = useI18n();
  const [retrying, setRetrying] = useState(false);
  const refresh = () => void progress.refetch();

  async function retryMatching() {
    if (retrying) return;
    setRetrying(true);
    onError('');
    try {
      await teacher.retryMatching(assignmentId);
      await progress.refetch();
    } catch (error) {
      onError(messageForError(error, t('errors.generic')));
    } finally {
      setRetrying(false);
    }
  }

  return <>
    <aside className={styles.notice}>
      <p>{t('teacherUiMassGradingBackgroundNote')}</p>
      <Link className={buttonClass('secondary')} to={`/docente/tareas/${encodeURIComponent(assignmentId)}?from=assessments`}>
        {t('teacherUiMassGradingReviewAssignments')}
      </Link>
    </aside>
    <QueryState query={progress}>{data => {
      const assigned = data.documents.filter(paper => paper.status === 'graded').length;
      return <>
        <RetryGrading assignmentId={assignmentId} />
        <div className={styles.progressHeader}>
          <h2 className={styles.sectionTitle}>{t('teacherUiMassGradingProcessing', { assigned, total: data.documents.length })}</h2>
          {data.documents.some(paper => paper.status === 'error') && <Button variant="secondary" loading={retrying} onClick={() => void retryMatching()}>
            {t('massRetryMatching')}
          </Button>}
        </div>
        <PaginatedSection key={assignmentId} items={data.documents} label={t('teacherUiMassGradingPaperList')}>
          {visible => <div className={styles.paperList}>
            {visible.map(paper => <PaperRow
              key={paper.id}
              paper={paper}
              students={data.unassigned}
              refresh={refresh}
              onRemove={() => onPaperRemoved(paper.id)}
            />)}
          </div>}
        </PaginatedSection>
        <Card className={styles.unassignedCard} aria-labelledby="unassigned-students-title">
          <header className={styles.unassignedHeader}>
            <h2 id="unassigned-students-title">{t('teacherUiMassGradingUnassignedStudents', { count: data.unassigned.length })}</h2>
            <p>{t('teacherUiMassGradingUnassignedDescription')}</p>
          </header>
          {data.unassigned.length ? <PaginatedSection items={data.unassigned} label={t('teacherUiMassGradingStudentList')}>
            {visible => <ul className={styles.studentList}>
              {visible.map(student => <li key={student.id}>{student.nombre} {student.apellido}</li>)}
            </ul>}
          </PaginatedSection> : <p className={styles.allAssigned}>{t('teacherUiMassGradingEveryStudentAssigned')}</p>}
        </Card>
      </>;
    }}</QueryState>
  </>;
}
