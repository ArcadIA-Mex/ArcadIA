import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus } from 'lucide-react';
import type { AdminUser } from '@/api';
import { admin, messageForError } from '@/api';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { Badge, Button, QueryState, Stack, Table, Tabs, TextField, useConfirm, useToast } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import styles from './admin.module.css';
import { GenerateCodesDialog, InviteCodes } from './InviteCodes';
import { CreateUserDialog, ResetPasswordDialog } from './UserDialogs';

type Tab = 'docente' | 'estudiante' | 'codes';

export function UsersPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('docente');
  const [creating, setCreating] = useState(false);
  const [generating, setGenerating] = useState(false);

  return (
    <TeacherFrame
      surface
      title={t('users.title')}
      subtitle={t('users.subtitle')}
      actions={
        tab === 'codes' ? (
          <Button icon={<KeyRound size={16} />} onClick={() => setGenerating(true)}>
            {t('invites.generate')}
          </Button>
        ) : (
          <Button icon={<Plus size={16} />} onClick={() => setCreating(true)}>
            {t('users.create')}
          </Button>
        )
      }
    >
      <Tabs
        label={t('users.title')}
        value={tab}
        onChange={setTab}
        tabs={(['docente', 'estudiante', 'codes'] as const).map((v) => ({ value: v, label: t(`users.tabs.${v}`) }))}
      />
      {tab === 'codes' ? <InviteCodes /> : <UserList role={tab} />}
      {creating && <CreateUserDialog defaultRole={tab === 'estudiante' ? 'estudiante' : 'docente'} onClose={() => setCreating(false)} />}
      {generating && <GenerateCodesDialog onClose={() => setGenerating(false)} />}
    </TeacherFrame>
  );
}

function UserList({ role }: { role: 'docente' | 'estudiante' }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [resetting, setResetting] = useState<AdminUser | null>(null);
  const users = useQuery({ queryKey: ['admin', 'users'], queryFn: () => admin.users() });

  const toggle = useMutation({
    mutationFn: (u: AdminUser) => admin.updateUser(u.id, { is_active: !u.is_active }),
    onSuccess: () => {
      toast.success(t('users.toggled'));
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  async function onToggle(u: AdminUser) {
    if (u.is_active) {
      const ok = await confirm({
        title: t('users.deactivateTitle', { name: `${u.nombre} ${u.apellido}` }),
        message: t('users.deactivateBody'),
        confirmLabel: t('users.deactivate'),
        destructive: true,
      });
      if (!ok) return;
    }
    toggle.mutate(u);
  }

  const columns: Column<AdminUser>[] = [
    {
      key: 'name',
      header: t('users.colName'),
      render: (u) => (
        <span className={styles.nameCell}>
          <strong>
            {u.nombre} {u.apellido}
          </strong>
          <span className={styles.sub}>{u.email}</span>
        </span>
      ),
    },
    ...(role === 'estudiante'
      ? [{ key: 'group', header: t('users.colGroup'), render: (u: AdminUser) => (u.grade ? `${t(gradeKey(u.grade))} · ${u.group_name ?? ''}` : '—') }]
      : []),
    {
      key: 'status',
      header: t('users.colStatus'),
      render: (u) => <Badge tone={u.is_active ? 'success' : 'neutral'}>{u.is_active ? t('users.active') : t('users.inactive')}</Badge>,
    },
    { key: 'last', header: t('users.colLastLogin'), render: (u) => (u.last_login ? formatDate(u.last_login, locale) : t('users.never')) },
    {
      key: 'actions',
      header: '',
      render: (u) => {
        const name = `${u.nombre} ${u.apellido}`;
        return (
          <div className={styles.rowActions}>
            <Button variant="ghost" size="sm" loading={toggle.isPending && toggle.variables?.id === u.id} disabled={toggle.isPending} onClick={() => onToggle(u)} aria-label={`${u.is_active ? t('users.deactivate') : t('users.activate')} ${name}`}>
              {u.is_active ? t('users.deactivate') : t('users.activate')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setResetting(u)} aria-label={t('resetPassword.actionFor', { name })}>
              {t('resetPassword.action')}
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <QueryState query={users}>
      {(all) => {
        const needle = q.trim().toLowerCase();
        const rows = all.filter((u) => u.role === role && (!needle || `${u.nombre} ${u.apellido} ${u.email}`.toLowerCase().includes(needle)));
        return (
          <Stack gap={4}>
            <div className={styles.search}>
              <TextField label={t('users.search')} type="search" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <Table caption={t('users.caption')} columns={columns} rows={rows} rowKey={(u) => u.id} emptyText={t('users.empty')} />
            {resetting && <ResetPasswordDialog user={resetting} onClose={() => setResetting(null)} />}
          </Stack>
        );
      }}
    </QueryState>
  );
}
