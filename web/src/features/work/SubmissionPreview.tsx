import { get } from '@/api/client';
import type { SubmissionFile } from '@/api';
import { student, teacher } from '@/api';
import { messageForError } from '@/api';
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '@/i18n';
import { FormError } from '@/ui';
import styles from './submissionPreview.module.css';
import { FileDownload } from './FileDownload';

export function SubmissionPreview({id, filename, audience = 'teacher', matchingPaper = false}: {id:string; filename:string; audience?: 'student' | 'teacher'; matchingPaper?: boolean}) {
  const {t} = useI18n();
  const loadPaper = () => get<SubmissionFile & { preview_text?: string | null }>(`/api/teacher/mass-grading/papers/${encodeURIComponent(id)}/file`);
  const preview = useQuery({
    queryKey: [audience, matchingPaper ? 'matching-paper-preview' : 'submission-preview', id],
    queryFn: () => matchingPaper ? loadPaper() : audience === 'student' ? student.submissionPreview(id) : teacher.submissionPreview(id),
  });
  const file = preview.data;
  const documentRef = useRef<HTMLIFrameElement & HTMLImageElement>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const previewUrl = !!file && ['application/pdf','image/png','image/jpeg'].includes(file.mime_type);
  useEffect(() => {
    if (!file || !['application/pdf','image/png','image/jpeg'].includes(file.mime_type)) {
      return;
    }
    const bytes = Uint8Array.from(atob(file.file_data), character => character.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: file.mime_type }));
    if (documentRef.current) documentRef.current.src = url;
    if (linkRef.current) linkRef.current.href = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const text = file?.preview_text ?? (file?.mime_type === 'text/plain' ? new TextDecoder().decode(Uint8Array.from(atob(file.file_data), c => c.charCodeAt(0))) : null);
  return <div className={styles.preview}>
    <header className={styles.toolbar}><strong>{filename}</strong><div className={styles.fileActions}>{file?.mime_type === 'application/pdf' && previewUrl && <a ref={linkRef} target="_blank" rel="noreferrer">{t('teacherUiOpenPdf')}</a>}<FileDownload filename={filename} load={() => matchingPaper ? loadPaper() : audience === 'student' ? student.submissionFile(id) : teacher.submissionFile(id)} /></div></header>
    {preview.isPending && <p role="status">{t('teacherUiLoadingDocument')}</p>}
    {preview.error && <FormError>{messageForError(preview.error, t('errors.generic'))}</FormError>}
    {file?.mime_type === 'application/pdf' && !previewUrl && <p role="status">{t('teacherUiPreparingPreview')}</p>}
    {file && <section className={styles.document} aria-label={filename}>
      {file.mime_type.startsWith('image/') && previewUrl ? <img ref={documentRef} alt={filename} /> : file.mime_type === 'application/pdf' && previewUrl ? <iframe ref={documentRef} title={filename} /> : text !== null ? <pre>{text}</pre> : null}
    </section>}
  </div>;
}
