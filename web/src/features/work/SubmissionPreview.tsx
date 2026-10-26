import { teacher } from '@/api';
import { messageForError } from '@/api';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '@/i18n';
import { FormError } from '@/ui';
import styles from './submissionPreview.module.css';
import { FileDownload } from './FileDownload';

export function SubmissionPreview({id, filename}: {id:string; filename:string}) {
  const {t, locale} = useI18n();
  const preview = useQuery({queryKey:['teacher','submission-preview',id], queryFn:() => teacher.submissionPreview(id)});
  const file = preview.data;
  const previewUrl = file && ['application/pdf','image/png','image/jpeg'].includes(file.mime_type)
    ? `data:${file.mime_type};base64,${file.file_data}`
    : '';
  const text = file?.preview_text ?? (file?.mime_type === 'text/plain' ? new TextDecoder().decode(Uint8Array.from(atob(file.file_data), c => c.charCodeAt(0))) : null);
  return <div className={styles.preview}>
    <header className={styles.toolbar}><strong>{filename}</strong><FileDownload filename={filename} load={() => teacher.submissionFile(id)} /></header>
    {preview.isPending && <p role="status">{locale === 'es' ? 'Cargando documento…' : 'Loading document…'}</p>}
    {preview.error && <FormError>{messageForError(preview.error, t('errors.generic'))}</FormError>}
    {file && <section className={styles.document} aria-label={filename}>
      {file.mime_type.startsWith('image/') && previewUrl ? <img src={previewUrl} alt={filename} /> : file.mime_type === 'application/pdf' && previewUrl ? <iframe src={previewUrl} title={filename} /> : text !== null ? <pre>{text}</pre> : null}
    </section>}
  </div>;
}
