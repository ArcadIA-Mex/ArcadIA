import { teacher } from '@/api';
import { messageForError } from '@/api';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '@/i18n';
import { FormError } from '@/ui';
import styles from './submissionPreview.module.css';
import { FileDownload } from './FileDownload';

export function SubmissionPreview({id, filename}: {id:string; filename:string}) {
  const {t, locale} = useI18n();
  const preview = useQuery({queryKey:['teacher','submission-preview',id], queryFn:() => teacher.submissionPreview(id)});
  const file = preview.data;
  const [previewUrl, setPreviewUrl] = useState('');
  useEffect(() => {
    if (!file || !['application/pdf','image/png','image/jpeg'].includes(file.mime_type)) {
      setPreviewUrl('');
      return;
    }
    const bytes = Uint8Array.from(atob(file.file_data), character => character.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: file.mime_type }));
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const text = file?.preview_text ?? (file?.mime_type === 'text/plain' ? new TextDecoder().decode(Uint8Array.from(atob(file.file_data), c => c.charCodeAt(0))) : null);
  return <div className={styles.preview}>
    <header className={styles.toolbar}><strong>{filename}</strong><div className={styles.fileActions}>{file?.mime_type === 'application/pdf' && previewUrl && <a href={previewUrl} target="_blank" rel="noreferrer">{locale === 'es' ? 'Abrir PDF' : 'Open PDF'}</a>}<FileDownload filename={filename} load={() => teacher.submissionFile(id)} /></div></header>
    {preview.isPending && <p role="status">{locale === 'es' ? 'Cargando documento…' : 'Loading document…'}</p>}
    {preview.error && <FormError>{messageForError(preview.error, t('errors.generic'))}</FormError>}
    {file?.mime_type === 'application/pdf' && !previewUrl && <p role="status">{locale === 'es' ? 'Preparando vista previa…' : 'Preparing preview…'}</p>}
    {file && <section className={styles.document} aria-label={filename}>
      {file.mime_type.startsWith('image/') && previewUrl ? <img src={previewUrl} alt={filename} /> : file.mime_type === 'application/pdf' && previewUrl ? <iframe src={previewUrl} title={filename} /> : text !== null ? <pre>{text}</pre> : null}
    </section>}
  </div>;
}
