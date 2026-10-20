import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, Copy, Eye, RotateCcw, Trash2 } from 'lucide-react';
import { messageForError } from '@/api';
import type { BatchDocument } from '@/api/proposed';
import { batch } from '@/api/proposed';
import { FileDrop } from '@/features/files/FileDrop';
import { uploadFile } from '@/features/files/useUpload';
import { jobProgress, useJob } from '@/features/files/useJob';
import { useI18n } from '@/i18n';
import type { Column, Tone } from '@/ui';
import { BackLink, Badge, Button, buttonClass, Card, Meter, Muted, PageHeader, QueryState, Row, Select, Stack, Table, useToast } from '@/ui';

const MAX_FILES = 40;
const MAX_BYTES = 10 * 1024 * 1024;
const STATUS_TONE: Record<BatchDocument['status'], Tone> = { pending: 'neutral', grading: 'info', graded: 'success', error: 'danger' };

/** US-01: upload a whole class's homework, grade it as a background job, then review drafts. */
export function BatchGradingPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const session = useQuery({ queryKey: ['batch', id], queryFn: () => batch.get(id) });
  const [jobId, setJobId] = useState<string | null>(null);
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const activeJobId = jobId ?? session.data?.job_id ?? null;
  const job = useJob(activeJobId);

  // Refresh the table as the job advances.
  const progress = job.data?.progress_current;
  const jobStatus = job.data?.status;
  useEffect(() => {
    if (activeJobId) void qc.invalidateQueries({ queryKey: ['batch', id] });
  }, [progress, jobStatus, activeJobId, id, qc]);

  async function onFiles(files: File[]) {
    setUploading({ done: 0, total: files.length });
    const ids: string[] = [];
    for (const [i, f] of files.entries()) {
      try {
        const rec = await uploadFile(f, 'bulk_grading');
        ids.push(rec.id);
      } catch {
        toast.error(t('batch.uploadFailed', { file: f.name }));
      }
      setUploading({ done: i + 1, total: files.length });
    }
    setUploading(null);
    if (!ids.length) return;
    try {
      const accepted = await batch.addFiles(id, ids);
      setJobId(accepted.jobId);
      void qc.invalidateQueries({ queryKey: ['batch', id] });
    } catch (err) {
      toast.error(messageForError(err, t('errors.generic')));
    }
  }

  const assign = useMutation({
    mutationFn: ({ docId, studentId }: { docId: string; studentId: string }) => batch.assignStudent(docId, studentId),
    onSuccess: () => {
      toast.success(t('batch.assigned'));
      void qc.invalidateQueries({ queryKey: ['batch', id] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });
  const retry = useMutation({
    mutationFn: (docId: string) => batch.retry(docId),
    onSuccess: (a) => setJobId(a.jobId),
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });
  const remove = useMutation({
    mutationFn: (docId: string) => batch.remove(docId),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['batch', id] }),
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const grading = job.data && (job.data.status === 'queued' || job.data.status === 'running');

  return (
    <Stack>
      <BackLink to={`/docente/tareas/${id}`}>{t('batch.back')}</BackLink>
      <QueryState optionalService query={session}>
        {(s) => {
          const columns: Column<BatchDocument>[] = [
            { key: 'file', header: t('batch.colFile'), render: (d) => <strong style={{ overflowWrap: 'anywhere' }}>{d.filename}</strong> },
            {
              key: 'student',
              header: t('batch.colStudent'),
              render: (d) =>
                d.match_status === 'unmatched' ? (
                  <Select
                    label={`${t('batch.assign')} ${d.filename}`}
                    hideLabel
                    value=""
                    onChange={(e) => e.target.value && assign.mutate({ docId: d.id, studentId: e.target.value })}
                    options={[{ value: '', label: t('batch.assignPh') }, ...s.roster.map((r) => ({ value: r.id, label: `${r.nombre} ${r.apellido}` }))]}
                  />
                ) : (
                  d.student_name
                ),
            },
            { key: 'status', header: t('batch.colStatus'), render: (d) => <Badge tone={STATUS_TONE[d.status]}>{t(`batch.status.${d.status}`)}</Badge> },
            { key: 'score', header: t('batch.colScore'), numeric: true, render: (d) => (d.ai_score !== null ? `${d.ai_score} / ${s.max_score}` : '—') },
            {
              key: 'flags',
              header: t('batch.colFlags'),
              render: (d) => (
                <Row gap={2}>
                  {d.match_status === 'unmatched' && <Badge tone="warning">{t('batch.unmatched')}</Badge>}
                  {d.low_confidence && (
                    <Badge tone="warning" icon={<Eye size={12} />}>
                      {t('batch.lowConfidence')}
                    </Badge>
                  )}
                  {d.plagiarism?.status === 'possible_match' && (
                    <span title={d.plagiarism.source ? t('batch.plagiarismSource', { source: d.plagiarism.source }) : undefined}>
                      <Badge tone="danger" icon={<Copy size={12} />}>
                        {t('batch.plagiarism')}
                      </Badge>
                    </span>
                  )}
                  {d.status === 'error' && (
                    <>
                      <span style={{ color: 'var(--color-danger)', fontSize: 'var(--text-label)' }}>
                        <CircleAlert size={12} aria-hidden /> {d.error_message}
                      </span>
                      <Button variant="secondary" size="sm" icon={<RotateCcw size={14} />} onClick={() => retry.mutate(d.id)} aria-label={`${t('batch.retry')} ${d.filename}`}>
                        {t('batch.retry')}
                      </Button>
                    </>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => remove.mutate(d.id)} aria-label={`${t('batch.remove')} ${d.filename}`}>
                    <Trash2 size={14} />
                  </Button>
                </Row>
              ),
            },
          ];

          return (
            <>
              <PageHeader
                overline={s.assignment_title}
                title={t('batch.title')}
                subtitle={t('batch.subtitle')}
                actions={
                  <Link to={`/docente/tareas/${id}`} className={buttonClass('secondary')}>
                    {t('batch.toReview')}
                  </Link>
                }
              />
              <FileDrop
                label={t('batch.drop')}
                hint={t('batch.dropHint')}
                accept=".pdf,.jpg,.jpeg,.png,.docx"
                maxBytes={MAX_BYTES}
                maxFiles={MAX_FILES}
                multiple
                disabled={!!uploading}
                onFiles={onFiles}
                onReject={(m) => toast.error(m)}
              />
              {uploading && (
                <Card>
                  <Stack gap={2}>
                    <p>{t('batch.uploading', { done: uploading.done, total: uploading.total })}</p>
                    <Meter value={uploading.done / uploading.total} label={t('batch.uploading', { done: uploading.done, total: uploading.total })} />
                  </Stack>
                </Card>
              )}
              {job.data && (
                <Card>
                  <Stack gap={2}>
                    {grading ? (
                      <>
                        <p role="status">{t('batch.grading', { done: job.data.progress_current, total: job.data.progress_total ?? '?' })}</p>
                        <Meter value={jobProgress(job.data) ?? 0} label={t('batch.title')} />
                        <Muted>{t('batch.emailNote')}</Muted>
                      </>
                    ) : (
                      <p role="status">{t('batch.done')}</p>
                    )}
                  </Stack>
                </Card>
              )}
              {s.documents.length === 0 ? (
                <Muted>{t('batch.empty')}</Muted>
              ) : (
                <Table caption={t('batch.caption')} columns={columns} rows={s.documents} rowKey={(d) => d.id} emptyText="" />
              )}
              <Muted>{t('batch.draftNote')}</Muted>
            </>
          );
        }}
      </QueryState>
    </Stack>
  );
}
