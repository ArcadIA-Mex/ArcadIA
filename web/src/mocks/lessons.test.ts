import { server } from './server';
import { api } from './handlers/util';
import { db, resetDb } from './db';

async function call(path: string, { method = 'GET', body, as = 'docente@demo.mx' }: { method?: string; body?: unknown; as?: string } = {}) {
  const response = await fetch(api('/teacher/' + path), {
    method,
    headers: { Authorization: `Bearer mock.${as}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

it('mock lesson plans follow the backend contract: owner only, minutes that add up, revisions', async () => {
  resetDb();
  server.listen({ onUnhandledRequest: 'error' });
  try {
    const list = await call('lessons');
    expect(list.body.lessons.map((l: { id: string }) => l.id)).toEqual(['l-1', 'l-2']);
    expect(list.body.lessons[0].content).toBeUndefined();
    expect(list.body.lessons[0].teacherId).toBeUndefined();

    const created = await call('lessons', { method: 'POST', body: { classId: 'c-1', unitId: 'c-1-u2', minutes: 45, lessonDate: '2026-11-10' } });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ classId: 'c-1', topic: 'Proporcionalidad directa', minutes: 45, lessonDate: '2026-11-10', revision: 1 });
    const { inicio, desarrollo, cierre } = created.body.content.sections;
    expect(inicio.minutes + desarrollo.minutes + cierre.minutes).toBe(45);
    expect(desarrollo.fuentes[0]).toMatchObject({ pagina: 97 });

    for (const [body, errorCode] of [
      [{ classId: 'c-3', topic: 'Ética', minutes: 50 }, 'class_not_found'],
      [{ classId: 'c-1', topic: 'Ecuaciones', minutes: 20 }, 'lesson_invalid'],
      [{ classId: 'c-1', minutes: 50 }, 'lesson_topic_required'],
      [{ classId: 'c-1', unitId: 'c-2-u1', minutes: 50 }, 'lesson_unit_invalid'],
    ] as const) {
      expect((await call('lessons', { method: 'POST', body })).body.errorCode).toBe(errorCode);
    }
    expect((await call('lessons/l-1', { as: 'estudiante@demo.mx' })).status).toBe(403);
    db.lessons[0]!.teacherId = 'u-doc-2';
    expect((await call('lessons/l-1')).status).toBe(404);
    db.lessons[0]!.teacherId = 'u-doc-1';

    const id = created.body.id;
    const content = created.body.content;
    const saved = await call(`lessons/${id}`, { method: 'PUT', body: { revision: 1, content: { ...content, objective: 'Otro objetivo.' }, title: 'Tablas' } });
    expect(saved.body).toMatchObject({ revision: 2, title: 'Tablas', content: { objective: 'Otro objetivo.' } });
    const stale = await call(`lessons/${id}`, { method: 'PUT', body: { revision: 1, content } });
    expect(stale).toMatchObject({ status: 409, body: { errorCode: 'lesson_changed', lesson: { revision: 2 } } });
    const offBy = await call(`lessons/${id}`, { method: 'PUT', body: { revision: 2, content, minutes: 50 } });
    expect(offBy).toMatchObject({ status: 400, body: { errorCode: 'lesson_invalid' } });

    expect((await call(`lessons/${id}/hide`, { method: 'POST' })).body).toEqual({ id, hidden: true });
    expect((await call(`lessons/${id}`)).status).toBe(404);
  } finally {
    server.close();
  }
});
