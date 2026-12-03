import { server } from './server';
import { api } from './handlers/util';
import { resetMocks } from './reset';

const teacher = 'Bearer mock.docente@demo.mx';
/** Base64 of the UTF-8 bytes, as readFileAsBase64 produces for a real file. */
const utf8Base64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

async function request(path: string, init: { method?: string; body?: unknown; auth?: string } = {}) {
  const response = await fetch(api('/teacher/files' + path), {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: { Authorization: init.auth ?? teacher, 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  return { status: response.status, json: await response.json() };
}

it('mirrors the private file routes: dedupe, preview only, owner scoping and delete', async () => {
  resetMocks();
  server.listen({ onUnhandledRequest: 'error' });
  try {
    const text = 'Guía de lectura. '.repeat(60).trim();
    const upload = (clientUploadId: string, filename = 'guia.txt', data = utf8Base64(text)) =>
      request('', { body: { clientUploadId, file: { filename, mime_type: 'text/plain', file_data: data } } });

    const created = await upload('client-upload-0001');
    expect(created.status).toBe(201);
    expect(created.json).toMatchObject({ status: 'ready', char_count: text.length, mime_type: 'text/plain' });
    expect((await upload('client-upload-0001')).json.id).toBe(created.json.id);
    expect((await upload('client-upload-0002', 'copia.txt')).json.id).toBe(created.json.id);
    expect((await upload('client-upload-0001', 'guia.txt', btoa('otro'))).status).toBe(409);
    expect((await upload('short')).status).toBe(400);
    expect((await upload('client-upload-0003', 'tarea corrupto.pdf', btoa('x'))).json).toMatchObject({ status: 'failed', error_code: 'file_unreadable' });

    const list = await request('');
    expect(list.json.files).toHaveLength(2);
    expect(list.json.limit).toBe(50);
    const detail = await request('/' + created.json.id);
    expect(detail.json.preview).toBe(text.slice(0, 600));
    for (const body of [created.json, list.json, detail.json]) expect(JSON.stringify(body)).not.toMatch(/text_content|"text"|"bytes"|"owner"/);

    expect((await request('/' + created.json.id, { auth: 'Bearer mock.estudiante@demo.mx' })).status).toBe(403);
    expect((await request('/' + created.json.id + '/hide', { method: 'POST' })).json).toEqual({ id: created.json.id, hidden: true });
    expect((await request('/' + created.json.id)).status).toBe(404);
  } finally {
    server.close();
    resetMocks();
  }
});
