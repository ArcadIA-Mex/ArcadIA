import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ClassRow, PromptLimit } from '@/api';
import { messageForError, teacher } from '@/api';
import { gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { Button, PageHeader, QueryState, Stack, Switch, Table, TextField, useToast } from '@/ui';
import { WithClasses } from './ClassFilter';
import styles from './insights.module.css';

/** Teachers can lower a group's daily limit; the school cap (US-08) is the ceiling. */
export function TeacherLimitsPage() {
  const { t } = useI18n();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const limits = useQuery({ queryKey: ['teacher', 'limits'], queryFn: () => teacher.limits() });

  return (
    <Stack>
      <PageHeader title={t('tlimits.title')} subtitle={t('tlimits.subtitle')} />
      <WithClasses query={classes}>
        {(cls) => (
          <QueryState query={limits}>
            {(lims) => {
              const groups = [...new Map(cls.map((c) => [`${c.grade}-${c.group_name}`, c])).values()];
              const columns: Column<ClassRow>[] = [
                { key: 'group', header: t('tlimits.colClass'), render: (c) => <strong>{`${t(gradeKey(c.grade))} · ${c.group_name}`}</strong> },
                {
                  key: 'edit',
                  header: `${t('tlimits.colDaily')} / ${t('tlimits.colBusca')}`,
                  render: (c) => <LimitRow key={`${c.grade}-${c.group_name}`} cls={c} current={lims.find((l) => l.grade === c.grade && l.group_name === c.group_name)} />,
                },
              ];
              return <Table caption={t('tlimits.caption')} columns={columns} rows={groups} rowKey={(c) => `${c.grade}-${c.group_name}`} emptyText={t('home.teacher.noClasses')} />;
            }}
          </QueryState>
        )}
      </WithClasses>
    </Stack>
  );
}

function LimitRow({ cls, current }: { cls: ClassRow; current?: PromptLimit }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [daily, setDaily] = useState(String(current?.daily_limit ?? 30));
  const [busca, setBusca] = useState(String(current?.busca_daily_limit ?? 10));
  const [enabled, setEnabled] = useState(current ? !!current.is_enabled : true);
  const label = `${t(gradeKey(cls.grade))} ${cls.group_name}`;

  const save = useMutation({
    mutationFn: () => teacher.setLimits({ grade: cls.grade, groupName: cls.group_name, dailyLimit: Number(daily), buscaDailyLimit: Number(busca), isEnabled: enabled }),
    onSuccess: () => {
      toast.success(t('tlimits.saved'));
      void qc.invalidateQueries({ queryKey: ['teacher', 'limits'] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  return (
    <div className={styles.filters}>
      <div className={styles.limitInput}>
        <TextField label={`${t('tlimits.colDaily')} (${label})`} type="number" min={1} value={daily} onChange={(e) => setDaily(e.target.value)} />
      </div>
      <div className={styles.limitInput}>
        <TextField label={`${t('tlimits.colBusca')} (${label})`} type="number" min={1} value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      <Switch label={t('tlimits.enabled')} checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
      <Button size="sm" onClick={() => save.mutate()} loading={save.isPending} aria-label={`${t('tlimits.save')} ${label}`}>
        {t('tlimits.save')}
      </Button>
    </div>
  );
}
