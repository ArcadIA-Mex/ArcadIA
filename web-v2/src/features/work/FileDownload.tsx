import { useMutation } from '@tanstack/react-query';
import type { SubmissionFile } from '@/api';
import { messageForError } from '@/api';
import { useI18n } from '@/i18n';
import { downloadBlob } from '@/lib/download';
import { Button, FormError } from '@/ui';

export function FileDownload({ filename, load }: { filename: string; load: () => Promise<SubmissionFile> }) {
  const { t, locale } = useI18n();
  const download = useMutation({ mutationFn: load, onSuccess: file => {
    const bytes = Uint8Array.from(atob(file.file_data), c => c.charCodeAt(0));
    downloadBlob(file.filename, new Blob([bytes], { type: file.mime_type }));
  } });
  return <div><Button variant="secondary" loading={download.isPending} onClick={() => download.mutate()}>{locale === 'es' ? 'Descargar' : 'Download'} {filename}</Button>
    {download.error && <FormError>{messageForError(download.error, t('errors.generic'))}</FormError>}</div>;
}
