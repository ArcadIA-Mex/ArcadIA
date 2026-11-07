import { X } from 'lucide-react';
import { FileDrop } from '@/features/files/FileDrop';
import { useI18n } from '@/i18n';
import styles from '../massGrading.module.css';
import { PaginatedSection } from './PaginatedSection';
import { MAX_PAPER_BYTES, type PaperUpload } from './usePaperUploads';

/** The paper drop zone and the list of papers chosen on this device. */
export function PaperUploads({ uploads, busy, onFiles, onReject, onRemove }: {
  uploads: PaperUpload[];
  busy: boolean;
  onFiles: (files: File[]) => void;
  onReject: (message: string) => void;
  onRemove: (id: string) => void;
}) {
  const { t } = useI18n();
  const status = (upload: PaperUpload) => upload.done ? t('teacherUiMassGradingUploaded') : upload.error ?? t('teacherUiMassGradingReady');
  return <>
    <div className={styles.dropZone}>
      <FileDrop
        label={t('teacherUiMassGradingChooseFiles')}
        hint={t('teacherUiMassGradingFileHint')}
        accept=".pdf,.png,.jpg,.jpeg"
        maxBytes={MAX_PAPER_BYTES}
        multiple
        disabled={busy}
        onFiles={onFiles}
        onReject={onReject}
      />
    </div>
    {!!uploads.length && <PaginatedSection items={uploads} label={t('teacherUiMassGradingUploadList')}>
      {visible => <ul className={styles.files}>
        {visible.map(upload => <li key={upload.id}>
          <span>{upload.filename}</span>
          <span>{status(upload)}</span>
          {!busy && !upload.done && <button
            type="button"
            className={styles.removeRubric}
            aria-label={`${t('teacherUiMassGradingRemove')} ${upload.filename}`}
            title={t('teacherUiMassGradingRemove')}
            onClick={() => onRemove(upload.id)}
          >
            <X size={15} aria-hidden="true" />
          </button>}
        </li>)}
      </ul>}
    </PaginatedSection>}
  </>;
}
