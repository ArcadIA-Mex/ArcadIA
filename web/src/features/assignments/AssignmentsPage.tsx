import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import type { TeacherAssignmentListItem } from '@/api';
import { messageForError, teacher } from '@/api';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import { Badge, Button, buttonClass, EmptyState, QueryState, Table, useConfirm, useToast } from '@/ui';
import styles from './assignments.module.css';

export function AssignmentsPage() {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const list = useQuery({ queryKey: ['teacher', 'assignments'], queryFn: () => teacher.assignments() });

  const remove = useMutation({
    mutationFn: (id: string) => teacher.deletePublishedAssignment(id),
    onSuccess: () => {
      toast.success(t('assign.deleted'));
      void qc.invalidateQueries({ queryKey: ['teacher', 'assignments'] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  async function onDelete(a: TeacherAssignmentListItem) {
    const ok = await confirm({
      title: t('assign.deleteTitle', { title: a.title }),
      message: t('assign.deleteBody'),
      confirmLabel: t('assign.delete'),
      destructive: true,
    });
    if (ok) remove.mutate(a.id);
  }

  const columns: Column<TeacherAssignmentListItem>[] = [
    {
      key: 'title',
      header: t('assign.colTitle'),
      render: (a) => (
        <div className={styles.titleCell}>
          <Link to={`/docente/tareas/${a.id}`} className={styles.titleLink}>
            {a.title}
          </Link>
          <span className={styles.meta}>{a.subject}</span>
        </div>
      ),
    },
    { key: 'class', header: t('assign.colClass'), render: (a) => `${t(gradeKey(a.grade))} · ${a.group_name}` },
    {
      key: 'due',
      header: t('assign.colDue'),
      render: (a) => (a.due_at ? formatDate(a.due_at, locale, { day: 'numeric', month: 'short' }) : t('assign.noDue')),
    },
    { key: 'subs', header: t('assign.colSubmissions'), numeric: true, render: (a) => a.submission_count },
    {
      key: 'pending',
      header: t('assign.colToReview'),
      numeric: true,
      render: (a) => (a.pending_count ? <Badge tone="warning">{a.pending_count}</Badge> : '0'),
    },
    {
      key: 'actions',
      header: '',
      render: (a) => (
        <Button variant="ghost" size="sm" icon={<Trash2 size={16} />} loading={remove.isPending && remove.variables === a.id} disabled={remove.isPending} onClick={() => onDelete(a)} aria-label={`${t('assign.delete')} ${a.title}`}>
          <span className="sr-only">{t('assign.delete')}</span>
        </Button>
      ),
    },
  ];

  return (
    <TeacherFrame surface
      back={{ to: '/docente/actividades/nueva', label: t('assignWizard.parentActivity'), current: t('assign.title') }}
        title={t('assign.title')}
        subtitle={t('assign.subtitle')}
        actions={
          <Link to="/docente/tareas/nueva" className={buttonClass('primary')}>
            <Plus size={16} aria-hidden /> {t('assign.new')}
          </Link>
        }
      >
      <QueryState query={list}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState
              title={t('assign.empty')}
              text={t('assign.emptyText')}
              action={
                <Link to="/docente/tareas/nueva" className={buttonClass('secondary')}>
                  {t('assign.new')}
                </Link>
              }
            />
          ) : (
            <Table caption={t('assign.listCaption')} columns={columns} rows={rows} rowKey={(a) => a.id} emptyText="" />
          )
        }
      </QueryState>
    </TeacherFrame>
  );
}
