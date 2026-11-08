import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { CurriculumNode } from '@/api';
import { teacher } from '@/api';
import { useI18n } from '@/i18n';
import { cx, Muted, QueryState, Skeleton, TextField } from '@/ui';
import styles from './assignments.module.css';

export interface SelectedUnit {
  tocItemId: string;
  title: string;
}

/** Pick the curriculum unit a generation is anchored to (grounds the AI in that part of the book). */
export function CurriculumPicker({
  classId,
  value,
  onChange,
  hint,
}: {
  classId: string;
  value: SelectedUnit | null;
  onChange: (unit: SelectedUnit | null) => void;
  /** What choosing a unit does; defaults to the assessment wording. */
  hint?: string;
}) {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const curriculum = useQuery({ queryKey: ['teacher', 'curriculum', classId], queryFn: () => teacher.curriculum(classId) });

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = (n: CurriculumNode) => !q || n.title.toLowerCase().includes(q);
    return (curriculum.data?.books ?? []).flatMap((book) =>
      book.disciplines.map((d) => ({
        name: d.name ?? book.title,
        items: d.units.flatMap((u) => [u, ...u.children]).filter(matches),
      })),
    );
  }, [curriculum.data, search]);

  const item = (n: CurriculumNode) => (
    <li key={n.id}>
      <button
        type="button"
        className={cx(styles.treeItem, n.depth >= 2 && styles.depth2)}
        aria-pressed={value?.tocItemId === n.id}
        onClick={() => onChange(value?.tocItemId === n.id ? null : { tocItemId: n.id, title: n.title })}
      >
        <span>{n.title}</span>
        {n.pageStart !== null && (
          <span className={styles.meta}>{t('assign.unitPages', { start: n.pageStart, end: n.pageEnd ?? n.pageStart })}</span>
        )}
      </button>
    </li>
  );

  return (
    <div className={styles.picker}>
      <p className={styles.stepTitle}>{t('assign.unit')}</p>
      <Muted>{value ? value.title : t('assign.unitNone')} · {hint ?? t('assign.unitHint')}</Muted>
      <QueryState query={curriculum} skeleton={<Skeleton height={200} />}>
        {(data) =>
          data.books.length === 0 ? (
            <Muted>{t('assign.unitEmpty')}</Muted>
          ) : (
            <>
              <TextField label={t('assign.unitSearch')} type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
              <ul className={styles.tree} aria-label={t('assign.unit')}>
                {groups.map((g) => (
                  <li key={g.name}>
                    <p className={styles.treeGroup}>{g.name}</p>
                    <ul className={styles.questions}>{g.items.map(item)}</ul>
                  </li>
                ))}
              </ul>
            </>
          )
        }
      </QueryState>
    </div>
  );
}
