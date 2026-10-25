import { ResourceFrame } from '@/features/teacher/ResourceFrame';
import { useDeferredValue, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Trash2, Upload } from 'lucide-react';
import { ApiError, messageForError, teacher } from '@/api';
import type { TeacherMaterial } from '@/api/proposed';
import { materials } from '@/api/proposed';
import type { SelectedUnit } from '@/features/assignments/CurriculumPicker';
import { CurriculumPicker } from '@/features/assignments/CurriculumPicker';
import { FileDrop } from '@/features/files/FileDrop';
import { JobStatus } from '@/features/files/JobStatus';
import { uploadFile } from '@/features/files/useUpload';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import { formatBytes } from '@/lib/bytes';
import type { Column } from '@/ui';
import { Badge, Button, Card, Checkbox, Dialog, EmptyState, FormError, Meter, Muted, QueryState, Row, Stack, Table, TextField, useConfirm, useToast } from '@/ui';

const MAX_BYTES = 25 * 1024 * 1024;

/** US-04: the teacher's own slides, chapters and notes, tagged to a unit and scoped to classes. */
export function MaterialsPage() {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const search = useDeferredValue(q.trim());
  const [uploadOpen, setUploadOpen] = useState(false);
  const list = useQuery({ queryKey: ['teacher', 'materials', search], queryFn: () => materials.list(search || undefined) });
  const quota = useQuery({ queryKey: ['teacher', 'materials-quota'], queryFn: () => materials.quota() });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['teacher', 'materials'] });
    void qc.invalidateQueries({ queryKey: ['teacher', 'materials-quota'] });
  };
  const remove = useMutation({
    mutationFn: (id: string) => materials.remove(id),
    onSuccess: () => {
      toast.success(t('materials.deleted'));
      refresh();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const full = quota.data ? quota.data.used_bytes >= quota.data.limit_bytes : false;

  const columns: Column<TeacherMaterial>[] = [
    {
      key: 'title',
      header: t('materials.colTitle'),
      render: (m) => (
        <Stack gap={1}>
          <strong>{m.title}</strong>
          <Muted>
            {m.filename} · {formatDate(m.created_at, locale)}
          </Muted>
          {m.snippet && <Muted>{m.snippet}</Muted>}
        </Stack>
      ),
    },
    { key: 'unit', header: t('materials.colUnit'), render: (m) => m.unit_name },
    { key: 'size', header: t('materials.colSize'), numeric: true, render: (m) => formatBytes(m.size_bytes, locale) },
    {
      key: 'status',
      header: t('materials.colStatus'),
      render: (m) =>
        m.status === 'processing' && m.job_id ? (
          <JobStatus jobId={m.job_id} label={m.title} onDone={refresh} />
        ) : (
          <Badge tone={m.status === 'ready' ? 'success' : m.status === 'failed' ? 'danger' : 'info'}>{t(`materials.status.${m.status}`)}</Badge>
        ),
    },
    {
      key: 'delete',
      header: '',
      render: (m) => (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`${t('materials.delete')} ${m.title}`}
          onClick={async () => {
            if (await confirm({ title: t('materials.deleteTitle', { title: m.title }), message: t('materials.deleteBody'), confirmLabel: t('materials.delete'), destructive: true })) {
              remove.mutate(m.id);
            }
          }}
        >
          <Trash2 size={16} />
        </Button>
      ),
    },
  ];

  return (
    <ResourceFrame current={t('materials.title')}
        title={t('materials.title')}
        subtitle={t('materials.subtitle')}
        actions={
          <Button icon={<Upload size={16} />} onClick={() => setUploadOpen(true)} disabled={full || !list.isSuccess || !quota.isSuccess}>
            {t('materials.upload')}
          </Button>
        }
      >
      {quota.data && (
        <Card>
          <Stack gap={2}>
            <Row justify="space-between">
              <span>{t('materials.quota', { used: formatBytes(quota.data.used_bytes, locale), limit: formatBytes(quota.data.limit_bytes, locale) })}</span>
            </Row>
            <Meter value={quota.data.used_bytes / quota.data.limit_bytes} label={t('materials.quota', { used: '', limit: '' })} />
            {full && (
              <FormError>
                {t('materials.quotaFull')}
              </FormError>
            )}
          </Stack>
        </Card>
      )}
      <div style={{ maxWidth: 420 }}>
        <TextField label={t('materials.search')} hint={t('materials.searchHint')} type="search" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <QueryState optionalService query={list}>
        {(rows) =>
          rows.length === 0 ? (
            search ? (
              <Muted>{t('materials.noResults')}</Muted>
            ) : (
              <EmptyState
                title={t('materials.empty')}
                text={t('materials.emptyText')}
                action={
                  <Button variant="secondary" icon={<FileText size={16} />} onClick={() => setUploadOpen(true)}>
                    {t('materials.upload')}
                  </Button>
                }
              />
            )
          ) : (
            <Table caption={t('materials.caption')} columns={columns} rows={rows} rowKey={(m) => m.id} emptyText="" />
          )
        }
      </QueryState>
      <Muted>{t('materials.visibility')}</Muted>
      {uploadOpen && <UploadDialog onClose={() => setUploadOpen(false)} onDone={refresh} />}
    </ResourceFrame>
  );
}

function UploadDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [classIds, setClassIds] = useState<string[]>([]);
  const [unit, setUnit] = useState<SelectedUnit | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      const rec = await uploadFile(file!, 'teacher_material');
      return materials.create({ file_id: rec.id, title: title.trim() || file!.name, unit_id: unit!.tocItemId, class_ids: classIds });
    },
    onSuccess: () => {
      toast.success(t('materials.saved'));
      onDone();
      onClose();
    },
    onError: (err) => setError(err instanceof ApiError && err.status === 413 ? t('materials.quotaFull') : messageForError(err, t('errors.generic'))),
  });

  function onSave() {
    if (!file) return setError(t('materials.fileRequired'));
    if (!classIds.length) return setError(t('materials.classesRequired'));
    if (!unit) return setError(t('materials.unitRequired'));
    setError(null);
    save.mutate();
  }

  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={t('materials.uploadTitle')}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button onClick={onSave} loading={save.isPending}>
            {t('materials.save')}
          </Button>
        </>
      }
    >
      <Stack gap={4}>
        <FileDrop
          label={file ? t('materials.fileChosen', { name: file.name }) : t('materials.drop')}
          hint={t('materials.dropHint')}
          accept=".pptx,.docx,.pdf"
          maxBytes={MAX_BYTES}
          onFiles={([f]) => {
            if (!f) return;
            setFile(f);
            if (!title) setTitle(f.name.replace(/\.[^.]+$/, ''));
          }}
          onReject={(m) => toast.error(m)}
        />
        <TextField label={t('materials.materialTitle')} value={title} onChange={(e) => setTitle(e.target.value)} />
        <fieldset style={{ border: 0, margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
          <legend style={{ fontFamily: 'var(--font-heading)', fontWeight: 700, fontSize: 'var(--text-label)', marginBottom: 'var(--space-2)' }}>{t('materials.classes')}</legend>
          {classes.data?.length === 0 && <Muted>{t('home.teacher.noClasses')}</Muted>}
          {classes.data?.map((c) => (
            <Checkbox
              key={c.id}
              label={t('assign.classOption', { grade: t(gradeKey(c.grade)), group: c.group_name, subject: c.subject })}
              checked={classIds.includes(c.id)}
              onChange={(e) => setClassIds((ids) => (e.target.checked ? [...ids, c.id] : ids.filter((x) => x !== c.id)))}
            />
          ))}
        </fieldset>
        {classIds[0] && <CurriculumPicker classId={classIds[0]} value={unit} onChange={setUnit} />}
        <FormError>{error}</FormError>
      </Stack>
    </Dialog>
  );
}
