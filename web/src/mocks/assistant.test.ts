import { server } from './server';
import { api } from './handlers/util';
import { resetDb } from './db';

async function call(path: string, body?: unknown) {
  const response = await fetch(api('/teacher/' + path), {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: 'Bearer mock.docente@demo.mx', 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

it('the mock assistant answers 202, finishes on poll, creates only a draft and repeats nothing', async () => {
  resetDb();
  server.listen({ onUnhandledRequest: 'error' });
  try {
    const message = { clientMessageId: 'mock-message-1', chatId: 'chat-mock', message: 'Haz un cuestionario de triángulos', classId: 'c-1', language: 'es' };
    const first = await call('assistant', message);
    expect(first.status).toBe(202);
    expect(first.body.turn).toMatchObject({ status: 'executing', actions: [{ intent: 'create_quiz', status: 'processing', assumptions: { classId: 'c-1' } }] });

    const polled = await call(`assistant/turns/${first.body.turn.id}`);
    expect(polled.status).toBe(200);
    const resource = polled.body.turn.actions[0].result.resource;
    expect(resource).toMatchObject({ type: 'assessment_draft', kind: 'cuestionario' });
    expect((await call(`drafts/${resource.id}`)).body).toMatchObject({ origin: 'assistant', status: 'draft' });

    expect((await call('assistant', message)).body.turn.id).toBe(first.body.turn.id);
    expect((await call('drafts')).body.drafts).toHaveLength(1);
    expect((await call('assistant/turns?chatId=chat-mock')).body.turns).toHaveLength(1);

    const ambiguous = await call('assistant', { ...message, clientMessageId: 'mock-message-2', message: 'Haz una actividad' });
    expect(ambiguous.body.turn).toMatchObject({ status: 'clarify', actions: [] });
  } finally {
    server.close();
  }
});
