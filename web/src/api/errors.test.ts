/**
 * EXTRA-03 — network error classification.
 *
 * Pure logic, no React Native imports, so it runs under Vitest directly.
 * Ported from expo/lib/errors.test.ts.
 */
import { describe, expect, test } from 'vitest';
import {
  ApiError,
  NetworkError,
  classifyFetchError,
  isAbortError,
  isRetryable,
  messageForError,
} from './errors';

describe('classifyFetchError', () => {
  test('a timed-out request becomes a timeout NetworkError', () => {
    const err = classifyFetchError(new Error('aborted'), true);
    expect(err).toBeInstanceOf(NetworkError);
    expect(err.kind).toBe('timeout');
  });

  test('any other fetch rejection becomes an offline NetworkError', () => {
    expect(classifyFetchError(new TypeError('Load failed'), false).kind).toBe('offline');
  });
});

describe('isAbortError', () => {
  test('recognises a DOM-style abort', () => {
    const err = new Error('The operation was aborted');
    err.name = 'AbortError';
    expect(isAbortError(err)).toBe(true);
  });

  test('does not misclassify a normal error', () => {
    expect(isAbortError(new Error('boom'))).toBe(false);
    expect(isAbortError('not an error')).toBe(false);
  });
});

describe('messageForError', () => {
  const fallback = 'Algo salió mal.';

  test('offline gets Spanish copy, not the platform string', () => {
    const msg = messageForError(new NetworkError('offline'), fallback);
    expect(msg).toBe('No hay conexión. Revisa tu internet e intenta de nuevo.');
    expect(msg).not.toContain('Load failed');
  });

  test('timeout gets its own Spanish copy', () => {
    expect(messageForError(new NetworkError('timeout'), fallback)).toContain('tardó demasiado');
  });

  /**
   * The screenshot case. WebKit rejects a blocked fetch with "Load failed";
   * the screen rendered `err.message` verbatim, in English, to a 12-year-old.
   */
  test.each([
    'Load failed',
    'Failed to fetch',
    'Network request failed',
  ])('translates the raw platform string %p', (raw) => {
    const msg = messageForError(new TypeError(raw), fallback);
    expect(msg).toBe('No hay conexión. Revisa tu internet e intenta de nuevo.');
  });

  test('a server message is shown as-is', () => {
    const err = new ApiError('Alcanzaste el límite diario de 10 consulta(s).', 429, {});
    expect(messageForError(err, fallback)).toBe('Alcanzaste el límite diario de 10 consulta(s).');
  });

  test('falls back when the server sent no message', () => {
    expect(messageForError(new ApiError('', 500, {}), fallback)).toBe(fallback);
    expect(messageForError(undefined, fallback)).toBe(fallback);
  });
});

describe('isRetryable', () => {
  test('network failures are retryable', () => {
    expect(isRetryable(new NetworkError('offline'))).toBe(true);
    expect(isRetryable(new NetworkError('timeout'))).toBe(true);
  });

  test('server errors and rate limits are retryable', () => {
    expect(isRetryable(new ApiError('boom', 500, {}))).toBe(true);
    expect(isRetryable(new ApiError('slow down', 429, {}))).toBe(true);
  });

  test('client errors are not — retrying changes nothing', () => {
    expect(isRetryable(new ApiError('no autorizado', 401, {}))).toBe(false);
    expect(isRetryable(new ApiError('no encontrado', 404, {}))).toBe(false);
    expect(isRetryable(new ApiError('fuera de alcance', 422, {}))).toBe(false);
  });
});


it('uses English network errors and support labels when English is selected', () => {
  window.localStorage.setItem('arcadia.lang', 'en');
  expect(messageForError(new NetworkError('offline'), 'Error')).toBe('No connection. Check your internet and try again.');
  expect(messageForError(new NetworkError('timeout'), 'Error')).toBe('The request took too long. Please try again.');
  const err = new ApiError('Server unavailable', 503, {});
  err.requestId = '12345678-more';
  expect(messageForError(err, 'Error')).toBe('Server unavailable (code: 12345678)');
});
