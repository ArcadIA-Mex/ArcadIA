import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { Ellipsis } from 'lucide-react';
import type { Role } from '@/auth';
import { roleHome, useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { Dialog, Logo } from '@/ui';
import { AccountMenu } from './AccountMenu';
import { LanguageSelect } from './LanguageSelect';
import { NAV } from './nav';
import styles from './AppShell.module.css';

/** Authenticated layout: sidebar on desktop, bottom navigation below 1024px. */
export function AppShell({ role }: { role: Role }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const base = roleHome(role);
  const items = NAV[role]
    .filter((item) => !item.staffOnly || (user as { isPlatformStaff?: boolean } | null)?.isPlatformStaff)
    .map((item) => ({ ...item, to: item.path ? `${base}/${item.path}` : base }));
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const barItems = items.length > 5 ? items.slice(0, 4) : items;
  const moreItems = items.length > 5 ? items.slice(4) : [];
  const moreActive = moreItems.some((i) => location.pathname.startsWith(i.to));

  return (
    <div className={styles.shell}>
      <a href="#contenido" className={styles.skip}>
        {t('nav.skipToContent')}
      </a>
      <aside className={styles.sidebar} data-print="hide">
        <div className={styles.brand}>
          <Logo height={36} />
          <span className={styles.roleLabel}>{t(`nav.roles.${role}`)}</span>
        </div>
        <nav aria-label={t('nav.main')} className={styles.nav}>
          {items.map(({ to, label, icon: Icon, path }) => (
            <NavLink key={to} to={to} end={path === ''} className={styles.navLink}>
              <Icon size={20} aria-hidden />
              {t(label)}
            </NavLink>
          ))}
        </nav>
        {user && <p className={styles.school}>{user.schoolName}</p>}
      </aside>

      <div className={styles.main}>
        <header className={styles.topbar} data-print="hide">
          <span className={styles.topbarLogo}>
            <Logo height={28} />
          </span>
          <LanguageSelect />
          <AccountMenu />
        </header>
        <main id="contenido" className={styles.content} tabIndex={-1}>
          <Outlet />
        </main>
      </div>

      <nav aria-label={t('nav.main')} className={styles.bottomNav} data-print="hide">
        {barItems.map(({ to, label, icon: Icon, path }) => (
          <NavLink key={to} to={to} end={path === ''} className={styles.bottomLink}>
            <Icon size={20} aria-hidden />
            {t(label)}
          </NavLink>
        ))}
        {moreItems.length > 0 && (
          <button
            type="button"
            className={styles.bottomLink}
            aria-current={moreActive ? 'page' : undefined}
            aria-haspopup="dialog"
            onClick={() => setMoreOpen(true)}
          >
            <Ellipsis size={20} aria-hidden />
            {t('nav.more')}
          </button>
        )}
      </nav>
      <Dialog open={moreOpen} onClose={() => setMoreOpen(false)} title={t('nav.more')}>
        <nav aria-label={t('nav.more')} className={styles.nav}>
          {moreItems.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={styles.navLink} onClick={() => setMoreOpen(false)}>
              <Icon size={20} aria-hidden />
              {t(label)}
            </NavLink>
          ))}
        </nav>
      </Dialog>
    </div>
  );
}
