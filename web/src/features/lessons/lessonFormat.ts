import { formatDate, type Locale } from '@/i18n';

/** A `YYYY-MM-DD` lesson day, read as a local date so it never shifts by a time zone. */
export function formatLessonDate(day: string, locale: Locale) {
  const [year, month, date] = day.split('-').map(Number);
  return formatDate(new Date(year!, (month ?? 1) - 1, date ?? 1), locale, { dateStyle: 'medium' });
}
