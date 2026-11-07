import { server } from './server';
import { api } from './handlers/util';
import { db, resetDb } from './db';

const QUESTION = { pregunta: '¿2 + 2?', opciones: ['3', '4'], respuesta: '4', explicacion: '' };
const quiz = (title: string) => ({ version: 1, title, questions: [QUESTION], timeLimitMinutes: null });

async function call(path: string, { method = 'GET', body, as = 'docente@demo.mx' }: { method?: string; body?: unknown; as?: string } = {}) {
  const response = await fetch(api('/teacher/' + path), {
    method,
    headers: { Authorization: `Bearer mock.${as}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

it('mock drafts follow the backend contract: owner only, revisions, publish once', async () => {
  resetDb();
  server.listen({ onUnhandledRequest: 'error' });
  try {
    const created = await call('drafts', { method: 'POST', body: { classId: 'c-1', kind: 'cuestionario', content: quiz('Sumas') } });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ kind: 'cuestionario', status: 'draft', revision: 1, title: 'Sumas', published: null });
    expect(created.body.teacherId).toBeUndefined();
    const id = created.body.id;

    expect((await call(`drafts/${id}`, { as: 'estudiante@demo.mx' })).status).toBe(403);
    // Another teacher's draft is not found.
    const owner = db.drafts[0]!.teacherId;
    db.drafts[0]!.teacherId = 'u-doc-2';
    expect((await call(`drafts/${id}`)).status).toBe(404);
    db.drafts[0]!.teacherId = owner;
    expect((await call('drafts', { method: 'POST', body: { classId: 'c-3', kind: 'tarea', content: quiz('x') } })).status).toBe(404);

    expect((await call(`drafts/${id}`, { method: 'PUT', body: { revision: 1, content: quiz('Restas') } })).body.revision).toBe(2);
    const stale = await call(`drafts/${id}`, { method: 'PUT', body: { revision: 1, content: quiz('Otra') } });
    expect(stale).toMatchObject({ status: 409, body: { errorCode: 'draft_changed', draft: { title: 'Restas' } } });

    const published = await call('quizzes/publish', { method: 'POST', body: { classId: 'c-1', questions: [QUESTION], draftId: id } });
    expect(published.status).toBe(200);
    expect((await call(`drafts/${id}`)).body).toMatchObject({ status: 'published', published: { kind: 'quiz', id: published.body.id } });
    const again = await call('quizzes/publish', { method: 'POST', body: { classId: 'c-1', questions: [QUESTION], draftId: id } });
    expect(again).toMatchObject({ status: 409, body: { errorCode: 'draft_published' } });
    expect((await call('drafts')).body.drafts).toEqual([]);
    expect((await call('drafts?status=published')).body.drafts.map((d: { id: string }) => d.id)).toEqual([id]);
  } finally {
    server.close();
  }
});
