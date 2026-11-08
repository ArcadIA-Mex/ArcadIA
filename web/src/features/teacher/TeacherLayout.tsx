import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { Logo } from '@/ui';
import bell from '@/assets/teacher/bell.svg';
import avatar from '@/assets/teacher/avatar.svg';
import chevron from '@/assets/teacher/chevron.svg';
import { dashboardMessages } from './dashboardMessages';
import s from './dashboard.module.css';

export function TeacherLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { locale, t: translate } = useI18n();
  const t = dashboardMessages[locale];
  const initials = `${user?.nombre.charAt(0) ?? ''}${user?.apellido.charAt(0) ?? ''}`;
  return <div className={s.shell}>
    <div className={s.decorations} aria-hidden="true">
      <span className={s.decorationMint} />
      <span className={s.decorationYellow} />
    </div>
    <a href="#main-content" className={s.skip}>{t.skip}</a>
    <header className={s.header}>
      <Link to="/docente" aria-label={`ArcadIA · ${t.home}`}><Logo /></Link>
      <nav className={s.navigation} aria-label={t.navigation}>
        <NavLink to="/docente" end>{t.home}</NavLink>
        <NavLink to="/docente/calendario">{translate('calendar.nav')}</NavLink>
        <NavLink to="/docente/clases">{t.classes}</NavLink>
        <NavLink to="/docente/actividades/nueva">{t.activity}</NavLink>
        <NavLink to="/docente/calificar">{t.grading}</NavLink>
        <NavLink to="/docente/monitor">{t.students}</NavLink>
        <NavLink to="/docente/recursos">{locale === 'es' ? 'Recursos' : 'Resources'}</NavLink>
      </nav>
      <Link to="/docente/monitor" aria-label={t.activity} className={s.bell}><img src={bell} alt="" /></Link>
      <details className={s.account}>
        <summary>
          <span className="sr-only">{t.account}</span>
          <span className={s.avatar}><img src={avatar} alt="" /><span>{initials}</span></span>
          <span className={s.identity}><strong>{user?.nombre}</strong><small>{t.teacher}</small></span>
          <img src={chevron} alt="" />
        </summary>
        <div className={s.accountMenu}><Link to="/docente/cuenta">{t.settings}</Link><button type="button" onClick={logout}>{t.logout}</button></div>
      </details>
    </header>
    <main id="main-content" tabIndex={-1}>{children}</main>
  </div>;
}
