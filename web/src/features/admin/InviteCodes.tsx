import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
import type { InviteCode } from '@/api';
import { admin, messageForError } from '@/api';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import { nowSeconds } from '@/lib/time';
import type { Column } from '@/ui';
import { Badge, Button, Dialog, FormError, Muted, QueryState, Select, Stack, Table, TextField, useToast } from '@/ui';
import styles from './admin.module.css';
import { GRADES } from './grades';

/** Invite codes that students and teachers redeem on /registro. */
export function InviteCodes() {
  const { t, locale } = useI18n();
  const codes = useQuery({ queryKey: ['admin', 'invites'], queryFn: () => admin.inviteCodes() });
  const now = nowSeconds();

  const columns: Column<InviteCode>[] = [
    { key: 'code', header: t('invites.colCode'), render: (c) => <code>{c.code}</code> },
    {
      key: 'for',
      header: t('invites.colFor'),
      render: (c) => (c.role === 'docente' ? t('invites.forTeacher') : t('invites.forStudent', { grade: c.grade ? t(gradeKey(c.grade)) : '', group: c.group_name ?? '' })),
    },
    {
      key: 'status',
      header: t('invites.colStatus'),
      render: (c) =>
        c.used_by ? (
          <Badge>{t('invites.used', { name: c.used_by })}</Badge>
        ) : c.expires_at < now ? (
          <Badge tone="danger">{t('invites.expired')}</Badge>
        ) : (
          <Badge tone="success">{t('invites.available')}</Badge>
        ),
    },
    { key: 'expires', header: t('invites.colExpires'), render: (c) => formatDate(c.expires_at, locale) },
  ];

  return (
    <QueryState query={codes}>
      {(rows) => <Table caption={t('invites.caption')} columns={columns} rows={rows} rowKey={(c) => c.code} emptyText={t('users.empty')} />}
    </QueryState>
  );
}

export function GenerateCodesDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState({ role: 'estudiante', grade: '7', group: 'A', count: '10', days: '30' });
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const generate = useMutation({
    mutationFn: () =>
      admin.createInviteCodes({
        role: form.role,
        count: Number(form.count),
        daysValid: Number(form.days),
        ...(form.role === 'estudiante' ? { grade: Number(form.grade), group_name: form.group.trim().toUpperCase() } : {}),
      }),
    onSuccess: (r) => {
      setCodes(r.codes);
      toast.success(t('invites.generated', { n: r.codes.length }));
      void qc.invalidateQueries({ queryKey: ['admin', 'invites'] });
    },
    onError: (err) => setError(messageForError(err, t('errors.generic'))),
  });

  const allText = useMemo(() => (codes ?? []).join('\n'), [codes]);

  function onGenerate() {
    const n = Number(form.count);
    if (!Number.isInteger(n) || n < 1 || n > 50) return setError(t('invites.countInvalid'));
    setError(null);
    generate.mutate();
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t('invites.copied'));
    } catch {
      toast.error(t('errors.generic'));
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('invites.generateTitle')}
      actions={
        codes ? (
          <>
            <Button variant="secondary" icon={<Copy size={16} />} onClick={() => copy(allText)}>
              {t('invites.copyAll')}
            </Button>
            <Button onClick={onClose}>{t('ui.close')}</Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              {t('ui.cancel')}
            </Button>
            <Button onClick={onGenerate} loading={generate.isPending}>
              {t('invites.generate')}
            </Button>
          </>
        )
      }
    >
      {codes ? (
        <Stack gap={2}>
          <strong>{t('invites.newCodes')}</strong>
          <ul className={styles.codes}>
            {codes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </Stack>
      ) : (
        <div className={styles.form}>
          <Select
            className={styles.full}
            label={t('users.role')}
            value={form.role}
            onChange={set('role')}
            options={[
              { value: 'estudiante', label: t('users.roleEstudiante') },
              { value: 'docente', label: t('users.roleDocente') },
            ]}
          />
          {form.role === 'estudiante' && (
            <>
              <Select label={t('users.grade')} value={form.grade} onChange={set('grade')} options={GRADES.map((g) => ({ value: String(g), label: t(gradeKey(g)) }))} />
              <TextField label={t('users.group')} value={form.group} onChange={set('group')} maxLength={3} />
            </>
          )}
          <TextField label={t('invites.count')} type="number" min={1} max={50} value={form.count} onChange={set('count')} />
          <TextField label={t('invites.daysValid')} type="number" min={1} max={365} value={form.days} onChange={set('days')} />
          <FormError className={styles.full}>{error}</FormError>
          <Muted className={styles.full}>{t('auth.register.subtitle')}</Muted>
        </div>
      )}
    </Dialog>
  );
}
