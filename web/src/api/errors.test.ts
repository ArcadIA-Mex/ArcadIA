import { describe, expect, it } from 'vitest';
import { ApiError, messageForError } from './errors';

describe('messageForError', () => {
  it('translates structured textbook errors while preserving parameters', () => {
    const error = new ApiError(
      'No hay contenido del libro para Saberes y Pensamiento Científico en este grado.',
      400,
      { errorCode: 'book_content_missing', errorParams: { subject: 'Saberes y Pensamiento Científico' } },
    );

    expect(messageForError(error, 'fallback', 'es')).toContain('No hay contenido del libro');
    expect(messageForError(error, 'fallback', 'en')).toBe(
      'There is no textbook content for Saberes y Pensamiento Científico in this grade. Ask an administrator to upload the subject PDFs.',
    );
  });
});

it('localizes mass grading errors without exposing server exception text', () => {
  const error = new ApiError('internal database detail', 409, { errorCode: 'mass_grading_match_failed' });
  expect(messageForError(error, 'fallback', 'es')).toBe('No se pudo asignar el trabajo');
  expect(messageForError(error, 'fallback', 'en')).toBe('Matching failed');
});
