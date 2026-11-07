import { server } from './server';
import { api } from './handlers/util';
import { db, resetDb } from './db';
import { mockPrompts } from './prompts';
import { resetMocks } from './reset';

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

it('mock student uploads follow the backend: photos and PDFs, 30 days, five a day, a prompt each, hints for homework photos', async () => {
  resetDb();
  resetMocks();
  server.listen({ onUnhandledRequest: 'error' });
  try {
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=';
    const uploadFile = (filename: string, data = png, id = `upload-${filename.replace(/[^a-z0-9]/gi, '')}-0000000000`) =>
      call('files', { method: 'POST', body: { clientUploadId: id, file: { filename, mime_type: 'image/png', file_data: `${data}${filename.replace(/[^a-z]/gi, '')}` } } });
    expect((await uploadFile('apuntes.txt')).body.errorCode).toBe('file_invalid');
    const used = db.promptCounts['u-stu-1'] ?? 0;
    const sheet = await uploadFile('tarea.png');
    expect(sheet.status).toBe(201);
    expect(sheet.body).toMatchObject({ status: 'ready', mime_type: 'image/png' });
    expect(sheet.body.expires_at - sheet.body.created_at).toBe(30 * 86_400);
    expect(db.promptCounts['u-stu-1']).toBe(used + 1);
    for (const name of ['b.png', 'c.png', 'd.png', 'e.pdf']) expect((await uploadFile(name)).status).toBe(201);
    expect((await uploadFile('f.png')).body.errorCode).toBe('upload_daily_limit');
    expect((await call('files', { as: 'docente@demo.mx' })).status).toBe(403);

    const asked = await send('¿Me ayudas con esta hoja?', { fileIds: [sheet.body.id] });
    expect(asked.body.turn.files).toEqual([{ id: sheet.body.id, filename: 'tarea.png' }]);
    expect((await call(`assistant/turns/${asked.body.turn.id}`)).body.turn.actions[0].result.answer.mode).toBe('pista');
    expect(mockPrompts[0]!.prompt).toBe('¿Me ayudas con esta hoja? [archivo]');
    expect((await send('Hola', { fileIds: ['file-de-otro'] })).body.errorCode).toBe('file_not_found');
  } finally {
    server.close();
  }
});
