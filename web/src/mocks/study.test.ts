import { server } from './server';
import { api } from './handlers/util';
import { db, resetDb } from './db';

async function call(path: string, { method = 'GET', body, as = 'estudiante@demo.mx' }: { method?: string; body?: unknown; as?: string } = {}) {
  const response = await fetch(api('/student/' + path), {
    method,
    headers: { Authorization: `Bearer mock.${as}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

const SABERES = 'Saberes y pensamiento científico';

it('mock study items follow the backend contract: private, quota, open work, revisions, attempts', async () => {
  resetDb();
  server.listen({ onUnhandledRequest: 'error' });
  try {
    const list = await call('study');
    expect(list.body.items.map((i: { id: string }) => i.id)).toEqual(['st-2', 'st-1', 'st-3']);
    expect(list.body.items[0]).toMatchObject({ kind: 'study_plan', size: 3 });
    expect(list.body.items[0].content).toBeUndefined();
    expect(list.body.items[0].studentId).toBeUndefined();
    expect((await call('study/st-1', { as: 'docente@demo.mx' })).status).toBe(403);

    const used = db.promptCounts['u-stu-1'] ?? 0;
    const quiz = await call('study', { method: 'POST', body: { kind: 'practice_quiz', subject: SABERES, sectionId: 'c-1-u1s1' } });
    expect(quiz.status).toBe(201);
    expect(quiz.body.promptsUsedToday).toBe(used + 1);
    const stems = quiz.body.item.content.questions.map((q: { question: string }) => q.question);
    // The demo's open quiz and assignment ask these; practice never repeats them.
    expect(stems).not.toContain('¿Cuál es el valor de x en x + 7 = 12?');
    expect(stems).not.toContain('¿Cuál es el valor de x en 3x + 5 = 20?');
    expect(stems).toHaveLength(5);

    const plan = await call('study', { method: 'POST', body: { kind: 'study_plan', subject: SABERES, topic: 'Ecuaciones' } });
    expect(plan.body.item.content.days[0].tasks[0].link).toMatchObject({ type: 'student_work', title: 'Ecuaciones lineales: práctica' });

    for (const [body, errorCode] of [
      [{ kind: 'mapa', subject: SABERES, topic: 'Ecuaciones' }, 'study_invalid'],
      [{ kind: 'flashcards', subject: 'Lenguajes', topic: 'Ecuaciones' }, 'study_subject_not_found'],
      [{ kind: 'flashcards', subject: SABERES, sectionId: 'c-2-u1' }, 'study_section_not_found'],
      [{ kind: 'flashcards', subject: SABERES }, 'study_topic_required'],
      [{ kind: 'flashcards', subject: SABERES, topic: 'Criptomonedas' }, 'book_topic_not_in_index'],
    ] as const) {
      expect((await call('study', { method: 'POST', body })).body.errorCode).toBe(errorCode);
    }
    expect(db.promptCounts['u-stu-1']).toBe(used + 2);

    db.studyItems[0]!.studentId = 's-2';
    expect((await call('study/st-1')).status).toBe(404);
    db.studyItems[0]!.studentId = 'u-stu-1';

    const item = (await call('study/st-1')).body;
    const saved = await call('study/st-1', { method: 'PUT', body: { revision: 1, content: { ...item.content, cards: item.content.cards.slice(0, 2) }, title: 'Mis tarjetas' } });
    expect(saved.body).toMatchObject({ revision: 2, title: 'Mis tarjetas' });
    const stale = await call('study/st-1', { method: 'PUT', body: { revision: 1, content: item.content } });
    expect(stale).toMatchObject({ status: 409, body: { errorCode: 'study_changed', item: { revision: 2 } } });
    expect((await call('study/st-1', { method: 'PUT', body: { revision: 2, content: { version: 1, topic: '', cards: [] } } })).status).toBe(400);

    const attempt = await call('study/st-3/attempt', { method: 'POST', body: { answers: ['45 pesos', '30', 'No'] } });
    expect(attempt.body.lastAttempt).toMatchObject({ score: 3, total: 3 });
    expect((await call('study/st-2/attempt', { method: 'POST', body: {} })).body.errorCode).toBe('study_attempt_unsupported');

    expect((await call('study/st-3/hide', { method: 'POST' })).body).toEqual({ id: 'st-3', hidden: true });
    expect((await call('study/st-3')).status).toBe(404);
  } finally {
    server.close();
  }
});
