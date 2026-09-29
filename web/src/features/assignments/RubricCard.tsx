import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { messageForError } from '@/api';
import type { Rubric, RubricCriterion } from '@/api/proposed';
import { rubrics } from '@/api/proposed';
import { FileDrop } from '@/features/files/FileDrop';
import { uploadFile } from '@/features/files/useUpload';
import { useI18n } from '@/i18n';
import { Button, Card, CardHeader, Dialog, FormError, Muted, Row, Stack, Tabs, TextArea, TextField, useConfirm, useToast } from '@/ui';
import styles from './review.module.css';

/** US-02: the assignment's rubric, with upload/parse/confirm editing. */
export function RubricCard({ assignmentId, rubric, maxScore }: { assignmentId: string; rubric: Rubric | null; maxScore: number }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);

  const remove = useMutation({
    mutationFn: () => rubrics.remove(assignmentId),
    onSuccess: () => {
      toast.success(t('rubric.removed'));
      void qc.invalidateQueries({ queryKey: ['review', assignmentId] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  async function onRemove() {
    if (await confirm({ title: t('rubric.removeTitle'), message: t('rubric.removeBody'), confirmLabel: t('rubric.remove'), destructive: true })) {
      remove.mutate();
    }
  }

  return (
    <Card>
      <CardHeader
        title={t('rubric.title')}
        action={
          <Row gap={2}>
            {rubric && (
              <Button variant="ghost" size="sm" onClick={onRemove}>
                {t('rubric.remove')}
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
              {rubric ? t('rubric.edit') : t('rubric.add')}
            </Button>
          </Row>
        }
      />
      {rubric ? (
        <Stack gap={2}>
          {rubric.source_filename && <Muted>{t('rubric.source', { file: rubric.source_filename })}</Muted>}
          <ul className={styles.rubricList}>
            {rubric.criteria.map((c) => (
              <li key={c.id}>
                <span>
                  <strong>{c.name}</strong>
                  {c.description ? ` — ${c.description}` : ''}
                </span>
                <span className="tabular">{c.max_points}</span>
              </li>
            ))}
          </ul>
        </Stack>
      ) : (
        <Stack gap={1}>
          <p>{t('rubric.none')}</p>
          <Muted>{t('rubric.noneText')}</Muted>
        </Stack>
      )}
      {editing && (
        <RubricEditor assignmentId={assignmentId} initial={rubric} maxScore={maxScore} onClose={() => setEditing(false)} />
      )}
    </Card>
  );
}

function RubricEditor({
  assignmentId,
  initial,
  maxScore,
  onClose,
}: {
  assignmentId: string;
  initial: Rubric | null;
  maxScore: number;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [source, setSource] = useState<'file' | 'text'>('file');
  const [text, setText] = useState('');
  const [filename, setFilename] = useState<string | null>(initial?.source_filename ?? null);
  const [criteria, setCriteria] = useState<RubricCriterion[] | null>(initial?.criteria ?? null);
  const [error, setError] = useState<string | null>(null);

  const parse = useMutation({
    mutationFn: async (input: { file: File } | { text: string }) => {
      if ('file' in input) {
        const record = await uploadFile(input.file, 'rubric');
        setFilename(input.file.name);
        return rubrics.parse({ fileId: record.id });
      }
      setFilename(null);
      return rubrics.parse({ text: input.text });
    },
    onSuccess: (r) => setCriteria(r.criteria),
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const save = useMutation({
    mutationFn: (list: RubricCriterion[]) => rubrics.save(assignmentId, list, filename),
    onSuccess: () => {
      toast.success(t('rubric.saved'));
      void qc.invalidateQueries({ queryKey: ['review', assignmentId] });
      onClose();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const total = criteria?.reduce((s, c) => s + (c.max_points || 0), 0) ?? 0;
  const set = (i: number, patch: Partial<RubricCriterion>) =>
    setCriteria((list) => list?.map((c, j) => (j === i ? { ...c, ...patch } : c)) ?? null);

  function onSave() {
    if (!criteria?.length) return;
    if (total !== maxScore) return setError(t('rubric.totalMismatch', { max: maxScore }));
    if (criteria.some((c) => !c.name.trim())) return setError(t('rubric.totalMismatch', { max: maxScore }));
    setError(null);
    save.mutate(criteria.map((c) => ({ ...c, name: c.name.trim() })));
  }

  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={criteria ? t('rubric.confirmTitle') : initial ? t('rubric.edit') : t('rubric.add')}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          {criteria && (
            <Button onClick={onSave} loading={save.isPending}>
              {t('rubric.save')}
            </Button>
          )}
        </>
      }
    >
      {!criteria ? (
        <Stack gap={4}>
          <Tabs
            label={t('rubric.title')}
            value={source}
            onChange={setSource}
            tabs={[
              { value: 'file', label: t('rubric.fromFile') },
              { value: 'text', label: t('rubric.fromText') },
            ]}
          />
          {source === 'file' ? (
            <FileDrop
              label={parse.isPending ? t('rubric.parsing') : t('rubric.fromFile')}
              hint={t('rubric.fileHint')}
              accept=".docx,.pdf"
              maxBytes={10 * 1024 * 1024}
              disabled={parse.isPending}
              onFiles={([file]) => file && parse.mutate({ file })}
              onReject={(m) => toast.error(m)}
            />
          ) : (
            <>
              <TextArea label={t('rubric.textLabel')} hint={t('rubric.textHint')} rows={5} value={text} onChange={(e) => setText(e.target.value)} />
              <div>
                <Button onClick={() => parse.mutate({ text })} loading={parse.isPending} disabled={!text.trim()}>
                  {t('rubric.parse')}
                </Button>
              </div>
            </>
          )}
        </Stack>
      ) : (
        <Stack gap={4}>
          <Muted>{t('rubric.confirmText')}</Muted>
          {criteria.map((c, i) => (
            <div key={c.id} className={styles.editorRow}>
              <TextField label={t('rubric.criterion')} value={c.name} onChange={(e) => set(i, { name: e.target.value })} />
              <TextField label={t('rubric.description')} value={c.description ?? ''} onChange={(e) => set(i, { description: e.target.value })} />
              <TextField
                label={t('rubric.points')}
                type="number"
                min={0}
                value={c.max_points}
                onChange={(e) => set(i, { max_points: Math.max(0, Number(e.target.value) || 0) })}
              />
              <Button
                variant="ghost"
                size="sm"
                aria-label={`${t('rubric.removeCriterion')} ${c.name}`}
                onClick={() => setCriteria((list) => list?.filter((_, j) => j !== i) ?? null)}
              >
                <Trash2 size={16} />
              </Button>
            </div>
          ))}
          <Row justify="space-between">
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus size={16} />}
              onClick={() => setCriteria((list) => [...(list ?? []), { id: `new-${Date.now()}`, name: '', max_points: 0 }])}
            >
              {t('rubric.addCriterion')}
            </Button>
            <span className="tabular" style={{ color: total === maxScore ? 'var(--color-primary-strong)' : 'var(--color-danger)' }}>
              {t('rubric.total', { total, max: maxScore })}
            </span>
          </Row>
          <FormError>{error}</FormError>
        </Stack>
      )}
    </Dialog>
  );
}
