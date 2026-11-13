import { server } from './server';
import { api } from './handlers/util';
import { resetMocks } from './reset';

const utf8Base64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

async function call(path: string, body: unknown) {
  const response = await fetch(api('/teacher/' + path), {
    method: 'POST',
    headers: { Authorization: 'Bearer mock.docente@demo.mx', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

it('mock generation grounds on the teacher\'s own files and rejects unknown ones', async () => {
  resetMocks();
  server.listen({ onUnhandledRequest: 'error' });
  try {
    const text = 'La fotosíntesis ocurre en el cloroplasto y libera oxígeno.';
    const file = await call('files', { clientUploadId: 'client-upload-grounding-1', file: { filename: 'plantas.txt', mime_type: 'text/plain', file_data: utf8Base64(text) } });
    expect(file.status).toBe(201);
    const fileId = file.body.id as string;
    const source = { fileId, libro: 'plantas.txt', materia: 'Saberes y pensamiento científico', pagina: null, excerpt: text };

    const assignment = await call('assignments/generate', { classId: 'c-1', prompt: 'Preguntas de repaso', fileIds: [fileId] });
    expect(assignment.status).toBe(200);
    expect(assignment.body.books).toEqual(['plantas.txt']);
    expect(assignment.body.files).toEqual([{ id: fileId, filename: 'plantas.txt' }]);
    for (const question of assignment.body.questions) expect(question.fuentes).toEqual([source]);

    const quiz = await call('quiz', { classId: 'c-1', topic: 'Fotosíntesis', questions: 3, fileIds: [fileId] });
    expect(quiz.status).toBe(200);
    expect(quiz.body.fuentes).toEqual([source]);

    // Without files nothing changes.
    expect((await call('quiz', { classId: 'c-1', topic: 'Fotosíntesis', questions: 3 })).body.fuentes).toBeUndefined();

    for (const fileIds of [['file-unknown'], [fileId, 'file-unknown']]) {
      expect((await call('assignments/generate', { classId: 'c-1', prompt: 'Repaso', fileIds })).body.errorCode).toBe('file_not_found');
      expect((await call('quiz', { classId: 'c-1', topic: 'Repaso', fileIds })).body.errorCode).toBe('file_not_found');
    }
    expect((await call('quiz', { classId: 'c-1', topic: 'Repaso', fileIds: 'nope' })).body.errorCode).toBe('file_ids_invalid');
  } finally {
    server.close();
  }
});
