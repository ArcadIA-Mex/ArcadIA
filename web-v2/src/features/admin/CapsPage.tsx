import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { messageForError } from '@/api';
import type { AiSettings, AiUsageRow, ManagedClass } from '@/api/proposed';
import { aiSettings, classesAdmin } from '@/api/proposed';
import { formatDateTime, gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { Badge, Button, Card, CardHeader, FormError, Grid, Meter, Muted, QueryState, Select, Stack, Table, TextField, useToast } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import styles from './admin.module.css';

/** US-08: school-wide daily prompt cap with per-class overrides, enforced server-side. */
export function CapsPage() {
  const { t } = useI18n();
  const settings = useQuery({ queryKey: ['admin', 'ai-settings'], queryFn: () => aiSettings.get() });
  const classes = useQuery({ queryKey: ['admin', 'classes'], queryFn: () => classesAdmin.list() });

  return (
    <TeacherFrame surface title={t('caps.title')} subtitle={t('caps.subtitle')}>
      <Grid min={360}>
        <QueryState query={settings}>{(s) => <SettingsForm key={s.updated_at ?? 0} settings={s} classes={classes.data ?? []} />}</QueryState>
        <Usage />
      </Grid>
    </TeacherFrame>
  );
}

function SettingsForm({ settings, classes }: { settings: AiSettings; classes: ManagedClass[] }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [daily, setDaily] = useState(String(settings.daily_cap));
  const [busca, setBusca] = useState(String(settings.busca_daily_cap));
  const [overrides, setOverrides] = useState(settings.class_overrides.map((o) => ({ class_id: o.class_id, daily_cap: String(o.daily_cap) })));
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      aiSettings.save({
        daily_cap: Number(daily),
        busca_daily_cap: Number(busca),
        class_overrides: overrides.map((o) => ({ class_id: o.class_id, daily_cap: Number(o.daily_cap) })),
      }),
    onSuccess: () => {
      toast.success(t('caps.saved'));
      void qc.invalidateQueries({ queryKey: ['admin', 'ai-settings'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'ai-usage'] });
    },
    onError: (err) => setError(messageForError(err, t('errors.generic'))),
  });

  const valid = (v: string) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 200;
  const activeClasses = classes.filter((c) => c.is_active);
  const classLabel = (c: ManagedClass) => `${t(gradeKey(c.grade))} · ${c.group_name} · ${c.subject}`;

  function onSave() {
    if (!valid(daily) || !valid(busca) || overrides.some((o) => !valid(o.daily_cap))) return setError(t('caps.invalid'));
    setError(null);
    save.mutate();
  }

  return (
    <Card>
      <CardHeader title={t('caps.settings')} />
      <Stack gap={5}>
        <TextField
          label={t('caps.dailyCap')}
          hint={t('caps.capHint')}
          type="number"
          min={1}
          max={200}
          value={daily}
          onChange={(e) => setDaily(e.target.value)}
        />
        <TextField
          label={t('caps.buscaCap')}
          hint={t('caps.capHint')}
          type="number"
          min={1}
          max={200}
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        <Muted>{t('caps.resets', { time: settings.resets_at_label })}</Muted>

        <Stack gap={3}>
          <h3>{t('caps.overrides')}</h3>
          <Muted>{t('caps.overridesHint')}</Muted>
          <div className={styles.overrides}>
            {overrides.map((o, i) => (
              <div key={i} className={styles.overrideRow}>
                <Select
                  label={t('caps.class')}
                  value={o.class_id}
                  onChange={(e) => setOverrides((list) => list.map((x, j) => (j === i ? { ...x, class_id: e.target.value } : x)))}
                  options={activeClasses.map((c) => ({ value: c.id, label: classLabel(c) }))}
                />
                <TextField
                  label={t('caps.classCap')}
                  type="number"
                  min={1}
                  max={200}
                  value={o.daily_cap}
                  onChange={(e) => setOverrides((list) => list.map((x, j) => (j === i ? { ...x, daily_cap: e.target.value } : x)))}
                />
                <Button variant="ghost" size="sm" aria-label={t('caps.removeOverride')} onClick={() => setOverrides((list) => list.filter((_, j) => j !== i))}>
                  <Trash2 size={16} />
                </Button>
              </div>
            ))}
          </div>
          <div>
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus size={14} />}
              disabled={!activeClasses.length}
              onClick={() => setOverrides((list) => [...list, { class_id: activeClasses[0]!.id, daily_cap: daily }])}
            >
              {t('caps.addOverride')}
            </Button>
          </div>
        </Stack>

        <FormError>{error}</FormError>
        <div>
          <Button onClick={onSave} loading={save.isPending}>
            {t('caps.save')}
          </Button>
        </div>
        {settings.updated_at && settings.updated_by_name && (
          <Muted>{t('caps.lastChange', { name: settings.updated_by_name, date: formatDateTime(settings.updated_at, locale) })}</Muted>
        )}
      </Stack>
    </Card>
  );
}

function Usage() {
  const { t } = useI18n();
  const usage = useQuery({ queryKey: ['admin', 'ai-usage'], queryFn: () => aiSettings.usage(), refetchInterval: 60_000 });
  const columns: Column<AiUsageRow>[] = [
    { key: 'name', header: t('caps.colStudent'), render: (r) => <strong>{`${r.nombre} ${r.apellido}`}</strong> },
    { key: 'group', header: t('caps.colGroup'), render: (r) => `${t(gradeKey(r.grade))} · ${r.group_name}` },
    {
      key: 'usage',
      header: t('caps.colUsage'),
      render: (r) => (
        <span className={styles.usageCell}>
          <Meter value={r.used_today / Math.max(1, r.cap)} label={`${r.nombre} ${r.apellido}`} />
          {r.used_today >= r.cap ? (
            <Badge tone="danger">{t('caps.atCap')}</Badge>
          ) : (
            <span className="tabular">{t('caps.usage', { used: r.used_today, cap: r.cap })}</span>
          )}
        </span>
      ),
    },
  ];
  return (
    <Stack gap={3}>
      <h2>{t('caps.usageTitle')}</h2>
      <QueryState query={usage}>
        {(rows) => <Table caption={t('caps.usageCaption')} columns={columns} rows={rows} rowKey={(r) => r.student_id} emptyText={t('users.empty')} />}
      </QueryState>
    </Stack>
  );
}
