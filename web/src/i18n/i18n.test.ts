import { formatNumber } from './format';
import { translate } from './I18nProvider';
import type { MessageKey } from './types';

describe('i18n', () => {
  it('translates Spanish by default and interpolates values', () => {
    expect(translate('es', 'home.greeting', { name: 'Valeria' })).toBe('Hola, Valeria');
    expect(translate('en', 'home.greeting', { name: 'Valeria' })).toBe('Hi, Valeria');
  });

  it('falls back to Spanish when an English string is missing', () => {
    expect(translate('en', 'assign.title')).toBe('Tareas');
  });

  it('returns the key when it does not exist', () => {
    expect(translate('es', 'nope.missing' as MessageKey)).toBe('nope.missing');
  });

  it('formats numbers for es-MX', () => {
    expect(formatNumber(9874, 'es')).toBe('9,874');
  });
});
