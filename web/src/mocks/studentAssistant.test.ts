import { server } from './server';
import { api } from './handlers/util';
import { db, resetDb } from './db';
import { mockPrompts } from './prompts';

let sequence = 0;
async function call(path: string, { method = 'GET', body, as = 'estudiante@demo.mx' }: { method?: string; body?: unknown; as?: string } = {}) {
  const response = await fetch(api('/student/' + path), {
    method,
    headers: { Authorization: `Bearer mock.${as}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}
const send = (message: string, extra: Record<string, unknown> = {}) => call('assistant', {
  method: 'POST',
  body: { clientMessageId: `mock-student-${++sequence}-abc`, chatId: 'mock-chat', message, subject: 'Saberes y pensamiento científico', language: 'es', ...extra },
});

it('the mock student assistant follows the backend: 202 then poll, quota, refusals, hints, study items and Monitor', async () => {
  resetDb();
  server.listen({ onUnhandledRequest: 'error' });
  try {
    const used = db.promptCounts['u-stu-1'] ?? 0;
    const created = await send('Hazme tarjetas de triángulos');
    expect(created.status).toBe(202);
    expect(created.body.quota).toEqual({ used: used + 1, limit: 30 });
    const polled = await call(`assistant/turns/${created.body.turn.id}`);
    expect(polled.status).toBe(200);
    const [action] = polled.body.turn.actions;
    expect(action).toMatchObject({ intent: 'create_flashcards', status: 'completed', result: { resource: { type: 'study_item', kind: 'flashcards' } } });
    expect(db.studyItems.some(i => i.id === action.result.resource.id && i.studentId === 'u-stu-1')).toBe(true);
    // The teacher's demo Monitor sees the question, as planifica.
    expect(mockPrompts[0]).toMatchObject({ student_id: 'u-stu-1', agent: 'planifica', prompt: 'Hazme tarjetas de triángulos' });

    const refused = await send('Recomiéndame un videojuego');
    expect(refused.body.turn).toMatchObject({ status: 'failed', errorCode: 'out_of_scope' });
    expect(refused.body.quota.used).toBe(used + 1);

    const hint = await send('¿Cuál es el valor de x en x + 7 = 12?');
    const hinted = await call(`assistant/turns/${hint.body.turn.id}`);
    expect(hinted.body.turn.actions[0].result.answer.mode).toBe('pista');

    const fromWork = await send('¿Me ayudas?', { contextKey: 'work:q-1' });
    expect(fromWork.body.turn.context.workId).toBe('q-1');
    expect((await call(`assistant/turns/${fromWork.body.turn.id}`)).body.turn.actions[0].result.answer.mode).toBe('pista');

    expect((await send('Hola', { sectionId: 'c-2-u1' })).body.errorCode).toBe('section_not_found');
    expect((await send('Hola', { contextKey: 'work:a-99' })).body.errorCode).toBe('work_not_found');
    expect((await call('assistant', { method: 'POST', body: {}, as: 'docente@demo.mx' })).status).toBe(403);

    const list = await call('assistant/turns?chatId=mock-chat');
    expect(list.body.turns.length).toBeGreaterThanOrEqual(4);
  } finally {
    server.close();
  }
});
