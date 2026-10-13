import { http, HttpResponse } from 'msw';
import { DEMO_INVITE_CODE, DEMO_PASSWORD, demoUsers } from '../data';
import { api, latency, unauthorized, userFromRequest } from './util';

export const authHandlers = [
  http.post(api('/auth/login'), async ({ request }) => {
    await latency();
    const { email, password } = (await request.json()) as { email: string; password: string };
    const user = demoUsers[email.toLowerCase()];
    if (!user || password !== DEMO_PASSWORD) {
      return HttpResponse.json({ error: 'Credenciales incorrectas' }, { status: 401 });
    }
    return HttpResponse.json({ token: `mock.${user.email}`, user });
  }),

  http.post(api('/auth/register'), async ({ request }) => {
    await latency();
    const body = (await request.json()) as { code: string; email: string; nombre: string; apellido: string };
    if (body.code !== DEMO_INVITE_CODE) {
      return HttpResponse.json({ error: 'Código de acceso inválido o expirado' }, { status: 400 });
    }
    const user = { ...demoUsers['estudiante@demo.mx']!, nombre: body.nombre, apellido: body.apellido };
    return HttpResponse.json({ token: 'mock.estudiante@demo.mx', user });
  }),

  http.get(api('/auth/me'), ({ request }) => {
    const user = userFromRequest(request);
    return user ? HttpResponse.json(user) : unauthorized();
  }),

  http.post(api('/public/contact'), async ({ request }) => {
    await latency(500);
    const body = (await request.json()) as { name?: string; email?: string; message?: string };
    if (!body.name?.trim() || !body.email?.includes('@') || !body.message?.trim()) {
      return HttpResponse.json({ error: 'Revisa tu nombre, correo y mensaje' }, { status: 400 });
    }
    return HttpResponse.json({ ok: true });
  }),

  http.post(api('/auth/change-password'), async ({ request }) => {
    if (!userFromRequest(request)) return unauthorized();
    const { currentPassword } = (await request.json()) as { currentPassword: string };
    if (currentPassword !== DEMO_PASSWORD) {
      return HttpResponse.json({ error: 'La contraseña actual es incorrecta' }, { status: 400 });
    }
    return HttpResponse.json({ ok: true });
  }),
];
