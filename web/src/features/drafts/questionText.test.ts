import { describe, expect, it } from 'vitest';
import { withoutOwnNumber } from './questionText';

describe('withoutOwnNumber', () => {
  it('drops the number a draft gave its own question', () => {
    expect(withoutOwnNumber('1. ¿Cuánto es $2x + 4y = 20$?', 1)).toBe('¿Cuánto es $2x + 4y = 20$?');
    expect(withoutOwnNumber('2) Resuelve la ecuación', 2)).toBe('Resuelve la ecuación');
    expect(withoutOwnNumber('3.- Explica tu respuesta', 3)).toBe('Explica tu respuesta');
  });

  it('keeps numbers that are part of the question', () => {
    expect(withoutOwnNumber('1.5 es mayor que 1.25, ¿por qué?', 1)).toBe('1.5 es mayor que 1.25, ¿por qué?');
    expect(withoutOwnNumber('4. ¿Cuánto es 2 + 2?', 1)).toBe('4. ¿Cuánto es 2 + 2?');
    expect(withoutOwnNumber('¿Qué es una incógnita?', 1)).toBe('¿Qué es una incógnita?');
  });
});
