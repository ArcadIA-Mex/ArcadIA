import { useState } from 'react';
import { CalendarDays, CheckCircle2, UploadCloud } from 'lucide-react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { student, messageForError } from '@/api';
import type { StudentAssignmentDetail } from '@/api';
import { formatDate, useI18n } from '@/i18n';
import { parseAnswers } from '@/lib/submission';
import { BackLink, Button, Card, FormError, Muted, QueryState, RichText, Stack, TextArea, useConfirm } from '@/ui';
import { AnswerInput } from './AnswerInput';
import { FileDownload } from './FileDownload';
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
  return <div className={styles.page}>
    <QueryState query={detail}>{d => <><BackLink to="/estudiante/trabajo" current={d.title}>{t('work.back')}</BackLink><Assignment key={`${d.id}:${d.submission_id}`} d={d} /></>}</QueryState>
  </div>;
}
function Assignment({ d }: { d: StudentAssignmentDetail }) {
  const { t, locale } = useI18n();
  const es = locale === 'es';
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [file, setFile] = useState<File | null>(null);
  const [content, setContent] = useState('');
  const [answers, setAnswers] = useState(d.questions.map(() => ''));
  const [error, setError] = useState('');
  const submit = useMutation({
    mutationFn: async () => d.assignment_type === 'upload'
      ? student.submitFile(d.id, { filename: file!.name, file_data: await base64(file!) }, content)
      : student.submitAssignment(d.id, d.assignment_type === 'qa' ? { answers } : { content }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['student'] }); },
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
  return <div className={styles.assignment}>
    <header className={styles.header}>
      <div><h1>{d.title}</h1><p>{d.subject}</p></div>
      {d.due_at && <span className={styles.due}><CalendarDays size={18} aria-hidden="true" />{t('work.due', { date: formatDate(d.due_at, locale) })}</span>}
    </header>
    <Card className={styles.panel}><h2>{t('work.instructions')}</h2><RichText text={d.instructions} /></Card>
    {d.submission_id ? <>
      <Card className={styles.panel}><Stack><div className={styles.submitted}><CheckCircle2 size={22} aria-hidden="true" /><strong>{es ? 'Entrega enviada' : 'Assignment submitted'}</strong></div><h2>{d.score !== null ? t('work.score', { score: d.score, max: d.max_score }) : t('work.pendingReview')}</h2>
        {d.feedback && <RichText text={d.feedback} />}
        {d.file && <FileDownload filename={d.file.filename} load={() => student.submissionFile(d.submission_id!)} />}
        {submittedAnswers ? <ol className={styles.submittedAnswers}>{d.questions.map((q, i) => <li key={i}><strong>{q.text}</strong><p>{submittedAnswers[i]}</p></li>)}</ol> : <p className={styles.savedContent}>{d.content}</p>}
      </Stack></Card>
    </> : <Card className={styles.panel}>
      <h2>{es ? 'Tu entrega' : 'Your submission'}</h2>
      <form className={styles.form} onSubmit={event => {event.preventDefault(); void send();}}>
      <fieldset className={styles.fields} disabled={submit.isPending}>
      <legend className="sr-only">{es ? 'Tu entrega' : 'Your submission'}</legend>
      {d.assignment_type === 'upload' && <div className={styles.upload}>
        <div className={styles.uploadHeading}><UploadCloud size={28} aria-hidden="true" /><p>{es ? 'Adjunta el archivo de tu trabajo' : 'Attach your assignment file'}</p></div>
        <label className={styles.fileLabel}>{es ? 'Archivo de entrega' : 'Submission file'}<input aria-describedby="submission-file-hint" type="file" accept=".pdf,.docx,.txt,.png,.jpg,.jpeg" disabled={submit.isPending} onChange={e => {
          const f = e.target.files?.[0];
          if (!f) return;
          if (!/\.(pdf|docx|txt|png|jpe?g)$/i.test(f.name) || !f.size || f.size > 10 * 1024 * 1024) {
            setError(es ? 'Selecciona un archivo válido, no vacío, de hasta 10 MB.' : 'Choose a valid, non-empty file up to 10 MB.'); setFile(null); e.target.value = ''; return;
          }
          setFile(f); setError('');
        }} /></label>
        <p id="submission-file-hint" className={styles.fileHint}>PDF, DOCX, TXT, PNG, JPG · {es ? 'Hasta 10 MB. El archivo se guarda al entregar.' : 'Up to 10 MB. The file is saved when you submit.'}</p>
      </div>}
      {d.assignment_type === 'qa' ? d.questions.map((q, i) => <section className={styles.question} key={i}><Stack gap={3}><span className={styles.questionNumber}>{es ? 'Pregunta' : 'Question'} {i + 1}</span><h3>{q.text}</h3><AnswerInput index={i} question={q} value={answers[i] ?? ''} onChange={v => setAnswers(a => a.map((x, j) => j === i ? v : x))} /></Stack></section>) :
        <TextArea label={d.assignment_type === 'upload' ? (es ? 'Comentario (opcional)' : 'Comment (optional)') : t('work.yourAnswer')} maxLength={10000} value={content} onChange={e => setContent(e.target.value)} disabled={submit.isPending} />}
      </fieldset>
      <FormError>{error}</FormError>
      <div className={styles.actions}><Muted>{es ? 'Podrás confirmar antes de enviar tu trabajo.' : 'You’ll confirm before sending your work.'}</Muted><Button type="submit" loading={submit.isPending}>{t('work.submit')}</Button></div>
      </form>
    </Card>}
  </div>;
}
