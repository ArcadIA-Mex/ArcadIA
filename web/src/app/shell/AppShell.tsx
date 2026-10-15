import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Ellipsis } from 'lucide-react';
import type { Role } from '@/auth';
import { roleHome, useAuth } from '@/auth';
import { PrivacyNotice } from '@/features/privacy/PrivacyNotice';
import { useFeatures } from '@/flags';
import flagStyles from '@/flags/flags.module.css';
import { useI18n } from '@/i18n';
import { cx, Dialog, Logo } from '@/ui';
import { AccountMenu } from './AccountMenu';
import { DemoBadge } from './DemoBadge';
import { LanguageSelect } from './LanguageSelect';
import { NAV } from './nav';
import styles from './AppShell.module.css';

/** Authenticated layout: sidebar on desktop, bottom navigation below 1024px. */
export function AppShell({ role }: { role: Role }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const base = roleHome(role);
  const { flags } = useFeatures();
  const visible = NAV[role]
    .filter((item) => !item.staffOnly || (user as { isPlatformStaff?: boolean } | null)?.isPlatformStaff)
    .filter((item) => !item.feature || flags[item.feature] !== 'off')
    .map((item) => ({ ...item, to: item.path ? `${base}/${item.path}` : base, soon: !!item.feature && flags[item.feature] === 'soon' }));
  // 'soon' items go after the core ones (with "Mi cuenta" kept last) and never take a bottom-bar slot.
  const core = visible.filter((i) => !i.soon);
  const soon = visible.filter((i) => i.soon);
  const items = [...core.filter((i) => i.path !== 'cuenta'), ...soon, ...core.filter((i) => i.path === 'cuenta')];
  const location = useLocation();
  const active = [...items].filter(item => item.path && (location.pathname === item.to || location.pathname.startsWith(`${item.to}/`))).sort((a, b) => b.to.length - a.to.length)[0];
  const [moreOpen, setMoreOpen] = useState(false);
  const needsMore = core.length > 5 || soon.length > 0;
  const barItems = needsMore ? core.slice(0, 4) : core;
  const moreItems = needsMore ? items.filter((i) => !barItems.includes(i)) : [];
  const moreActive = moreItems.some((i) => location.pathname.startsWith(i.to));
  const soonBadge = <span className={flagStyles.soonBadge}>{t('soon.badge')}</span>;

  return (
    <div className={styles.shell} translate="no">
      <a href="#contenido" className={styles.skip}>
        {t('nav.skipToContent')}
      </a>
      <aside className={styles.sidebar} data-print="hide">
        <div className={styles.brand}>
          <Logo height={36} />
          <span className={styles.roleLabel}>{t(`nav.roles.${role}`)}</span>
        </div>
        <nav aria-label={t('nav.main')} className={styles.nav}>
          {items.map(({ to, label, icon: Icon, path, soon: isSoon }) => (
            <NavLink key={to} to={to} end={path === ''} className={cx(styles.navLink, isSoon && flagStyles.soonLink)}>
              <Icon size={20} aria-hidden />
              {t(label)}
              {isSoon && <> {soonBadge}</>}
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
          <nav className={styles.breadcrumb} aria-label={t('navigation.breadcrumb')}>
            <Link to={base}>{t('nav.home')}</Link>
            {active && <><span aria-hidden>/</span><Link to={active.to} aria-current={location.pathname === active.to ? 'page' : undefined}>{t(active.label)}</Link></>}
          </nav>
          <DemoBadge />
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
          {moreItems.map(({ to, label, icon: Icon, soon: isSoon }) => (
            <NavLink key={to} to={to} className={cx(styles.navLink, isSoon && flagStyles.soonLink)} onClick={() => setMoreOpen(false)}>
              <Icon size={20} aria-hidden />
              {t(label)}
              {isSoon && <> {soonBadge}</>}
            </NavLink>
          ))}
        </nav>
      </Dialog>
      {role === 'estudiante' && <PrivacyNotice />}
    </div>
  );
}
