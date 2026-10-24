import type { ReactNode } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { ChevronDown, Ellipsis } from 'lucide-react';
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

/** Links shown in the desktop top bar before the rest move under "Más". */
const TOP_LINKS = 5;

/** Authenticated layout: top navigation bar on desktop, bottom navigation below 1024px. */
export function AppShell({ role }: { role: Role }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const base = roleHome(role);
  const { flags } = useFeatures();
  const visible = NAV[role]
    .filter((item) => !item.staffOnly || (user as { isPlatformStaff?: boolean } | null)?.isPlatformStaff)
    .filter((item) => !item.feature || flags[item.feature] !== 'off')
    .map((item) => ({ ...item, to: item.path ? `${base}/${item.path}` : base, soon: !!item.feature && flags[item.feature] === 'soon' }));
  // 'soon' items go after the core ones (with "Mi cuenta" kept last) and never take a bar slot.
  const core = visible.filter((i) => !i.soon);
  const soon = visible.filter((i) => i.soon);
  const items = [...core.filter((i) => i.path !== 'cuenta'), ...soon, ...core.filter((i) => i.path === 'cuenta')];
  const location = useLocation();
  const isActive = (to: string) => location.pathname === to || location.pathname.startsWith(`${to}/`);

  // Desktop: "Mi cuenta" lives in the account menu, so it never takes a top-bar slot.
  const topCore = core.filter((i) => i.path !== 'cuenta');
  const topNeedsMore = topCore.length > TOP_LINKS || soon.length > 0;
  const topItems = topNeedsMore ? topCore.slice(0, TOP_LINKS - 1) : topCore;
  const topMore = items.filter((i) => i.path !== 'cuenta' && !topItems.includes(i));

  // Mobile bottom bar.
  const [moreOpen, setMoreOpen] = useState(false);
  const needsMore = core.length > 5 || soon.length > 0;
  const barItems = needsMore ? core.slice(0, 4) : core;
  const moreItems = needsMore ? items.filter((i) => !barItems.includes(i)) : [];
  const moreActive = moreItems.some((i) => i.path && isActive(i.to));
  const soonBadge = <span className={flagStyles.soonBadge}>{t('soon.badge')}</span>;

  return (
    <div className={styles.shell} translate="no">
      <a href="#contenido" className={styles.skip}>
        {t('nav.skipToContent')}
      </a>
      <header className={styles.topbar} data-print="hide">
        <Link to={base} className={styles.brand}>
          <Logo height={36} />
        </Link>
        <nav aria-label={t('nav.main')} className={styles.topNav}>
          {topItems.map(({ to, label, path }) => (
            <NavLink key={to} to={to} end={path === ''} className={styles.topLink}>
              {t(label)}
            </NavLink>
          ))}
          {topMore.length > 0 && (
            <TopMoreMenu active={topMore.some((i) => i.path && isActive(i.to))}>
              {(close) =>
                topMore.map(({ to, label, icon: Icon, path, soon: isSoon }) => (
                  <NavLink key={to} to={to} end={path === ''} className={cx(styles.menuItem, isSoon && flagStyles.soonLink)} onClick={close}>
                    <Icon size={16} aria-hidden />
                    {t(label)}
                    {isSoon && <> {soonBadge}</>}
                  </NavLink>
                ))
              }
            </TopMoreMenu>
          )}
        </nav>
        <div className={styles.topActions}>
          <DemoBadge />
          <LanguageSelect />
          <AccountMenu />
        </div>
      </header>

      <main id="contenido" className={styles.content} tabIndex={-1}>
        <Outlet />
      </main>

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

/** "Más" disclosure in the desktop top bar for the links that don't fit. */
function TopMoreMenu({ active, children }: { active: boolean; children: (close: () => void) => ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className={styles.menuWrap} ref={wrapRef}>
      <button
        type="button"
        className={styles.topLink}
        aria-expanded={open}
        aria-controls={panelId}
        aria-current={active ? 'page' : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        {t('nav.more')}
        <ChevronDown size={16} aria-hidden />
      </button>
      {open && (
        <div id={panelId} className={cx(styles.menu, styles.menuLeft)}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
