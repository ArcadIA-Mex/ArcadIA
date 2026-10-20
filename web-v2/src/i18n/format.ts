import type { Locale } from './types';

const INTL: Record<Locale, string> = { es: 'es-MX', en: 'en-US' };

export function intlLocale(locale: Locale): string {
  return INTL[locale];
}

/** Unix seconds (the API's timestamp unit) or a Date. */
export function formatDate(value: number | Date, locale: Locale, opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }) {
  const date = typeof value === 'number' ? new Date(value * 1000) : value;
  return new Intl.DateTimeFormat(INTL[locale], opts).format(date);
}

export function formatDateTime(value: number | Date, locale: Locale) {
  return formatDate(value, locale, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatNumber(value: number, locale: Locale, opts?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(INTL[locale], opts).format(value);
}

/** `value` is a 0–1 ratio. */
/** "2° de secundaria"-style grade label via the gradeNames dictionary. */
export function gradeKey(grade: number): `gradeNames.${6 | 7 | 8 | 10 | 11 | 12}` {
  return `gradeNames.${grade}` as `gradeNames.${6 | 7 | 8 | 10 | 11 | 12}`;
}
