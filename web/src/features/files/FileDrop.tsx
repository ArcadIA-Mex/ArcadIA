import type { DragEvent } from 'react';
import { useId, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { useI18n } from '@/i18n';
import { cx } from '@/ui';
import styles from './FileDrop.module.css';

/** Drag-and-drop area with a file picker fallback. Validates type and size before upload. */
export function FileDrop({
  label,
  hint,
  accept,
  maxBytes,
  multiple,
  maxFiles,
  disabled,
  onFiles,
  onReject,
}: {
  label: string;
  hint?: string;
  /** e.g. ".pdf,.docx" — checked against the file extension. */
  accept: string;
  maxBytes: number;
  multiple?: boolean;
  maxFiles?: number;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
  onReject?: (message: string) => void;
}) {
  const { t } = useI18n();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const allowed = accept.split(',').map((a) => a.trim().toLowerCase());

  function handle(list: FileList | null) {
    if (!list || disabled) return;
    let chosen = Array.from(list);
    if (maxFiles && chosen.length > maxFiles) {
      onReject?.(t('files.tooMany', { n: maxFiles }));
      chosen = chosen.slice(0, maxFiles);
    }
    const ok: File[] = [];
    for (const f of chosen) {
      const ext = `.${f.name.split('.').pop()?.toLowerCase() ?? ''}`;
      if (!allowed.includes(ext)) onReject?.(t('files.badType', { name: f.name, types: accept }));
      else if (f.size > maxBytes) onReject?.(t('files.tooBig', { name: f.name, mb: Math.round(maxBytes / 1024 / 1024) }));
      else ok.push(f);
    }
    if (ok.length) onFiles(ok);
    if (inputRef.current) inputRef.current.value = '';
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    handle(e.dataTransfer.files);
  }

  return (
    <div
      className={cx(styles.drop, over && styles.over, disabled && styles.disabled)}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <Download className={styles.icon} size={88} strokeWidth={1.5} aria-hidden="true" />
      <label htmlFor={inputId} className={styles.label}>
        {label}
      </label>
      {hint && <p className={styles.hint}>{hint}</p>}
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        className={styles.input}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => handle(e.target.files)}
      />
    </div>
  );
}
