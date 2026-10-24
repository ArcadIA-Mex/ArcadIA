import { http, HttpResponse } from 'msw';
import type { FeatureKey, RosterImportResult, RosterRow } from '@/api/proposed';
import { FEATURE_KEYS } from '@/api/proposed';
import { MAX_ROSTER_ROWS, validateRosterRow } from '@/features/admin/roster';
import { db } from '../db';
import { consentFor, pilot } from '../pilot';
import { api, badRequest, isResponse, latency, newId, notFound, nowS, requireRole, unauthorized, userFromRequest } from './util';

const activationCode = () =>
  `ARC-${Array.from({ length: 8 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('')}`;

/** Pilot v1 endpoints: feature flags, interest, roster import, privacy notice, consent. */
export const pilotHandlers = [
  http.get(api('/school/features'), async ({ request }) => {
    if (!userFromRequest(request)) return unauthorized();
    await latency(150);
    return HttpResponse.json(pilot.features);
  }),

  http.post(api('/feature-interest'), async ({ request }) => {
    const u = userFromRequest(request);
    if (!u) return unauthorized();
    const { feature } = (await request.json()) as { feature: FeatureKey };
    if (!FEATURE_KEYS.includes(feature)) return badRequest('Función desconocida');
    if (!pilot.interest.some((i) => i.user_id === u.id && i.feature === feature)) {
      pilot.interest.push({ user_id: u.id, feature, at: nowS() });
    }
    return HttpResponse.json({ ok: true });
  }),

  http.post(api('/admin/users/import'), async ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    await latency(600);
    const body = (await request.json()) as { rows: Array<RosterRow & { row: number }>; dry_run: boolean };
    if (!Array.isArray(body.rows) || body.rows.length === 0) return badRequest('El archivo no tiene filas');
    if (body.rows.length > MAX_ROSTER_ROWS) return badRequest(`Máximo ${MAX_ROSTER_ROWS} filas por archivo`);

    const existing = new Set([...db.students, ...db.teachers].map((x) => x.email.toLowerCase()));
    const seen = new Set<string>();
    const errors: RosterImportResult['errors'] = [];
    const valid: Array<RosterRow & { row: number }> = [];
    for (const r of body.rows) {
      // The server re-checks everything the browser checked; the file could have been edited.
      const { value, issues } = validateRosterRow({
        nombre: r.nombre ?? '', apellido: r.apellido ?? '', email: r.email ?? '', rol: r.rol ?? '', grado: r.grado === null ? '' : String(r.grado ?? ''), grupo: r.grupo ?? '',
      });
      if (!value) {
        errors.push(...issues.map((i) => ({ row: r.row, field: i.field, message: 'Dato inválido' })));
        continue;
      }
      if (existing.has(value.email)) {
        errors.push({ row: r.row, field: 'email', message: 'Ya existe una cuenta con este correo' });
        continue;
      }
      if (seen.has(value.email)) {
        errors.push({ row: r.row, field: 'email', message: 'Correo repetido en el archivo' });
        continue;
      }
      seen.add(value.email);
      valid.push({ ...value, row: r.row });
    }

    const accounts: RosterImportResult['accounts'] = [];
    if (!body.dry_run) {
      for (const r of valid) {
        const id = newId('u');
        if (r.rol === 'docente') {
          db.teachers.push({ id, nombre: r.nombre, apellido: r.apellido, email: r.email, is_active: 1, created_at: nowS(), last_login: null });
        } else {
          db.students.push({ id, nombre: r.nombre, apellido: r.apellido, email: r.email, grade: r.grado ?? 7, group_name: r.grupo ?? 'A' });
        }
        accounts.push({ row: r.row, email: r.email, activation_code: activationCode() });
      }
    }
    const result: RosterImportResult = { dry_run: body.dry_run, valid: valid.length, created: body.dry_run ? 0 : valid.length, errors, accounts };
    return HttpResponse.json(result);
  }),

  http.get(api('/me/privacy-ack'), ({ request }) => {
    const u = userFromRequest(request);
    if (!u) return unauthorized();
    const ack = pilot.privacyAcks[u.id];
    return HttpResponse.json({ version: ack?.version ?? null, acknowledged_at: ack?.at ?? null });
  }),

  http.post(api('/me/privacy-ack'), async ({ request }) => {
    const u = userFromRequest(request);
    if (!u) return unauthorized();
    const { version } = (await request.json()) as { version: string };
    if (!version) return badRequest('Falta la versión del aviso');
    pilot.privacyAcks[u.id] = { version, at: nowS() };
    return HttpResponse.json({ version, acknowledged_at: pilot.privacyAcks[u.id]!.at });
  }),

  http.post(api('/admin/users/:id/consent'), async ({ request, params }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const id = String(params.id);
    if (!db.students.some((s) => s.id === id)) return notFound();
    const body = (await request.json()) as { status: 'granted' | 'revoked'; guardian_name?: string };
    if (body.status !== 'granted' && body.status !== 'revoked') return badRequest('Estado inválido');
    if (body.status === 'granted' && !body.guardian_name?.trim()) return badRequest('Escribe el nombre de la madre, padre o tutor');
    const prev = consentFor(id);
    pilot.consent[id] = { status: body.status, guardian_name: body.guardian_name?.trim() || prev.guardian_name, updated_at: nowS() };
    const c = pilot.consent[id]!;
    return HttpResponse.json({ consent_status: c.status, consent_guardian_name: c.guardian_name, consent_updated_at: c.updated_at });
  }),
];
