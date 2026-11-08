import { HttpResponse } from 'msw';
import type { ApiUser } from '@/api';
import { API_URL } from '@/lib/env';
import { demoUsers } from '../data';

export const api = (path: string) => `${API_URL}/api${path}`;

export const nowS = () => Math.floor(Date.now() / 1000);

let seq = 1000;
export const newId = (prefix: string) => `${prefix}-${++seq}`;

/**
 * Demo data survives a reload but this counter doesn't, so restored data could already hold
 * `turn-1001` and a new turn would reuse it. Starting past every saved id prevents that.
 */
export function continueIdsAfter(saved: unknown) {
  for (const match of JSON.stringify(saved).matchAll(/"[a-z][a-z-]*-(\d{4,})"/g)) seq = Math.max(seq, Number(match[1]));
}

/** Mock tokens are `mock.<email>`; real tokens are JWTs from the backend. */
export function userFromRequest(request: Request): ApiUser | null {
  const token = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
  const email = token.startsWith('mock.') ? token.slice(5) : '';
  return demoUsers[email] ?? null;
}

export const unauthorized = () => HttpResponse.json({ error: 'No autorizado' }, { status: 401 });
export const forbidden = () => HttpResponse.json({ error: 'Acceso denegado' }, { status: 403 });
export const notFound = () => HttpResponse.json({ error: 'No encontrado' }, { status: 404 });
export const badRequest = (error: string) => HttpResponse.json({ error }, { status: 400 });

/** Returns the user when they have `role`, otherwise the error response to send. */
export function requireRole(request: Request, role: ApiUser['role']): ApiUser | Response {
  const user = userFromRequest(request);
  if (!user) return unauthorized();
  if (user.role !== role) return forbidden();
  return user;
}

export const isResponse = (v: unknown): v is Response => v instanceof Response;

/** Simulated latency so loading states are visible in dev (skipped in tests). */
export async function latency(ms = 350) {
  if ((import.meta.env.MODE as string) === 'test') return;
  await new Promise((r) => setTimeout(r, ms));
}
