import type { ReactNode } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router';
import { useI18n } from '@/i18n';
import { CenteredSpinner } from '@/ui';
import { useAuth } from './AuthProvider';
import type { Role } from './roles';
import { roleHome, safeNext } from './roles';

/** Gate for a role area: logged-out users go to login, other roles go to their own home. */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  const { t } = useI18n();

  if (isLoading) return <CenteredSpinner label={t('ui.loading')} />;
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/ingresar?next=${next}`} replace />;
  }
  if (user.role !== role) return <Navigate to={roleHome(user.role)} replace />;
  return <>{children}</>;
}

/** For login/registration: a session goes to `?next=` (same role only) or its home. */
export function RedirectIfAuthed({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const [params] = useSearchParams();
  const { t } = useI18n();
  if (isLoading) return <CenteredSpinner label={t('ui.loading')} />;
  if (user) return <Navigate to={safeNext(params.get('next'), user.role)} replace />;
  return <>{children}</>;
}
