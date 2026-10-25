import type { ReactNode } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router';
import { useI18n } from '@/i18n';
import { Button, CenteredSpinner, ErrorState } from '@/ui';
import { useAuth } from './AuthProvider';
import type { Role } from './roles';
import { roleHome, safeNext } from './roles';

/** Gate for a role area: logged-out users go to login, other roles go to their own home. */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { user, isLoading, error, retry } = useAuth();
  const location = useLocation();
  const { t } = useI18n();

  if (isLoading) return <CenteredSpinner label={t('ui.loading')} />;
  if (error) return <ErrorState title={t('v2.sessionError')} action={<Button onClick={retry}>{t('v2.retry')}</Button>} />;
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/ingresar?next=${next}`} replace />;
  }
  if (user.role !== role) return <Navigate to={roleHome(user.role)} replace />;
  return <>{children}</>;
}

/** For login/registration: a session goes to `?next=` (same role only) or its home. */
export function RedirectIfAuthed({ children }: { children: ReactNode }) {
  const { user, isLoading, error, retry } = useAuth();
  const [params] = useSearchParams();
  const { t } = useI18n();
  if (isLoading) return <CenteredSpinner label={t('ui.loading')} />;
  if (error) return <ErrorState title={t('v2.sessionError')} action={<Button onClick={retry}>{t('v2.retry')}</Button>} />;
  if (user) return <Navigate to={safeNext(params.get('next'), user.role)} replace />;
  return <>{children}</>;
}
