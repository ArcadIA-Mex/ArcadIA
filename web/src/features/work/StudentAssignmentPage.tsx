import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { student, messageForError } from '@/api';
import type { StudentAssignmentDetail } from '@/api';
import { useAuth } from '@/auth';
import { formatDate, useI18n } from '@/i18n';
import { storage } from '@/lib/storage';
import { parseAnswers } from '@/lib/submission';
import { BackLink, Button, Card, FormError, Muted, PageHeader, QueryState, RichText, Stack, TextArea, useConfirm } from '@/ui';
import { AnswerInput } from './AnswerInput';
import { FileDownload } from './FileDownload';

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
  return <Stack>
    <QueryState query={detail}>{d => <><BackLink to="/estudiante/trabajo" current={d.title}>{t('work.back')}</BackLink><Assignment key={`${d.id}:${d.submission_id}`} d={d} /></>}</QueryState>
  </Stack>;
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
  return <Stack><PageHeader title={d.title} subtitle={d.subject} />
    {d.due_at && <Muted>{t('work.due', { date: formatDate(d.due_at, locale) })}</Muted>}
    <Card><RichText text={d.instructions} /></Card>
    {d.submission_id ? <>
      <Card><Stack><h2>{d.score !== null ? t('work.score', { score: d.score, max: d.max_score }) : t('work.pendingReview')}</h2>
        {d.feedback && <RichText text={d.feedback} />}
        {d.file && <FileDownload filename={d.file.filename} load={() => student.submissionFile(d.submission_id!)} />}
        {submittedAnswers ? <ol>{d.questions.map((q, i) => <li key={i}><strong>{q.text}</strong><p>{submittedAnswers[i]}</p></li>)}</ol> : <p>{d.content}</p>}
      </Stack></Card>
    </> : <>
      {d.assignment_type === 'upload' && <Card><Stack gap={3}>
        <label>{es ? 'Archivo de entrega' : 'Submission file'}<input type="file" accept=".pdf,.docx,.txt,.png,.jpg,.jpeg" disabled={submit.isPending} onChange={e => {
          const f = e.target.files?.[0];
          if (!f) return;
          if (!/\.(pdf|docx|txt|png|jpe?g)$/i.test(f.name) || !f.size || f.size > 10 * 1024 * 1024) {
            setError(es ? 'Selecciona un archivo válido, no vacío, de hasta 10 MB.' : 'Choose a valid, non-empty file up to 10 MB.'); setFile(null); e.target.value = ''; return;
          }
          setFile(f); setError('');
        }} /></label>
        <Muted>PDF, DOCX, TXT, PNG, JPG · {es ? 'Hasta 10 MB. El archivo se guarda al entregar.' : 'Up to 10 MB. The file is saved when you submit.'}</Muted>
      </Stack></Card>}
      {d.assignment_type === 'qa' ? d.questions.map((q, i) => <Card key={i}><Stack gap={3}><h2>{q.text}</h2><AnswerInput index={i} question={q} value={answers[i] ?? ''} onChange={v => setAnswers(a => a.map((x, j) => j === i ? v : x))} /></Stack></Card>) :
        <TextArea label={d.assignment_type === 'upload' ? (es ? 'Comentario (opcional)' : 'Comment (optional)') : t('work.yourAnswer')} maxLength={10000} value={content} onChange={e => setContent(e.target.value)} disabled={submit.isPending} />}
      <FormError>{error}</FormError><div><Button loading={submit.isPending} onClick={send}>{t('work.submit')}</Button></div>
    </>}
  </Stack>;
}
