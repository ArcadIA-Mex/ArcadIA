import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { student, messageForError } from '@/api';
import type { StudentAssignmentDetail } from '@/api';
import { useAuth } from '@/auth';
import { formatDate, formatDateTime, useI18n } from '@/i18n';
import { storage } from '@/lib/storage';
import { parseAnswers } from '@/lib/submission';
import { AskForHelp } from '@/features/assistant/student/AskForHelp';
import { Badge, Button, Card, CardHeader, FormError, MathText, Muted, QueryState, RichText, TextArea, useConfirm } from '@/ui';
import { AnswerInput } from './AnswerInput';
import { SubmissionPreview } from './SubmissionPreview';
import { StudentFrame } from './StudentFrame';
import styles from './studentAssignment.module.css';

function base64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]!);
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}
export function StudentAssignmentPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const detail = useQuery({ queryKey: ['student', 'assignment', id], queryFn: () => student.assignment(id) });
  return <QueryState query={detail}>{d => <StudentFrame title={d.title} subtitle={d.subject} back={{ to: '/estudiante/trabajo', label: t('work.back'), current: d.title }} surface>
    <div className={styles.askForHelp}><AskForHelp workId={d.id} subject={d.subject} /></div>
    <Assignment key={`${d.id}:${d.submission_id}`} d={d} />
  </StudentFrame>}</QueryState>;
}
function Assignment({ d }: { d: StudentAssignmentDetail }) {
  const { t, locale } = useI18n();
  const es = locale === 'es';
  const qc = useQueryClient();
  const confirm = useConfirm();
  const { user } = useAuth();
  // Unsent answers stay in this browser per school, student and assignment, so a refresh or
  // logout doesn't lose them and another student on the same computer never sees them.
  const draftKey = `arcadia.draft.${user?.schoolId}.${user?.id}.${d.id}`;
  const [file, setFile] = useState<File | null>(null);
  const [content, setContent] = useState(() => storage.get(`${draftKey}.text`) ?? '');
  const [answers, setAnswers] = useState(() => {
    const saved = storage.getJson<string[]>(draftKey);
    return d.questions.map((_, i) => (typeof saved?.[i] === 'string' ? saved[i]! : ''));
  });
  const [error, setError] = useState('');
  useEffect(() => {
    if (d.submission_id) return;
    storage.set(draftKey, JSON.stringify(answers));
    storage.set(`${draftKey}.text`, content);
  }, [answers, content, d.submission_id, draftKey]);
  const submit = useMutation({
    mutationFn: async () => d.assignment_type === 'upload'
      ? student.submitFile(d.id, { filename: file!.name, file_data: await base64(file!) }, content)
      : student.submitAssignment(d.id, d.assignment_type === 'qa' ? { answers } : { content }),
    onSuccess: () => { storage.remove(draftKey, `${draftKey}.text`); void qc.invalidateQueries({ queryKey: ['student'] }); },
    onError: e => setError(messageForError(e, t('errors.generic'))),
  });
  async function send() {
    if (d.assignment_type === 'upload' ? !file : d.assignment_type === 'qa' ? answers.some(a => !a.trim()) : !content.trim()) {
      setError(es ? 'Completa tu entrega antes de enviarla.' : 'Complete your submission before sending it.'); return;
    }
    setError('');
    if (await confirm({ title: t('work.submitTitle'), message: t('work.submitBody'), confirmLabel: t('work.submit') })) submit.mutate();
  }
  const submittedAnswers = parseAnswers(d.content);
  return <div className={styles.assignmentBody}>
    {d.due_at && <p className={styles.dueDate}>{t('work.due', { date: formatDate(d.due_at, locale) })}</p>}
    <Card className={styles.instructions}>
      <CardHeader title={t('work.instructions')} />
      <RichText text={d.instructions} />
    </Card>
    {d.submission_id ? <Card className={styles.submissionCard}>
      <CardHeader title={d.score !== null ? t('work.resultTitle') : t('work.pendingTitle')} action={<Badge tone={d.score !== null ? 'success' : 'warning'}>{d.score !== null ? t('work.submitted') : t('work.pendingReview')}</Badge>} />
      {d.submitted_at && <Muted>{formatDateTime(d.submitted_at, locale)}</Muted>}
      {d.score !== null && <p className={styles.score}>{t('work.score', { score: d.score, max: d.max_score })}</p>}
      {d.feedback && <section className={styles.feedback}><h3>{t('work.feedback')}</h3><RichText text={d.feedback} /></section>}
      {d.file && <section className={styles.fileSection} aria-label={es ? 'Archivo entregado' : 'Submitted file'}><SubmissionPreview id={d.submission_id!} filename={d.file.filename} audience="student" /></section>}
      {submittedAnswers ? <ol className={styles.answers}>{d.questions.map((q, i) => <li key={i}><strong><MathText text={q.text} /></strong><p>{submittedAnswers[i] || '—'}</p></li>)}</ol> : d.content && <p className={styles.response}>{d.content}</p>}
    </Card> : <>
      {d.assignment_type === 'upload' && <Card className={styles.uploadCard}>
        <label className={styles.filePicker}>
          <span className={styles.fileIcon}><FileText size={22} aria-hidden="true" /></span>
          <span className={styles.fileCopy}><strong>{es ? 'Archivo de entrega' : 'Submission file'}</strong><span>{file?.name ?? (es ? 'Selecciona un archivo de tu dispositivo' : 'Choose a file from your device')}</span></span>
          <span className={styles.chooseFile}>{es ? 'Elegir archivo' : 'Choose file'}</span>
          <input type="file" accept=".pdf,.docx,.txt,.png,.jpg,.jpeg" disabled={submit.isPending} onChange={e => {
            const f = e.target.files?.[0];
            if (!f) return;
            if (!/\.(pdf|docx|txt|png|jpe?g)$/i.test(f.name) || !f.size || f.size > 10 * 1024 * 1024) {
              setError(es ? 'Selecciona un archivo válido, no vacío, de hasta 10 MB.' : 'Choose a valid, non-empty file up to 10 MB.'); setFile(null); e.target.value = ''; return;
            }
            setFile(f); setError('');
          }} />
        </label>
        <Muted>PDF, DOCX, TXT, PNG, JPG · {es ? 'Hasta 10 MB. El archivo se guarda al entregar.' : 'Up to 10 MB. The file is saved when you submit.'}</Muted>
        <TextArea className={styles.comment} label={es ? 'Comentario (opcional)' : 'Comment (optional)'} maxLength={10000} value={content} onChange={e => setContent(e.target.value)} disabled={submit.isPending} />
      </Card>}
      {d.assignment_type === 'qa' ? <ol className={styles.questions}>{d.questions.map((q, i) => <li key={i} className={styles.questionCard}><h2><MathText text={q.text} /></h2><AnswerInput index={i} question={q} value={answers[i] ?? ''} onChange={v => setAnswers(a => a.map((x, j) => j === i ? v : x))} /></li>)}</ol> : d.assignment_type !== 'upload' &&
        <Card className={styles.responseCard}><TextArea label={t('work.yourAnswer')} maxLength={10000} value={content} onChange={e => setContent(e.target.value)} disabled={submit.isPending} /></Card>}
      <FormError>{error}</FormError>
      <div className={styles.submitBar}><Muted>{es ? 'Revisa tu trabajo antes de entregarlo.' : 'Review your work before submitting.'}</Muted><Button loading={submit.isPending} onClick={send}>{t('work.submit')}</Button></div>
    </>}
  </div>;
}
