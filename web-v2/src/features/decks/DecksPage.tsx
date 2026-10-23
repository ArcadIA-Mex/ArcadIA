import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles, Trash2 } from 'lucide-react';
import { messageForError, teacher } from '@/api';
import type { SlideDeck } from '@/api/proposed';
import { decks, materials } from '@/api/proposed';
import type { SelectedUnit } from '@/features/assignments/CurriculumPicker';
import { CurriculumPicker } from '@/features/assignments/CurriculumPicker';
import { ClassFilter } from '@/features/insights/ClassFilter';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { Button, Card, CardHeader, EmptyState, FormError, Muted, QueryState, Select, Stack, Table, TextField, useConfirm, useToast } from '@/ui';
import { ResourceFrame } from '@/features/teacher/ResourceFrame';
import styles from './decks.module.css';

const TEXTBOOK = 'textbook';

/** TCH-07: generate a slide deck from one of the teacher's files (or the class textbook). */
export function DecksPage() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const files = useQuery({ queryKey: ['teacher', 'materials', ''], queryFn: () => materials.list() });
  const list = useQuery({ queryKey: ['teacher', 'decks'], queryFn: () => decks.list() });
  const [classId, setClassId] = useState('');
  const [unit, setUnit] = useState<SelectedUnit | null>(null);
  const [source, setSource] = useState<string>('');
  const [count, setCount] = useState('8');
  const [error, setError] = useState<string | null>(null);
  const activeId = classId || classes.data?.[0]?.id || '';

  // The teacher's ready files for this class, the ones tagged to the chosen unit first.
  const ready = (files.data ?? [])
    .filter((m) => m.status === 'ready' && m.class_ids.includes(activeId))
    .sort((a, b) => Number(b.unit_id === unit?.tocItemId) - Number(a.unit_id === unit?.tocItemId));
  const activeSource = source || ready[0]?.id || TEXTBOOK;

  const generate = useMutation({
    mutationFn: () =>
      decks.generate({ classId: activeId, unitId: unit!.tocItemId, materialId: activeSource === TEXTBOOK ? null : activeSource, slideCount: Number(count) }),
    onSuccess: (deck) => {
      void qc.invalidateQueries({ queryKey: ['teacher', 'decks'] });
      navigate(`/docente/presentaciones/${deck.id}`);
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const remove = useMutation({
    mutationFn: (id: string) => decks.remove(id),
    onSuccess: () => {
      toast.success(t('decks.deleted'));
      void qc.invalidateQueries({ queryKey: ['teacher', 'decks'] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  function onGenerate() {
    const n = Number(count);
    if (!unit) return setError(t('decks.unitRequired'));
    if (!Number.isInteger(n) || n < 5 || n > 15) return setError(t('decks.countInvalid'));
    setError(null);
    generate.mutate();
  }

  const columns: Column<SlideDeck>[] = [
    {
      key: 'deck',
      header: t('decks.colDeck'),
      render: (d) => (
        <Link to={`/docente/presentaciones/${d.id}`}>
          <strong>{d.title}</strong>
        </Link>
      ),
    },
    { key: 'class', header: t('decks.colClass'), render: (d) => `${t(gradeKey(d.grade))} · ${d.subject}` },
    { key: 'source', header: t('decks.colSource'), render: (d) => d.source_title },
    { key: 'slides', header: t('decks.colSlides'), numeric: true, render: (d) => d.slides.length },
    { key: 'updated', header: t('decks.colUpdated'), render: (d) => formatDate(d.updated_at, locale) },
    {
      key: 'delete',
      header: '',
      render: (d) => (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`${t('decks.delete')} ${d.title}`}
          onClick={async () => {
            if (await confirm({ title: t('decks.deleteTitle', { title: d.title }), message: t('decks.deleteBody'), confirmLabel: t('decks.delete'), destructive: true })) {
              remove.mutate(d.id);
            }
          }}
        >
          <Trash2 size={16} />
        </Button>
      ),
    },
  ];

  return (
    <ResourceFrame title={t('decks.title')} subtitle={t('decks.subtitle')} current={t('decks.title')}>
      <Card>
        <CardHeader title={t('decks.newTitle')} />
        <Stack gap={5}>
          <div className={styles.form}>
            <ClassFilter
              classes={classes.data ?? []}
              value={activeId}
              onChange={(v) => {
                setClassId(v);
                setUnit(null);
                setSource('');
              }}
              label={t('decks.class')}
            />
            <Select
              label={t('decks.source')}
              value={activeSource}
              onChange={(e) => setSource(e.target.value)}
              options={[...ready.map((m) => ({ value: m.id, label: `${m.title} · ${m.unit_name}` })), { value: TEXTBOOK, label: t('decks.sourceTextbook') }]}
            />
            <TextField label={t('decks.slideCount')} hint={t('decks.slideCountHint')} type="number" min={5} max={15} value={count} onChange={(e) => setCount(e.target.value)} />
          </div>
          <Muted>{ready.length ? t('decks.sourceHint') : t('decks.noMaterials')}</Muted>
          {activeId && <CurriculumPicker classId={activeId} value={unit} onChange={setUnit} />}
          <FormError>{error}</FormError>
          <div>
            <Button icon={<Sparkles size={16} />} onClick={onGenerate} loading={generate.isPending} disabled={!list.isSuccess || !classes.isSuccess || !activeId}>
              {generate.isPending ? t('decks.generating') : t('decks.generate')}
            </Button>
          </div>
        </Stack>
      </Card>
      <QueryState optionalService query={list}>
        {(rows) => (rows.length === 0 ? <EmptyState title={t('decks.empty')} text={t('decks.emptyText')} /> : <Table caption={t('decks.listCaption')} columns={columns} rows={rows} rowKey={(d) => d.id} emptyText="" />)}
      </QueryState>
    </ResourceFrame>
  );
}
