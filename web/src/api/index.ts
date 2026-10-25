import { get, post } from './client';
export * from './endpoints';
export { isRetryable } from './errors';
export { ApiError, NetworkError, messageForError } from './errors';
export { setUnauthorizedHandler } from './client';
export { tokenStore } from './tokenStore';
export interface ApiUser {
  id: string; email: string; nombre: string; apellido: string;
  role: 'estudiante' | 'docente' | 'admin'; grade?: number; groupName?: string;
  schoolId: string; schoolName: string;
}
export interface RegisterData { code: string; email: string; password: string; nombre: string; apellido: string }
export const auth = {
  login: (email: string, password: string) => post<{token: string; user: ApiUser}>('/api/auth/login', {email, password}),
  register: (data: RegisterData) => post<{token: string; user: ApiUser}>('/api/auth/register', data),
  me: () => get<ApiUser>('/api/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) => post('/api/auth/change-password', {currentPassword, newPassword}),
  logout: () => post('/api/auth/logout', {}),
};
export interface ContactData { name: string; email: string; school: string; role: string; message: string }
/** Existing proposed contract. A response must explicitly confirm delivery. */
export async function sendContact(data: ContactData) {
  const result = await post<{ok: boolean}>('/api/public/contact', data);
  if (result?.ok !== true) throw new Error('contact-not-confirmed');
}
