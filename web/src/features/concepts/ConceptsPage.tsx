import type { FormEvent } from 'react';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import type { ClassRow, KeyConcept } from '@/api';
import { messageForError, teacher } from '@/api';
import { gradeKey, useI18n } from '@/i18n';
import { Button, Card, EmptyState, Muted, QueryState, Select, Stack, TextField, useToast } from '@/ui';
import { ResourceFrame } from '@/features/teacher/ResourceFrame';
import styles from '../explore/explore.module.css';

const MAX = 20;

export function ConceptsPage() {
  const { t } = useI18n();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const concepts = useQuery({ queryKey: ['teacher', 'concepts'], queryFn: () => teacher.concepts() });
  const [classId, setClassId] = useState<string | null>(null);

  return (
    <ResourceFrame title={t('concepts.title')} subtitle={t('concepts.subtitle')} current={t('concepts.title')}>
      <QueryState query={classes}>
        {(list) => {
          if (list.length === 0) return <EmptyState title={t('home.teacher.noClasses')} />;
          const cls = list.find((c) => c.id === classId) ?? list[0]!;
          return (
            <Card>
              <Stack gap={5}>
                <Select
                  label={t('concepts.class')}
                  value={cls.id}
                  onChange={(e) => setClassId(e.target.value)}
                  options={list.map((c) => ({ value: c.id, label: t('assign.classOption', { grade: t(gradeKey(c.grade)), group: c.group_name, subject: c.subject }) }))}
                />
                <QueryState query={concepts}>
                  {(all) => <Editor key={cls.id} cls={cls} existing={all.find((k) => k.grade === cls.grade && k.subject === cls.subject && (k.group_name ?? cls.group_name) === cls.group_name)} />}
                </QueryState>
                <Muted>{t('concepts.note')}</Muted>
              </Stack>
            </Card>
          );
        }}
      </QueryState>
    </ResourceFrame>
  );
}

function Editor({ cls, existing }: { cls: ClassRow; existing?: KeyConcept }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [items, setItems] = useState<string[]>(existing?.concepts ?? []);
  const [draft, setDraft] = useState('');

  const save = useMutation({
    mutationFn: () => teacher.setConcepts({ grade: cls.grade, groupName: cls.group_name, subject: cls.subject, concepts: items }),
    onSuccess: () => {
      toast.success(t('concepts.saved'));
      void qc.invalidateQueries({ queryKey: ['teacher', 'concepts'] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  function add(e: FormEvent) {
    e.preventDefault();
    const v = draft.trim();
    if (!v) return;
    if (items.length >= MAX) return toast.error(t('concepts.max'));
    if (!items.some((i) => i.toLowerCase() === v.toLowerCase())) setItems((l) => [...l, v]);
    setDraft('');
  }

  return (
    <Stack gap={4}>
      {items.length === 0 ? (
        <Muted>{t('concepts.empty')}</Muted>
      ) : (
        <ul className={styles.chips}>
          {items.map((c) => (
            <li key={c} className={styles.chip}>
              {c}
              <button type="button" aria-label={t('concepts.remove', { concept: c })} onClick={() => setItems((l) => l.filter((x) => x !== c))}>
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className={styles.addRow} onSubmit={add}>
        <TextField label={t('concepts.add')} placeholder={t('concepts.addPh')} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <Button type="submit" variant="secondary" icon={<Plus size={16} />}>
          {t('concepts.add')}
        </Button>
      </form>
      <div>
        <Button onClick={() => save.mutate()} loading={save.isPending}>
          {t('concepts.save')}
        </Button>
      </div>
    </Stack>
  );
}
