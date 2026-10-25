import type { ReactNode } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { useAuth } from '@/auth';
import { useFeature } from '@/flags';
import { useI18n } from '@/i18n';
import { MVP_MODE } from '@/lib/env';
import { Button, Logo } from '@/ui';
import bell from '@/assets/teacher/bell.svg';
import avatar from '@/assets/teacher/avatar.svg';
import chevron from '@/assets/teacher/chevron.svg';
import s from '@/features/teacher/dashboard.module.css';
import w from '@/features/teacher/workspace.module.css';

/** The teacher workspace header (Sean's TeacherLayout) with the admin destinations. */
export function AdminLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { t, locale } = useI18n();
  const es = locale === 'es';
  const insights = useFeature('learning_insights');
  const staff = Boolean((user as { isPlatformStaff?: boolean } | null)?.isPlatformStaff);
  const initials = `${user?.nombre.charAt(0) ?? ''}${user?.apellido.charAt(0) ?? ''}`;
  return <div className={s.shell}>
    <div className={s.decorations} aria-hidden="true">
      <span className={s.decorationMint} />
      <span className={s.decorationYellow} />
    </div>
    <a href="#main-content" className={s.skip}>{es ? 'Ir al contenido' : 'Skip to content'}</a>
    <header className={s.header}>
      <Link to="/admin" aria-label={`ArcadIA · ${t('nav.home')}`}><Logo /></Link>
      <nav className={s.navigation} aria-label={es ? 'Navegación de administración' : 'Admin navigation'}>
        <NavLink to="/admin" end>{t('nav.home')}</NavLink>
        <NavLink to="/admin/clases">{t('nav.classes')}</NavLink>
        <NavLink to="/admin/usuarios">{t('nav.users')}</NavLink>
        <NavLink to="/admin/analitica">{t('nav.analytics')}</NavLink>
        <NavLink to="/admin/limites">{t('nav.caps')}</NavLink>
        {!MVP_MODE && <NavLink to="/admin/libros">{t('nav.books')}</NavLink>}
      </nav>
      <Link to="/admin/analitica" aria-label={t('nav.analytics')} className={s.bell}><img src={bell} alt="" /></Link>
      <details className={s.account}>
        <summary>
          <span className="sr-only">{es ? 'Opciones de cuenta' : 'Account options'}</span>
          <span className={s.avatar}><img src={avatar} alt="" /><span>{initials}</span></span>
          <span className={s.identity}><strong>{user?.nombre}</strong><small>{es ? 'Administración' : 'Admin'}</small></span>
          <img src={chevron} alt="" />
        </summary>
        <div className={s.accountMenu}>
          {insights.state !== 'off' && <Link to="/admin/aprendizaje">{t('nav.insights')}</Link>}
          {staff && !MVP_MODE && <Link to="/admin/libros/revision">{t('nav.bookReview')}</Link>}
          <Link to="/admin/cuenta">{es ? 'Mi cuenta' : 'My account'}</Link>
          <Button variant="ghost" size="sm" onClick={logout}>{es ? 'Cerrar sesión' : 'Sign out'}</Button>
        </div>
      </details>
    </header>
    <main id="main-content" tabIndex={-1}>{children}</main>
  </div>;
}

/** Admin pages other than the home dashboard: same padding as the teacher workspace, so TeacherFrame fits. */
export function AdminWorkspace() {
  return <AdminLayout><div className={w.workspaceFull}><div className={w.content}><Outlet /></div></div></AdminLayout>;
}
