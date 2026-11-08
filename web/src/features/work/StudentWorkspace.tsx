import type { ReactNode } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { useAuth } from '@/auth';
import { gradeKey, useI18n } from '@/i18n';
import { Button, Logo } from '@/ui';
import { PrivacyNotice } from '@/features/privacy/PrivacyNotice';
import headerBell from '@/assets/figma/student-subject/header-bell.svg';
import headerAvatar from '@/assets/figma/student-subject/header-avatar.svg';
import headerChevron from '@/assets/figma/student-subject/header-chevron.svg';
import s from './studentDashboard.module.css';
import { StudentFrameSkeleton } from './StudentFrame';

export function StudentWorkspace({ children }: { children?: ReactNode }) {
  const { logout, user } = useAuth();
  const { locale, t } = useI18n();
  const es = locale === 'es';
  const initials = `${user?.nombre?.[0] ?? ''}${user?.apellido?.[0] ?? ''}`.toUpperCase();
  const grade = user?.grade ? t(gradeKey(user.grade)) : '';
  return <div className={s.shell}>
    <div className={s.decorations} aria-hidden="true">
      <span className={s.decorationMint} />
      <span className={s.decorationYellow} />
    </div>
    <a href="#main-content" className={s.skip}>{es ? 'Ir al contenido' : 'Skip to content'}</a>
    <header className={s.header}>
      <Link to="/estudiante" aria-label="ArcadIA" className={s.logoLink}><Logo /></Link>
      <nav className={s.navigation} aria-label={es ? 'Navegación' : 'Navigation'}>
        <NavLink to="/estudiante" end>{es ? 'Inicio' : 'Home'}</NavLink>
        <NavLink to="/estudiante/notas">{es ? 'Mis materias' : 'My subjects'}</NavLink>
        <NavLink to="/estudiante/trabajo">{es ? 'Trabajo' : 'Work'}</NavLink>
        <NavLink to="/estudiante/agentes">{es ? 'IA' : 'AI'}</NavLink>
      </nav>
      <div className={s.headerActions}>
        <button className={s.iconButton} type="button" aria-label={es ? 'Notificaciones' : 'Notifications'}><img src={headerBell} alt="" /></button>
        <details className={s.account}>
          <summary><span className="sr-only">{es ? 'Opciones de cuenta' : 'Account options'}</span><span className={s.avatar}><img src={headerAvatar} alt="" /><span className={s.avatarInitials}>{initials || 'A'}</span></span><span className={s.identity}><strong>{user?.nombre ?? ''}</strong><small>{grade}</small></span><img className={s.accountChevron} src={headerChevron} alt="" /></summary>
          <div className={s.accountMenu}><Link to="/estudiante/perfil">{es ? 'Mi perfil' : 'My profile'}</Link><Link to="/estudiante/cuenta">{es ? 'Ajustes' : 'Settings'}</Link><Button variant="ghost" onClick={logout}>{es ? 'Cerrar sesión' : 'Log out'}</Button></div>
        </details>
      </div>
    </header>
    <main id="main-content" tabIndex={-1} className={s.workspace}>{children ?? <Outlet />}</main>
    <PrivacyNotice />
  </div>;
}

/** Header and frame with placeholder shapes while a page's code downloads. */
export function StudentWorkspaceFallback() {
  return <StudentWorkspace><StudentFrameSkeleton /></StudentWorkspace>;
}
