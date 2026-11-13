import { CalendarCheck, Layers, ListChecks, type LucideIcon } from 'lucide-react';
import type { StudyKind, StudySource } from '@shared/study/studyContract';
import { formatDate, type Locale, type MessageKey } from '@/i18n';

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

export const STUDY_ICONS: Record<StudyKind, LucideIcon> = {
  practice_quiz: ListChecks,
  flashcards: Layers,
  study_plan: CalendarCheck,
};

/** "5 preguntas", "1 tarjeta", "3 días". */
export function sizeLabel(t: T, kind: StudyKind, n: number): string {
  return n === 1 ? t(`study.sizeOne.${kind}`) : t(`study.sizeMany.${kind}`, { n });
}

/** "Libro, pág. 80", or just the book when the page is unknown. Null when the source names no book. */
export function sourceLabel(t: T, source: StudySource): string | null {
  if (!source.libro) return null;
  return source.pagina == null ? source.libro : t('study.source', { book: source.libro, page: source.pagina });
}

/** A `YYYY-MM-DD` plan day, read as a local date so it never shifts by a time zone. */
export function formatPlanDay(day: string, locale: Locale): string {
  const [year, month, date] = day.split('-').map(Number);
  return formatDate(new Date(year!, (month ?? 1) - 1, date ?? 1), locale, { weekday: 'long', day: 'numeric', month: 'long' });
}
