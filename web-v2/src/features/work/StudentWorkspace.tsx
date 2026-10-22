import { Link, NavLink, Outlet } from 'react-router';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { Button, Logo } from '@/ui';
import s from '@/features/teacher/dashboard.module.css';
import w from '@/features/teacher/workspace.module.css';
export function StudentWorkspace() {
  const { logout } = useAuth();
  const { locale } = useI18n();
  const es = locale === 'es';
  return <div className={s.shell}>
    <a href="#main-content" className={s.skip}>{es ? 'Ir al contenido' : 'Skip to content'}</a>
    <header className={s.header}><Link to="/estudiante" aria-label="ArcadIA"><Logo /></Link>
      <nav className={s.navigation} aria-label={es ? 'Navegación' : 'Navigation'}>
        <NavLink to="/estudiante" end>{es ? 'Inicio' : 'Home'}</NavLink>
        <NavLink to="/estudiante/notas">{es ? 'Notas de clase' : 'Class notes'}</NavLink>
        <NavLink to="/estudiante/trabajo">{es ? 'Mis tareas' : 'My assignments'}</NavLink>
        <NavLink to="/estudiante/cuenta">{es ? 'Ajustes' : 'Settings'}</NavLink>
      </nav><Button variant="ghost" onClick={logout}>{es ? 'Cerrar sesión' : 'Log out'}</Button></header>
    <main id="main-content" tabIndex={-1} className={w.workspace} style={{ display: 'block' }}><Outlet /></main>
  </div>;
}
