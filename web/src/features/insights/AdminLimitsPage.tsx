import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminClass, PromptLimit } from '@/api';
import { admin, messageForError } from '@/api';
import { gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { Button, EmptyState, QueryState, Switch, Table, TextField, useToast } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import styles from './insights.module.css';

/** Administrative controls for the per-student daily AI quota for each class. */
export function AdminLimitsPage() {
  const { t } = useI18n();
  const classes = useQuery({ queryKey: ['admin', 'classes'], queryFn: () => admin.classes() });
  const limits = useQuery({ queryKey: ['admin', 'limits'], queryFn: () => admin.limits() });

  return (
    <TeacherFrame surface title={t('caps.title')} subtitle={t('caps.subtitle')}>
      <QueryState query={classes}>
        {(rows) => {
          const groups = [...new Map(rows.filter((row) => row.is_active).map((row) => [`${row.grade}-${row.group_name}`, row])).values()];
          if (groups.length === 0) return <EmptyState title={t('caps.noClasses')} text={t('caps.classLimitsCaption')} />;
          return (
            <QueryState query={limits}>
              {(lims) => {
                const columns: Column<AdminClass>[] = [
                  { key: 'class', header: t('caps.class'), render: (row) => <strong>{`${t(gradeKey(row.grade))} · ${row.group_name}`}</strong> },
                  {
                    key: 'limit',
                    header: `${t('caps.dailyCap')} / ${t('caps.buscaCap')}`,
                    render: (row) => <LimitRow key={`${row.grade}-${row.group_name}`} row={row} current={lims.find((limit) => limit.grade === row.grade && limit.group_name === row.group_name)} />,
                  },
                ];
                return <Table caption={t('caps.classLimitsCaption')} columns={columns} rows={groups} rowKey={(row) => `${row.grade}-${row.group_name}`} emptyText={t('caps.noClasses')} />;
              }}
            </QueryState>
          );
        }}
      </QueryState>
    </TeacherFrame>
  );
}

function LimitRow({ row, current }: { row: AdminClass; current?: PromptLimit }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [daily, setDaily] = useState(String(current?.daily_limit ?? 30));
  const [busca, setBusca] = useState(String(current?.busca_daily_limit ?? 10));
  const [enabled, setEnabled] = useState(current ? !!current.is_enabled : true);
  const label = `${t(gradeKey(row.grade))} ${row.group_name}`;

  const save = useMutation({
    mutationFn: () => admin.setLimits({ grade: row.grade, groupName: row.group_name, dailyLimit: Number(daily), buscaDailyLimit: Number(busca), isEnabled: enabled }),
    onSuccess: () => {
      toast.success(t('caps.saved'));
      void qc.invalidateQueries({ queryKey: ['admin', 'limits'] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  return (
    <div className={styles.filters}>
      <div className={styles.limitInput}>
        <TextField label={`${t('caps.dailyCap')} (${label})`} type="number" min={1} max={200} value={daily} onChange={(event) => setDaily(event.target.value)} />
      </div>
      <div className={styles.limitInput}>
        <TextField label={`${t('caps.buscaCap')} (${label})`} type="number" min={1} max={200} value={busca} onChange={(event) => setBusca(event.target.value)} />
      </div>
      <Switch label={t('caps.enabled')} checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
      <Button size="sm" onClick={() => save.mutate()} loading={save.isPending} aria-label={`${t('caps.save')} ${label}`}>
        {t('caps.save')}
      </Button>
    </div>
  );
}
