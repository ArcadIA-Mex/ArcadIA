import { es } from './es';
import { en } from './en';
import { formatNumber } from './format';
import { translate } from './I18nProvider';
import type { MessageKey } from './types';

describe('i18n', () => {
  it('translates Spanish by default and interpolates values', () => {
    expect(translate('es', 'home.greeting', { name: 'Valeria' })).toBe('Hola, Valeria');
    expect(translate('en', 'home.greeting', { name: 'Valeria' })).toBe('Hi, Valeria');
  });

  it('translates teacher assignment strings into English', () => {
    expect(translate('en', 'assign.title')).toBe('Assignments');
  });

  it('uses the singular variant when n is 1', () => {
    expect(translate('es', 'review.releaseAllTitle', { n: 1 })).toBe('¿Publicar 1 calificación?');
    expect(translate('es', 'review.releaseAllTitle', { n: 3 })).toBe('¿Publicar 3 calificaciones?');
    expect(translate('en', 'quizReview.releasedAll', { n: 1 })).toBe('1 grade published.');
  });

  it('returns the key when it does not exist', () => {
    expect(translate('es', 'nope.missing' as MessageKey)).toBe('nope.missing');
  });

  it('formats numbers for es-MX', () => {
    expect(formatNumber(9874, 'es')).toBe('9,874');
  });
});


it('provides English copy and matching interpolation placeholders for every Spanish UI key', () => {
  const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
  function check(spanish: unknown, english: unknown, path = '') {
    if (typeof spanish === 'string') {
      expect(typeof english, path).toBe('string');
      expect(placeholders(english as string), path).toEqual(placeholders(spanish));
    } else {
      for (const [key, value] of Object.entries(spanish as object)) check(value, (english as Record<string, unknown>)[key], `${path}.${key}`);
    }
  }
  check(es, en);
});

it('translates teacher/student workflows and agent suggestions without changing curriculum names', async () => {
  const { presetsFor } = await import('@/features/agents/catalog');
  expect(translate('en', 'assign.stepEdit')).toBe('3. Review and publish');
  expect(translate('en', 'work.pendingTitle')).toBe('Your teacher is reviewing your assignment');
  expect(translate('en', 'classesAdmin.saveSchedule')).toBe('Save schedule');
  expect(presetsFor('explica', 'Ecuaciones', 'en')[0]).toBe('Explain Ecuaciones');
});
