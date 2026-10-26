import { ApiError, messageForError } from '@/api';

/** Spanish message for a failed login/register, with a specific 429 message. */
export function authErrorMessage(err: unknown, fallback: string, rateLimited: string): string {
  if (err instanceof ApiError && err.status === 429) return rateLimited;
  return messageForError(err, fallback);
}
