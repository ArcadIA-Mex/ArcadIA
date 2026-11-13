import { http, HttpResponse } from 'msw';
import {
  DRAFT_KINDS, parseDraftContent, publishedKindOf,
  type AssessmentDraft, type DraftKind, type PublishedKind,
} from '@shared/assessments/draftContract';
import { db } from '../db';
import { api, isResponse, latency, newId, nowS, requireRole } from './util';

/** Mirrors backend/src/routes/teacher/drafts.ts and services/assessmentDrafts.ts. */

type StoredDraft = AssessmentDraft & { teacherId: string };

const isKind = (value: unknown): value is DraftKind => typeof value === 'string' && (DRAFT_KINDS as readonly string[]).includes(value);
const ownsClass = (teacherId: string, classId: unknown) =>
  db.classes.some(c => c.id === classId && c.teacher_ids.includes(teacherId) && c.is_active === 1);
const fail = (status: number, errorCode: string, error: string, draft?: StoredDraft) =>
  HttpResponse.json({ error, errorCode, ...(draft ? { draft: publicDraft(draft) } : {}) }, { status });

function publicDraft({ teacherId: _, ...draft }: StoredDraft): AssessmentDraft {
  return structuredClone(draft);
}

function find(teacherId: string, id: string) {
  return db.drafts.find(d => d.id === id && d.teacherId === teacherId && d.status !== 'discarded');
}

/** Called by the mock publish handlers, like markDraftPublished in the backend. */
export function markMockDraftPublished(teacherId: string, draftId: unknown, kind: PublishedKind, publishedId: string): boolean {
  if (draftId === undefined) return true;
  const draft = typeof draftId === 'string' ? find(teacherId, draftId) : undefined;
  if (!draft || draft.status !== 'draft' || publishedKindOf(draft.kind) !== kind) return false;
  Object.assign(draft, { status: 'published', published: { kind, id: publishedId }, updatedAt: nowS() });
  return true;
}

export const draftPublishedResponse = () => fail(409, 'draft_published', 'El borrador ya se publicó o ya no existe.');

export const draftHandlers = [
  http.post(api('/teacher/drafts'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const body = await request.json().catch(() => null) as { classId?: unknown; kind?: unknown; content?: unknown } | null;
    if (!isKind(body?.kind)) return fail(400, 'draft_invalid', 'Tipo de borrador inválido');
    if (!ownsClass(u.id, body.classId)) return fail(404, 'class_not_found', 'Clase no encontrada');
    const content = parseDraftContent(body.kind, body.content);
    if (!content) return fail(400, 'draft_invalid', 'Contenido del borrador inválido');
    const time = nowS();
    const draft: StoredDraft = {
      id: newId('draft'), teacherId: u.id, kind: body.kind, classId: String(body.classId), status: 'draft', origin: 'wizard',
      revision: 1, title: content.title.trim(), content, createdAt: time, updatedAt: time, published: null,
    };
    db.drafts.push(draft);
    return HttpResponse.json(publicDraft(draft), { status: 201 });
  }),

  http.get(api('/teacher/drafts'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const params = new URL(request.url).searchParams;
    const status = params.get('status') === 'published' ? 'published' : 'draft';
    const drafts = db.drafts
      .filter(d => d.teacherId === u.id && d.status === status)
      .filter(d => !isKind(params.get('kind')) || d.kind === params.get('kind'))
      .filter(d => !params.get('classId') || d.classId === params.get('classId'))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 50);
    return HttpResponse.json({ drafts: drafts.map(publicDraft) });
  }),

  http.get(api('/teacher/drafts/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const draft = find(u.id, String(params.id));
    return draft ? HttpResponse.json(publicDraft(draft)) : fail(404, 'draft_not_found', 'Borrador no encontrado');
  }),

  http.put(api('/teacher/drafts/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const draft = find(u.id, String(params.id));
    if (!draft) return fail(404, 'draft_not_found', 'Borrador no encontrado');
    if (draft.status === 'published') return fail(409, 'draft_published', 'El borrador ya se publicó', draft);
    const body = await request.json().catch(() => null) as { revision?: unknown; content?: unknown; classId?: unknown } | null;
    const content = parseDraftContent(draft.kind, body?.content);
    if (!content || !Number.isInteger(body?.revision)) return fail(400, 'draft_invalid', 'Contenido del borrador inválido');
    if (body?.classId !== undefined && !ownsClass(u.id, body.classId)) return fail(404, 'class_not_found', 'Clase no encontrada');
    if (body?.revision !== draft.revision) return fail(409, 'draft_changed', 'El borrador cambió en otra pestaña', draft);
    Object.assign(draft, {
      content, title: content.title.trim(), revision: draft.revision + 1, updatedAt: nowS(),
      ...(body?.classId !== undefined ? { classId: String(body.classId) } : {}),
    });
    return HttpResponse.json(publicDraft(draft));
  }),

  http.delete(api('/teacher/drafts/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const draft = find(u.id, String(params.id));
    if (!draft) return fail(404, 'draft_not_found', 'Borrador no encontrado');
    if (draft.status === 'published') return fail(409, 'draft_published', 'El borrador ya se publicó', draft);
    draft.status = 'discarded';
    return HttpResponse.json({ id: draft.id, status: 'discarded' });
  }),
];
