import { server } from './server';
import { api } from './handlers/util';
import { resetDb } from './db';
import { resetMocks } from './reset';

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

it('the mock assistant makes lesson plans, edits what the chat made, opens resources and checks files', async () => {
  resetMocks();
  server.listen({ onUnhandledRequest: 'error' });
  try {
    const turn = async (clientMessageId: string, text: string, extra: Record<string, unknown> = {}) => {
      const sent = await call('assistant', { clientMessageId, chatId: 'chat-plan', message: text, classId: 'c-1', language: 'es', ...extra });
      return sent.status === 202 ? (await call(`assistant/turns/${sent.body.turn.id}`)).body.turn : sent.body.turn ?? sent.body;
    };
    const plan = await turn('mock-plan-1', 'Haz un plan de clase de triángulos de 45 minutos');
    expect(plan.actions[0]).toMatchObject({ intent: 'create_lesson_plan', status: 'completed', result: { resource: { type: 'lesson_plan' }, minutes: 45 } });
    const planId = plan.actions[0].result.resource.id;
    expect((await call(`lessons/${planId}`)).body).toMatchObject({ minutes: 45, revision: 1 });

    const edited = await turn('mock-plan-2', 'Hazlo con más trabajo en equipo');
    expect(edited.actions[0]).toMatchObject({ intent: 'edit_resource', status: 'completed', result: { resource: { type: 'lesson_plan', id: planId }, change: 'rewrite' } });
    expect((await call(`lessons/${planId}`)).body.revision).toBe(2);

    const opened = await turn('mock-plan-3', 'Abre mi plan de triángulos');
    expect(opened.actions[0]).toMatchObject({ intent: 'open_resource', status: 'completed', result: { resource: { type: 'lesson_plan', id: planId } } });

    const missing = await turn('mock-plan-4', 'Haz un cuestionario con mi archivo', { fileIds: ['file-unknown'] });
    expect(missing).toMatchObject({ errorCode: 'file_not_found' });
    expect((await call('lessons')).body.lessons.filter((l: { id: string }) => l.id === planId)).toHaveLength(1);
  } finally {
    server.close();
  }
});
