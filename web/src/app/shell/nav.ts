import type { LucideIcon } from 'lucide-react';
import { House, UserRound } from 'lucide-react';
import type { Role } from '@/auth';
import type { MessageKey } from '@/i18n';

export interface NavItem {
  /** Path relative to the role prefix ('' is the role home). */
  path: string;
  label: MessageKey;
  icon: LucideIcon;
  /** Only shown to ArcadIA platform staff. */
  staffOnly?: boolean;
}

/** Navigation per role. The first four appear in the mobile bottom bar; the rest go under "Más". */
export const NAV: Record<Role, NavItem[]> = {
  estudiante: [
    { path: '', label: 'nav.home', icon: House },
  ],
  docente: [
    { path: '', label: 'nav.home', icon: House },
    { path: 'cuenta', label: 'nav.account', icon: UserRound },
  ],
  admin: [
    { path: '', label: 'nav.home', icon: House },
    { path: 'cuenta', label: 'nav.account', icon: UserRound },
  ],
};
