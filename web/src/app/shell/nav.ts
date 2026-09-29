import type { LucideIcon } from 'lucide-react';
import { BarChart3, BookCheck, ClipboardList, Gauge, House, Library, NotebookPen, School, UserRound, Users } from 'lucide-react';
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
    { path: 'trabajo', label: 'nav.work', icon: NotebookPen },
  ],
  docente: [
    { path: '', label: 'nav.home', icon: House },
    { path: 'tareas', label: 'nav.assignments', icon: ClipboardList },
    { path: 'cuenta', label: 'nav.account', icon: UserRound },
  ],
  admin: [
    { path: '', label: 'nav.home', icon: House },
    { path: 'usuarios', label: 'nav.users', icon: Users },
    { path: 'clases', label: 'nav.classes', icon: School },
    { path: 'limites', label: 'nav.caps', icon: Gauge },
    { path: 'analitica', label: 'nav.analytics', icon: BarChart3 },
    { path: 'libros', label: 'nav.books', icon: Library },
    { path: 'libros/revision', label: 'nav.bookReview', icon: BookCheck, staffOnly: true },
    { path: 'cuenta', label: 'nav.account', icon: UserRound },
  ],
};
