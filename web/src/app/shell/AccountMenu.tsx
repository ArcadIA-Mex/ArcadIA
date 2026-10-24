import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown, LogOut, UserRound } from 'lucide-react';
import { roleHome, useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { useConfirm } from '@/ui';
import styles from './AppShell.module.css';

export function AccountMenu() {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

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

  if (!user) return null;
  const initials = `${user.nombre[0] ?? ''}${user.apellido[0] ?? ''}`.toUpperCase();

  async function onLogout() {
    setOpen(false);
    if (await confirm({ title: t('nav.logout'), message: t('auth.account.logoutConfirm'), confirmLabel: t('nav.logout') })) {
      logout();
    }
  }

  return (
    <div className={styles.menuWrap} ref={wrapRef}>
      <button
        type="button"
        className={styles.menuButton}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={t('nav.accountMenu')}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={styles.avatar} aria-hidden>
          {initials}
        </span>
        <span className={styles.menuWho}>
          <span className={styles.menuName}>{user.nombre}</span>
          <span className={styles.menuRole}>{t(`nav.roles.${user.role}`)}</span>
        </span>
        <ChevronDown size={18} aria-hidden />
      </button>
      {open && (
        <div id={menuId} role="menu" className={styles.menu}>
          <div className={styles.menuHeader}>
            <p className={styles.menuName}>
              {user.nombre} {user.apellido}
            </p>
            <p className={styles.menuEmail}>{user.email}</p>
            {user.schoolName && <p className={styles.menuEmail}>{user.schoolName}</p>}
          </div>
          <Link role="menuitem" className={styles.menuItem} to={`${roleHome(user.role)}/cuenta`} onClick={() => setOpen(false)}>
            <UserRound size={16} aria-hidden /> {t('nav.account')}
          </Link>
          <button role="menuitem" type="button" className={styles.menuItem} onClick={onLogout}>
            <LogOut size={16} aria-hidden /> {t('nav.logout')}
          </button>
        </div>
      )}
    </div>
  );
}
