import { useCallback, useRef, useState } from 'react';
import { FileText, Paperclip, X } from 'lucide-react';
import { ASSISTANT_LIMITS } from '@shared/assistant/contract';
import { MAX_USER_FILE_BYTES, USER_FILE_EXTENSIONS, type UploadUserFileRequest, type UserFile } from '@shared/files/contract';
import { ApiError } from '@/api';
import { FileDrop } from '@/features/files/FileDrop';
import { readFileAsBase64 } from '@/features/files/readFileAsBase64';
import { useI18n, type MessageKey } from '@/i18n';
import { FormError, Spinner } from '@/ui';
import { newClientMessageId } from './useAssistantTurns';
import s from './assistant.module.css';

export interface Attachment {
  key: string;
  filename: string;
  status: 'uploading' | 'ready' | 'failed';
  id?: string;
  errorKey?: MessageKey;
}

const ACCEPT = USER_FILE_EXTENSIONS.map(ext => `.${ext}`).join(',');

/** Upload and extraction failures, from the file routes and the stored file's error code. */
const ERROR_KEYS: Record<string, MessageKey> = {
  file_invalid: 'assistant.files.errors.invalid',
  file_too_large: 'assistant.files.errors.tooLarge',
  file_quota_exceeded: 'assistant.files.errors.quota',
  file_unreadable: 'assistant.files.errors.unreadable',
  file_empty: 'assistant.files.errors.empty',
  file_too_long: 'assistant.files.errors.tooLong',
  file_too_many_pages: 'assistant.files.errors.tooManyPages',
  file_ocr_limit: 'assistant.files.errors.ocrLimit',
  file_timeout: 'assistant.files.errors.timeout',
  file_provider_failed: 'assistant.files.errors.providerFailed',
  file_interrupted: 'assistant.files.errors.interrupted',
  upload_daily_limit: 'assistant.files.errors.dailyUploads',
  daily_limit: 'studentAssistant.errors.dailyLimit',
  ai_disabled: 'studentAssistant.errors.aiDisabled',
};
const errorKey = (code: unknown): MessageKey => (typeof code === 'string' && ERROR_KEYS[code]) || 'assistant.files.errors.generic';

/**
 * Files attached to the next message. Each one uploads as soon as it is picked, since
 * extracting a scanned PDF can take up to 75 s; only ready files are sent.
 */
export function useAttachments(upload: (data: UploadUserFileRequest) => Promise<UserFile>, maxFiles: number = ASSISTANT_LIMITS.files) {
  const [items, setItems] = useState<Attachment[]>([]);
  const live = useRef(new Set<string>());
  const update = useCallback((key: string, patch: Partial<Attachment>) => {
    if (!live.current.has(key)) return;
    setItems(all => all.map(a => a.key === key ? { ...a, ...patch } : a));
  }, []);

  const add = useCallback((files: File[], readError: string) => {
    for (const file of files) {
      // Doubles as the upload's idempotency key: a retry of this upload returns the same file.
      const key = newClientMessageId();
      live.current.add(key);
      setItems(all => [...all, { key, filename: file.name, status: 'uploading' }]);
      void (async () => {
        try {
          const data = await readFileAsBase64(file, readError);
          const saved = await upload({ clientUploadId: key, file: { filename: file.name, mime_type: file.type || 'application/octet-stream', file_data: data } });
          update(key, saved.status === 'ready' ? { status: 'ready', id: saved.id } : { status: 'failed', errorKey: errorKey(saved.error_code) });
        } catch (error) {
          update(key, { status: 'failed', errorKey: errorKey(error instanceof ApiError ? (error.body as { errorCode?: unknown } | null)?.errorCode : undefined) });
        }
      })();
    }
  }, [upload, update]);

  const remove = useCallback((key: string) => {
    live.current.delete(key);
    setItems(all => all.filter(a => a.key !== key));
  }, []);
  const clear = useCallback(() => { live.current.clear(); setItems([]); }, []);

  return {
    items,
    /** Files ready to send with the message, in the order they were attached. */
    ready: items.flatMap(a => a.status === 'ready' && a.id ? [{ id: a.id, filename: a.filename }] : []),
    uploading: items.some(a => a.status === 'uploading'),
    /** How many more files fit in this message. */
    room: maxFiles - items.filter(a => a.status !== 'failed').length,
    add,
    remove,
    clear,
  };
}

export type Attachments = ReturnType<typeof useAttachments>;

/** The paperclip, the drop area it opens, and a chip per attached file. */
export function AttachFiles({ attachments, open, onToggle, disabled, accept = ACCEPT, hint }: {
  attachments: Attachments; open: boolean; onToggle: () => void; disabled: boolean
  /** File types the picker offers; every type the teacher can upload by default. */
  accept?: string
  hint?: string
}) {
  const { t } = useI18n();
  const [rejected, setRejected] = useState<string[]>([]);
  return <div className={s.attach}>
    <button type="button" className={s.paperclip} onClick={() => { setRejected([]); onToggle(); }} disabled={disabled || attachments.room <= 0}
      aria-expanded={open} aria-label={t('assistant.files.attach')} title={t('assistant.files.attach')}>
      <Paperclip size={18} aria-hidden="true" />
    </button>
    {open && <div className={s.dropArea}>
      <FileDrop label={t('assistant.files.dropLabel')} hint={hint ?? t('assistant.files.hint')} accept={accept} maxBytes={MAX_USER_FILE_BYTES}
        multiple maxFiles={attachments.room} disabled={disabled || attachments.room <= 0}
        onReject={message => setRejected(all => [...all, message])}
        onFiles={files => { setRejected([]); attachments.add(files, t('assistant.files.readFailed')); onToggle(); }} />
    </div>}
    {rejected.map(message => <FormError key={message}>{message}</FormError>)}
    {!!attachments.items.length && <ul className={s.fileChips} aria-label={t('assistant.files.attached')}>
      {attachments.items.map(item => <li key={item.key} className={item.status === 'failed' ? s.fileChipFailed : s.fileChip}>
        {item.status === 'uploading' ? <Spinner label={t('assistant.files.uploading', { name: item.filename })} /> : <FileText size={14} aria-hidden="true" />}
        <span className={s.fileName}>{item.filename}</span>
        {item.status === 'failed' && item.errorKey && <span role="alert">{t(item.errorKey)}</span>}
        <button type="button" onClick={() => attachments.remove(item.key)} aria-label={t('assistant.files.remove', { name: item.filename })}><X size={14} aria-hidden="true" /></button>
      </li>)}
    </ul>}
    {attachments.uploading && <small className={s.note} role="status">{t('assistant.files.slow')}</small>}
  </div>;
}

/** Read-only chips for the files a sent message carried. */
export function FileChips({ files }: { files?: Array<{ id: string; filename: string }> }) {
  const { t } = useI18n();
  if (!files?.length) return null;
  return <ul className={s.fileChips} aria-label={t('assistant.files.attached')}>
    {files.map(file => <li key={file.id} className={s.fileChip}><FileText size={14} aria-hidden="true" /><span className={s.fileName}>{file.filename}</span></li>)}
  </ul>;
}
