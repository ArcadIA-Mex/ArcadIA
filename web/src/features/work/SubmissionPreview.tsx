import { useEffect, useState } from 'react';
import { teacher } from '@/api';
import { messageForError } from '@/api';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '@/i18n';
import { FormError } from '@/ui';
import styles from './submissionPreview.module.css';
import { FileDownload } from './FileDownload';

export function SubmissionPreview({id, filename}: {id:string; filename:string}) {
  const {t, locale} = useI18n();
  const [url, setUrl] = useState('');
  const preview = useQuery({queryKey:['teacher','submission-preview',id], queryFn:() => teacher.submissionPreview(id)});
  const file = preview.data;
  useEffect(() => {
    if (!file || !['application/pdf','image/png','image/jpeg'].includes(file.mime_type)) return;
    const blob = new Blob([Uint8Array.from(atob(file.file_data), c => c.charCodeAt(0))], {type:file.mime_type});
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => {URL.revokeObjectURL(next); setUrl('');};
  }, [file]);
  const text = file?.preview_text ?? (file?.mime_type === 'text/plain' ? new TextDecoder().decode(Uint8Array.from(atob(file.file_data), c => c.charCodeAt(0))) : null);
  return <div className={styles.preview}>
    <header className={styles.toolbar}><strong>{filename}</strong><FileDownload filename={filename} load={() => teacher.submissionFile(id)} /></header>
    {preview.isPending && <p role="status">{locale === 'es' ? 'Cargando documento…' : 'Loading document…'}</p>}
    {preview.error && <FormError>{messageForError(preview.error, t('errors.generic'))}</FormError>}
    {file && <section className={styles.document} aria-label={filename}>
      {file.mime_type.startsWith('image/') && url ? <img src={url} alt={filename} /> : file.mime_type === 'application/pdf' && url ? <iframe src={url} title={filename} /> : text !== null ? <pre>{text}</pre> : null}
    </section>}
  </div>;
}
