import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Paperclip, Trash2 } from 'lucide-react';
import type { ClassNote } from '@/api';
import { messageForError, teacher } from '@/api';
import { classNoteFiles, files } from '@/api/proposed';
import { FileDrop } from '@/features/files/FileDrop';
import { uploadFile } from '@/features/files/useUpload';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import { formatBytes } from '@/lib/bytes';
import { isoDay } from '@/lib/time';
import { Button, Card, CardHeader, EmptyState, Grid, Muted, PageHeader, QueryState, Row, Select, Stack, TextArea, TextField, useConfirm, useToast } from '@/ui';
import adminStyles from '../admin/admin.module.css';

type NoteFile = ClassNote['files'][number] & { file_id?: string | null };

/** Daily class notes with attachments stored in R2 (ported from Expo's ClassNotesModal). */
export function NotesPage() {
  const { t } = useI18n();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const [classId, setClassId] = useState<string | null>(null);
  const [date, setDate] = useState(isoDay());

  return (
    <Stack>
      <PageHeader title={t('notes.title')} subtitle={t('notes.subtitle')} />
      <QueryState query={classes}>
        {(list) => {
          if (list.length === 0) return <EmptyState title={t('home.teacher.noClasses')} />;
          const cls = list.find((c) => c.id === classId) ?? list[0]!;
          return (
            <>
              <Row gap={4} align="flex-end">
                <Select
                  label={t('notes.class')}
                  value={cls.id}
                  onChange={(e) => setClassId(e.target.value)}
                  options={list.map((c) => ({ value: c.id, label: t('assign.classOption', { grade: t(gradeKey(c.grade)), group: c.group_name, subject: c.subject }) }))}
                />
                <TextField label={t('notes.date')} type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
              </Row>
              <ClassNotes key={`${cls.id}:${date}`} classId={cls.id} date={date} onPickDate={setDate} />
            </>
          );
        }}
      </QueryState>
    </Stack>
  );
}

function ClassNotes({ classId, date, onPickDate }: { classId: string; date: string; onPickDate: (d: string) => void }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const notes = useQuery({ queryKey: ['teacher', 'notes', classId], queryFn: () => teacher.classNotes(classId) });
  const today = notes.data?.find((n) => n.note_date === date);
  const [content, setContent] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [uploading, setUploading] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const value = content ?? today?.content ?? '';

  const save = useMutation({
    mutationFn: (text: string) => teacher.saveClassNote(classId, date, text),
    onSuccess: () => {
      setSaveState('saved');
      void qc.invalidateQueries({ queryKey: ['teacher', 'notes', classId] });
    },
    onError: (err) => {
      setSaveState('idle');
      toast.error(messageForError(err, t('errors.generic')));
    },
  });

  // Autosave one second after the last keystroke.
  useEffect(() => () => window.clearTimeout(timer.current), []);
  function onChange(text: string) {
    setContent(text);
    setSaveState('saving');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => save.mutate(text), 1000);
  }

  async function onFiles([file]: File[]) {
    if (!file) return;
    setUploading(true);
    try {
      const rec = await uploadFile(file, 'class_note');
      await classNoteFiles.attach(classId, date, rec.id);
      toast.success(t('notes.attached'));
      void qc.invalidateQueries({ queryKey: ['teacher', 'notes', classId] });
    } catch (err) {
      toast.error(messageForError(err, t('files.failed')));
    } finally {
      setUploading(false);
    }
  }

  async function download(f: NoteFile) {
    try {
      if (!f.file_id) throw new Error('legacy');
      const { url } = await files.downloadUrl(f.file_id);
      window.open(url, '_blank', 'noopener');
    } catch (err) {
      toast.error(messageForError(err, t('errors.generic')));
    }
  }

  const removeFile = useMutation({
    mutationFn: (id: string) => teacher.deleteClassFile(id),
    onSuccess: () => {
      toast.success(t('notes.removed'));
      void qc.invalidateQueries({ queryKey: ['teacher', 'notes', classId] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const others = (notes.data ?? []).filter((n) => n.note_date !== date && (n.content || n.files.length)).sort((a, b) => b.note_date.localeCompare(a.note_date));

  return (
    <Grid min={340}>
      <Card>
        <CardHeader title={formatDate(new Date(`${date}T12:00:00`), locale, { dateStyle: 'full' })} action={<Muted aria-live="polite">{saveState === 'saving' ? t('notes.saving') : saveState === 'saved' ? t('notes.saved') : ''}</Muted>} />
        <Stack gap={4}>
          <TextArea label={t('notes.content')} placeholder={t('notes.contentPh')} rows={8} value={value} onChange={(e) => onChange(e.target.value)} />
          <Stack gap={2}>
            <h3>{t('notes.attachments')}</h3>
            {today?.files.length ? (
              <ul className={adminStyles.results}>
                {(today.files as NoteFile[]).map((f) => (
                  <li key={f.id}>
                    <span>
                      <Paperclip size={14} aria-hidden /> {f.filename} {f.file_size ? `· ${formatBytes(f.file_size, locale)}` : ''}
                    </span>
                    <Row gap={1}>
                      <Button variant="ghost" size="sm" aria-label={t('notes.download', { file: f.filename })} onClick={() => download(f)}>
                        <Download size={14} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t('notes.remove', { file: f.filename })}
                        onClick={async () => {
                          if (await confirm({ title: t('notes.removeTitle', { file: f.filename }), confirmLabel: t('ui.confirm'), destructive: true })) removeFile.mutate(f.id);
                        }}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </Row>
                  </li>
                ))}
              </ul>
            ) : (
              <Muted>{t('notes.noFiles')}</Muted>
            )}
            <FileDrop
              label={uploading ? t('files.uploading', { pct: '' }) : t('notes.attach')}
              hint={t('notes.attachHint')}
              accept=".pdf,.docx,.pptx,.xlsx,.jpg,.jpeg,.png,.txt"
              maxBytes={10 * 1024 * 1024}
              disabled={uploading}
              onFiles={onFiles}
              onReject={(m) => toast.error(m)}
            />
          </Stack>
        </Stack>
      </Card>
      <Card>
        <CardHeader title={t('notes.history')} />
        {others.length === 0 ? (
          <Muted>{t('notes.historyEmpty')}</Muted>
        ) : (
          <ul className={adminStyles.results}>
            {others.map((n) => (
              <li key={n.id}>
                <button type="button" className={adminStyles.linkButton} onClick={() => onPickDate(n.note_date)}>
                  {formatDate(new Date(`${n.note_date}T12:00:00`), locale)}
                </button>
                <Muted style={{ textAlign: 'right' }}>{n.content.slice(0, 60)}{n.content.length > 60 ? '…' : ''}</Muted>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </Grid>
  );
}
