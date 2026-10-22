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
