import { spanishTranslations } from './spanishText';

export type Lang = 'es';

export const translations = {
  es: spanishTranslations,
} as const;
