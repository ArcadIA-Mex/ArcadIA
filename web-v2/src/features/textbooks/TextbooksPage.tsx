import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookPlus } from 'lucide-react';
import { messageForError } from '@/api';
import type { TextbookRequest, TextbookRequestStatus } from '@/api/proposed';
import { textbooks } from '@/api/proposed';
import { GRADES } from '@/features/admin/grades';
import { FileDrop } from '@/features/files/FileDrop';
import { JobStatus } from '@/features/files/JobStatus';
import { uploadFile } from '@/features/files/useUpload';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import type { Tone } from '@/ui';
import { Badge, Button, Card, CardHeader, Dialog, EmptyState, FormError, Muted, QueryState, Select, Stack, TextField, useToast } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import adminStyles from '../admin/admin.module.css';

export const REQUEST_TONE: Record<TextbookRequestStatus, Tone> = {
  requested: 'neutral',
  approved: 'info',
  ingesting: 'info',
  ready: 'success',
  rejected: 'danger',
};

/** US-12: an admin requests a textbook; ArcadIA staff clear the license and ingest it. */
export function TextbooksPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const requests = useQuery({ queryKey: ['admin', 'textbook-requests'], queryFn: () => textbooks.requests() });

  return (
    <TeacherFrame
      surface
      title={t('books.title')}
      subtitle={t('books.subtitle')}
      actions={
        <Button icon={<BookPlus size={16} />} onClick={() => setOpen(true)}>
          {t('books.request')}
        </Button>
      }
    >
      <QueryState query={requests}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState title={t('books.empty')} />
          ) : (
            <Stack gap={4} aria-label={t('books.caption')}>
              {rows.map((r) => (
                <RequestCard key={r.id} r={r} onChange={() => void qc.invalidateQueries({ queryKey: ['admin', 'textbook-requests'] })} />
              ))}
            </Stack>
          )
        }
      </QueryState>
      <Muted>{t('books.licenseNote')}</Muted>
      <Muted>{t('books.readyNote')}</Muted>
      {open && <RequestDialog onClose={() => setOpen(false)} />}
    </TeacherFrame>
  );
}

export function RequestCard({ r, onChange, actions }: { r: TextbookRequest; onChange?: () => void; actions?: React.ReactNode }) {
  const { t, locale } = useI18n();
  return (
    <Card>
      <CardHeader
        title={r.title}
        action={
          r.status === 'ingesting' && r.job_id ? (
            <JobStatus jobId={r.job_id} label={t('books.ingesting')} onDone={onChange} />
          ) : (
            <Badge tone={REQUEST_TONE[r.status]}>{t(`books.status.${r.status}`)}</Badge>
          )
        }
      />
      <Stack gap={2}>
        <Muted>{[r.edition, r.isbn && `ISBN ${r.isbn}`, r.grade && t(gradeKey(r.grade)), r.subject].filter(Boolean).join(' · ')}</Muted>
        <Muted>
          {t('books.requestedBy', { school: r.school_name, name: r.requested_by_name })} · {formatDate(r.updated_at, locale)}
        </Muted>
        {r.status === 'rejected' && r.rejection_reason && <p style={{ color: 'var(--color-danger)' }}>{t('books.rejected', { reason: r.rejection_reason })}</p>}
        {r.status === 'ready' && r.chapters.length > 0 && (
          <Stack gap={1}>
            <strong>{t('books.chapters')}</strong>
            <ul className={adminStyles.results}>
              {r.chapters.map((c) => (
                <li key={c.title}>
                  <span>{c.title}</span>
                  <span className="tabular">{t('books.chapterPages', { start: c.page_start, end: c.page_end })}</span>
                </li>
              ))}
            </ul>
          </Stack>
        )}
        {actions}
      </Stack>
    </Card>
  );
}

function RequestDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState({ title: '', edition: '', isbn: '', grade: '', subject: '' });
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const send = useMutation({
    mutationFn: async () => {
      const fileId = file ? (await uploadFile(file, 'textbook')).id : undefined;
      return textbooks.request({
        title: form.title.trim(),
        edition: form.edition.trim() || undefined,
        isbn: form.isbn.trim() || undefined,
        grade: form.grade ? Number(form.grade) : undefined,
        subject: form.subject.trim() || undefined,
        file_id: fileId,
      });
    },
    onSuccess: () => {
      toast.success(t('books.sent'));
      void qc.invalidateQueries({ queryKey: ['admin', 'textbook-requests'] });
      onClose();
    },
    onError: (err) => setError(messageForError(err, t('errors.generic'))),
  });

  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={t('books.requestTitle')}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button
            onClick={() => {
              if (!form.title.trim()) return setError(t('books.titleRequired'));
              setError(null);
              send.mutate();
            }}
            loading={send.isPending}
          >
            {t('books.request')}
          </Button>
        </>
      }
    >
      <div className={adminStyles.form}>
        <TextField className={adminStyles.full} label={t('books.bookTitle')} value={form.title} onChange={set('title')} />
        <TextField label={t('books.edition')} value={form.edition} onChange={set('edition')} />
        <TextField label={t('books.isbn')} value={form.isbn} onChange={set('isbn')} inputMode="numeric" />
        <Select
          label={t('books.grade')}
          value={form.grade}
          onChange={set('grade')}
          options={[{ value: '', label: t('books.anyGrade') }, ...GRADES.map((g) => ({ value: String(g), label: t(gradeKey(g)) }))]}
        />
        <TextField label={t('books.subject')} value={form.subject} onChange={set('subject')} />
        <div className={adminStyles.full}>
          <FileDrop
            label={file ? t('materials.fileChosen', { name: file.name }) : t('books.pdf')}
            hint={t('books.pdfHint')}
            accept=".pdf"
            maxBytes={200 * 1024 * 1024}
            onFiles={([f]) => f && setFile(f)}
            onReject={(m) => toast.error(m)}
          />
        </div>
        <FormError className={adminStyles.full}>{error}</FormError>
      </div>
    </Dialog>
  );
}
