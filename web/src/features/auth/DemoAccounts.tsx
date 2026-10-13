import { useI18n } from '@/i18n';
import { Button, Stack } from '@/ui';

const ACCOUNTS = [
  { role: 'teacher', email: 'docente@demo.mx' },
  { role: 'student', email: 'estudiante@demo.mx' },
  { role: 'admin', email: 'admin@demo.mx' },
] as const;

/** Demo Day builds only: one click fills the login form with a demo account. */
export function DemoAccounts({ onPick }: { onPick: (email: string, password: string) => void }) {
  const { t } = useI18n();
  // Checked inline (not via DEMO_MODE) so other builds drop this code and its mock import.
  if (import.meta.env.PUBLIC_DEMO !== '1') return null;

  async function pick(email: string) {
    const { DEMO_PASSWORD } = await import('@/mocks/data');
    onPick(email, DEMO_PASSWORD);
  }

  return (
    <Stack gap={2}>
      <strong>{t('demo.accounts')}</strong>
      {ACCOUNTS.map((a) => (
        <Button key={a.email} variant="secondary" block onClick={() => void pick(a.email)}>
          {t('demo.use', { role: t(`demo.${a.role}`) })}
        </Button>
      ))}
    </Stack>
  );
}
