import { useState } from 'react';
import { messageForError, teacher } from '@/api';
import type { MassGradingPaper, MassGradingStudent, PaperStatus } from '@/api';
import { useI18n } from '@/i18n';
import type { MessageKey } from '@/i18n';
import { Badge, Button, Card, FormError, Select, Stack } from '@/ui';
import { SubmissionPreview } from '@/features/work/SubmissionPreview';
import styles from '../massGrading.module.css';

const SUGGESTED = 'suggested:';

/** Translation key that explains why a paper needs the teacher. */
function issueKey(errorMessage: string | null): MessageKey {
  if (errorMessage === 'mass_unreadable' || errorMessage === 'mass_provider_retry' || errorMessage === 'mass_duplicate') return errorMessage;
  if (errorMessage?.startsWith(SUGGESTED) || errorMessage === 'mass_name_uncertain') return 'mass_name_uncertain';
  return 'teacherUiMassGradingProcessingError';
}

const STATUS_LABEL: Record<PaperStatus, MessageKey> = {
  graded: 'teacherUiMassGradingAssigned',
  error: 'teacherUiMassGradingNeedsReview',
  grading: 'teacherUiMassGradingReadingAndGrading',
  pending: 'teacherUiMassGradingQueued',
};
const STATUS_TONE: Record<PaperStatus, 'warning' | 'success' | 'info'> = { graded: 'success', error: 'warning', grading: 'info', pending: 'info' };

export function PaperRow({ paper, students, refresh, onRemove }: {
  paper: MassGradingPaper;
  students: MassGradingStudent[];
  refresh: () => void;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  const [picked, setPicked] = useState<string | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const issue = issueKey(paper.error_message);
  // Unreadable papers and provider failures go back through matching instead of manual assignment.
  const canMatchManually = issue !== 'mass_unreadable' && issue !== 'mass_provider_retry';
  const suggestion = paper.error_message?.startsWith(SUGGESTED) ? paper.error_message.slice(SUGGESTED.length) : '';
  const studentId = picked ?? (students.some(student => student.id === suggestion) ? suggestion : '');
  const removable = paper.status === 'pending' || paper.status === 'error';
  const showMatcher = (paper.status === 'error' && canMatchManually) || correcting;

  async function run(action: () => Promise<unknown>, after: () => void) {
    setBusy(true);
    setError('');
    try {
      await action();
      after();
      refresh();
    } catch (cause) {
      setError(messageForError(cause, t('teacherUiMassGradingMatchingFailed')));
    } finally {
      setBusy(false);
    }
  }
  const resetMatcher = () => {
    setCorrecting(false);
    setPicked(null);
  };

  return <Card className={styles.paperCard}><Stack gap={3}>
    <strong>{paper.filename}</strong>
    {paper.assigned_name && <span>{paper.assigned_name}</span>}
    <Badge tone={STATUS_TONE[paper.status]}>{t(STATUS_LABEL[paper.status])}</Badge>
    {removable && <Button variant="ghost" loading={busy} onClick={() => void run(() => teacher.removePaper(paper.id), onRemove)}>
      {t('massRemovePaper')}
    </Button>}
    <FormError>{error}</FormError>
    {paper.error_message && <p>{t(issue)}</p>}
    <Button variant="secondary" aria-expanded={previewOpen} onClick={() => setPreviewOpen(!previewOpen)}>
      {t(previewOpen ? 'massHidePaper' : 'massViewPaper')}
    </Button>
    {previewOpen && <SubmissionPreview id={paper.id} filename={paper.filename} matchingPaper />}
    {paper.status === 'graded' && <Button variant="ghost" onClick={() => setCorrecting(!correcting)}>{t('massCorrectMatch')}</Button>}
    {correcting && <Button variant="secondary" loading={busy} onClick={() => void run(() => teacher.unmatchPaper(paper.id), resetMatcher)}>
      {t('massUndoMatch')}
    </Button>}
    {showMatcher && <>
      <Select
        label={t('teacherUiMassGradingMatchStudent')}
        value={studentId}
        onChange={event => setPicked(event.target.value)}
        options={[
          { value: '', label: t('teacherUiMassGradingChooseUnassignedStudent') },
          ...students.map(student => ({ value: student.id, label: `${student.nombre} ${student.apellido}` })),
        ]}
      />
      <Button disabled={!studentId} loading={busy} onClick={() => void run(() => teacher.matchPaper(paper.id, studentId), resetMatcher)}>
        {t('teacherUiMassGradingAssignQueue')}
      </Button>
      <FormError>{error}</FormError>
    </>}
  </Stack></Card>;
}
