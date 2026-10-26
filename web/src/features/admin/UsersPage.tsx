import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, KeyRound, Plus, Upload } from 'lucide-react';
import type { AdminUser } from '@/api';
import { admin, messageForError } from '@/api';
import { MVP_MODE } from '@/lib/env';
import type { AdminUserConsentExtras, ConsentStatus } from '@/api/proposed';
import { consent } from '@/api/proposed';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import type { Tone } from '@/ui';
import { Badge, Button, buttonClass, Muted, QueryState, Row, Stack, Table, Tabs, TextField, useConfirm, useToast } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import styles from './admin.module.css';
import { GenerateCodesDialog, InviteCodes } from './InviteCodes';
import { RosterImportDialog } from './RosterImportDialog';
import { ConsentDialog, CreateUserDialog, ResetPasswordDialog } from './UserDialogs';

type UserRow = AdminUser & AdminUserConsentExtras;

const CONSENT_TONE: Record<ConsentStatus, Tone> = { pending: 'warning', granted: 'success', revoked: 'danger' };

type Tab = 'docente' | 'estudiante' | 'codes';

export function UsersPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('docente');
  const [creating, setCreating] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [importing, setImporting] = useState(false);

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
          <Row gap={3}>
            {!MVP_MODE && (
              <Button variant="secondary" icon={<Upload size={16} />} onClick={() => setImporting(true)}>
                {t('roster.open')}
              </Button>
            )}
            <Button icon={<Plus size={16} />} onClick={() => setCreating(true)}>
              {t('users.create')}
            </Button>
          </Row>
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
      {importing && <RosterImportDialog onClose={() => setImporting(false)} />}
    </TeacherFrame>
  );
}

function UserList({ role }: { role: 'docente' | 'estudiante' }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [resetting, setResetting] = useState<UserRow | null>(null);
  const [granting, setGranting] = useState<UserRow | null>(null);
  const users = useQuery({ queryKey: ['admin', 'users'], queryFn: () => admin.users() as Promise<UserRow[]> });

  const toggle = useMutation({
    mutationFn: (u: AdminUser) => admin.updateUser(u.id, { is_active: !u.is_active }),
    onSuccess: () => {
      toast.success(t('users.toggled'));
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const revoke = useMutation({
    mutationFn: (u: UserRow) => consent.set(u.id, { status: 'revoked' }),
    onSuccess: () => {
      toast.success(t('consent.revoked'));
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  async function onRevoke(u: UserRow) {
    const ok = await confirm({
      title: t('consent.revokeTitle', { name: `${u.nombre} ${u.apellido}` }),
      message: t('consent.revokeBody'),
      confirmLabel: t('consent.revoke'),
      destructive: true,
    });
    if (ok) revoke.mutate(u);
  }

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

  const columns: Column<UserRow>[] = [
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
    ...(role === 'estudiante' && !MVP_MODE
      ? [
          {
            key: 'consent',
            header: t('consent.col'),
            render: (u: UserRow) => {
              const status = u.consent_status ?? 'pending';
              return <Badge tone={CONSENT_TONE[status]}>{t(`consent.status.${status}`)}</Badge>;
            },
          },
        ]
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
            <Button variant="ghost" size="sm" onClick={() => onToggle(u)} aria-label={`${u.is_active ? t('users.deactivate') : t('users.activate')} ${name}`}>
              {u.is_active ? t('users.deactivate') : t('users.activate')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setResetting(u)} aria-label={t('resetPassword.actionFor', { name })}>
              {t('resetPassword.action')}
            </Button>
            {!MVP_MODE &&
              role === 'estudiante' &&
              (u.consent_status === 'granted' ? (
                <Button variant="ghost" size="sm" onClick={() => onRevoke(u)} aria-label={t('consent.revokeFor', { name })}>
                  {t('consent.revoke')}
                </Button>
              ) : (
                <Button variant="ghost" size="sm" onClick={() => setGranting(u)} aria-label={t('consent.markGrantedFor', { name })}>
                  {t('consent.markGranted')}
                </Button>
              ))}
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
        const pendingConsent = role === 'estudiante' ? all.filter((u) => u.role === 'estudiante' && (u.consent_status ?? 'pending') !== 'granted').length : 0;
        return (
          <Stack gap={4}>
            <div className={styles.search}>
              <TextField label={t('users.search')} type="search" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            {!MVP_MODE && role === 'estudiante' && (
              <div className={styles.consentBar}>
                <Muted>{t('consent.pendingCount', { n: pendingConsent })}</Muted>
                <Link to="/admin/consentimiento" className={buttonClass('secondary', { size: 'sm' })}>
                  <FileText size={16} aria-hidden /> {t('consent.formLink')}
                </Link>
              </div>
            )}
            <Table caption={t('users.caption')} columns={columns} rows={rows} rowKey={(u) => u.id} emptyText={t('users.empty')} />
            {resetting && <ResetPasswordDialog user={resetting} onClose={() => setResetting(null)} />}
            {granting && <ConsentDialog user={granting} onClose={() => setGranting(null)} />}
          </Stack>
        );
      }}
    </QueryState>
  );
}
