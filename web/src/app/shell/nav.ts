import type { LucideIcon } from 'lucide-react';
import { BarChart3, BookCheck, BookOpen, Brain, ClipboardList, FileDown, FolderOpen, Gauge, House, Library, Lightbulb, ListChecks, MessageCircleQuestion, NotebookPen, NotebookTabs, NotebookText, Presentation, Radio, School, SlidersHorizontal, Sparkles, TrendingUp, UserRound, Users } from 'lucide-react';
import type { FeatureKey } from '@/api/proposed';
import type { Role } from '@/auth';
import type { MessageKey } from '@/i18n';
import { MVP_MODE } from '@/lib/env';

export interface NavItem {
  /** Path relative to the role prefix ('' is the role home). */
  path: string;
  label: MessageKey;
  icon: LucideIcon;
  /** Only shown to ArcadIA platform staff. */
  staffOnly?: boolean;
  /** Behind a per-school flag: hidden when 'off', muted with "Próximamente" when 'soon'. */
  feature?: FeatureKey;
}

/**
 * Navigation per role. On mobile the first four core items fill the bottom bar; the rest, and
 * every 'soon' item, go under "Más".
 */
const ALL_NAV: Record<Role, NavItem[]> = {
  estudiante: [
    { path: '', label: 'nav.home', icon: House },
    { path: 'agentes', label: 'nav.agents', icon: Sparkles },
    { path: 'explorar', label: 'nav.explore', icon: BookOpen },
    { path: 'trabajo', label: 'nav.work', icon: NotebookPen },
    { path: 'perfil', label: 'nav.profile', icon: UserRound },
  ],
  docente: [
    { path: '', label: 'nav.home', icon: House },
    { path: 'clases', label: 'nav.myClasses', icon: School },
    { path: 'tareas', label: 'nav.assignments', icon: ClipboardList },
    { path: 'quizzes', label: 'nav.quizzes', icon: ListChecks },
    { path: 'materiales', label: 'nav.materials', icon: FolderOpen, feature: 'materials' },
    { path: 'presentaciones', label: 'nav.slides', icon: Presentation, feature: 'slides' },
    { path: 'notas', label: 'nav.notes', icon: NotebookText },
    { path: 'lecciones', label: 'nav.lessons', icon: NotebookTabs, feature: 'lessons' },
    { path: 'preguntas', label: 'nav.topics', icon: MessageCircleQuestion, feature: 'topics' },
    { path: 'tendencias', label: 'nav.trends', icon: TrendingUp, feature: 'trends' },
    { path: 'monitor', label: 'nav.monitor', icon: Radio },
    { path: 'conceptos', label: 'nav.concepts', icon: Lightbulb },
    { path: 'limites', label: 'nav.limits', icon: SlidersHorizontal },
    { path: 'exportar', label: 'nav.exporter', icon: FileDown },
    { path: 'cuenta', label: 'nav.account', icon: UserRound },
  ],
  admin: [
    { path: '', label: 'nav.home', icon: House },
    { path: 'usuarios', label: 'nav.users', icon: Users },
    { path: 'clases', label: 'nav.classes', icon: School },
    { path: 'limites', label: 'nav.caps', icon: Gauge },
    { path: 'analitica', label: 'nav.analytics', icon: BarChart3 },
    { path: 'aprendizaje', label: 'nav.insights', icon: Brain, feature: 'learning_insights' },
    { path: 'libros', label: 'nav.books', icon: Library },
    { path: 'libros/revision', label: 'nav.bookReview', icon: BookCheck, staffOnly: true },
    { path: 'cuenta', label: 'nav.account', icon: UserRound },
  ],
};

const MVP_PATHS: Record<Role, string[]> = {
  estudiante: ['', 'agentes', 'explorar', 'trabajo', 'perfil'],
  docente: ['', 'clases', 'tareas', 'monitor', 'cuenta'],
  admin: ['', 'usuarios', 'clases', 'cuenta'],
};
export const NAV: Record<Role, NavItem[]> = Object.fromEntries(
  Object.entries(ALL_NAV).map(([role, items]) => [role, MVP_MODE ? items.filter(item => MVP_PATHS[role as Role].includes(item.path)) : items]),
) as Record<Role, NavItem[]>;
