export { I18nProvider, useI18n, translate } from './I18nProvider';
export type { Locale, MessageKey, Messages } from './types';
export function formatDate(value: Date, locale: 'es' | 'en') {
  return new Intl.DateTimeFormat(locale === 'es' ? 'es-MX' : 'en-US', {dateStyle: 'long'}).format(value);
}
