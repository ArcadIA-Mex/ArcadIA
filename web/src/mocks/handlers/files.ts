import {
  MAX_USER_FILES,
  USER_FILE_EXTENSIONS,
  USER_FILE_PREVIEW_CHARS,
  type UploadUserFileRequest,
  type UserFile,
  type UserFileDetail,
  type UserFileList,
} from '@shared/files/contract';
import { http, HttpResponse } from 'msw';
import { api, isResponse, latency, newId, nowS, requireRole } from './util';

/** A stored mock file. `text` and `bytes` stay here, like the server keeps them out of responses. */
interface MockUserFile extends UserFile {
  owner: string;
  text: string;
  bytes: string;
}

let files: MockUserFile[] = [];

/** Tests call this through resetMocks(). */
export function resetFileMocks() {
  files = [];
}

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
  md: 'text/markdown',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

const fail = (status: number, errorCode: string, error: string) => HttpResponse.json({ error, errorCode }, { status });
const notFound = () => fail(404, 'file_not_found', 'Archivo no encontrado');

function summary(file: MockUserFile): UserFile {
  const { owner: _owner, text: _text, bytes: _bytes, ...rest } = file;
  return rest;
}

function decode(base64: string): string {
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))).trim();
  } catch {
    return '';
  }
}

/**
 * A teacher's ready files for generation, like the server's loadFileTexts. Anything
 * else (someone else's file, a failed one, an unknown id) is reported as missing.
 */
export function mockSourceFiles(ownerId: string, ids: string[]) {
  const ready = ids.map((id) => files.find((f) => f.id === id && f.owner === ownerId && f.status === 'ready'));
  return {
    files: ready.filter((f): f is MockUserFile => !!f).map(({ id, filename, text }) => ({ id, filename, text })),
    missing: ids.filter((_, i) => !ready[i]),
  };
}

/** The 404 or 400 the generate routes return for bad `fileIds`, or the files to ground on. */
export function mockFileSource(ownerId: string, fileIds: unknown): Response | ReturnType<typeof mockSourceFiles>['files'] {
  if (fileIds === undefined || fileIds === null) return [];
  if (!Array.isArray(fileIds) || fileIds.length > 10 || !fileIds.every((id) => typeof id === 'string' && id)) {
    return fail(400, 'file_ids_invalid', 'Lista de archivos no válida.');
  }
  const { files: found, missing } = mockSourceFiles(ownerId, [...new Set(fileIds as string[])]);
  return missing.length ? notFound() : found;
}

/** A file passage in the shape of a textbook source; `libro` holds the filename. */
export const mockFileSourceRef = (file: { id: string; filename: string; text: string }, subject: string) =>
  ({ fileId: file.id, libro: file.filename, materia: subject, pagina: null, excerpt: file.text.slice(0, 400) });

export const fileHandlers = [
  http.post(api('/teacher/files'), async ({ request }) => {
    const user = requireRole(request, 'docente');
    if (isResponse(user)) return user;
    await latency(600);
    const body = (await request.json().catch(() => null)) as Partial<UploadUserFileRequest> | null;
    const filename = body?.file?.filename?.trim() ?? '';
    const extension = filename.includes('.') ? filename.split('.').pop()!.toLowerCase() : '';
    const data = body?.file?.file_data ?? '';
    if (!body || typeof body.clientUploadId !== 'string' || !/^[A-Za-z0-9-]{16,80}$/.test(body.clientUploadId)
      || !filename || !(USER_FILE_EXTENSIONS as readonly string[]).includes(extension) || !data) {
      return fail(400, 'file_invalid', 'Archivo no válido. Usa PDF, DOCX, TXT, MD o imagen (JPG, PNG, WEBP) de hasta 10 MB.');
    }
    const mine = files.filter((f) => f.owner === user.id);
    const sameId = mine.find((f) => f.client_upload_id === body.clientUploadId);
    if (sameId && sameId.bytes !== data) return fail(409, 'file_upload_conflict', 'Ese identificador de subida ya se usó con otro archivo.');
    const existing = sameId ?? mine.find((f) => f.bytes === data);
    if (existing) return HttpResponse.json(summary(existing));
    if (mine.length >= MAX_USER_FILES) {
      return fail(409, 'file_quota_exceeded', 'Alcanzaste el límite de archivos. Elimina alguno para subir otro.');
    }
    // A name containing "corrupto" exercises the failed state in the demo.
    const broken = /corrupto/i.test(filename);
    const text = broken ? '' : extension === 'txt' || extension === 'md' ? decode(data) : `Texto extraído de ${filename} (demostración).`;
    const file: MockUserFile = {
      id: newId('file'),
      client_upload_id: body.clientUploadId,
      filename,
      mime_type: MIME[extension]!,
      size_bytes: Math.floor((data.length * 3) / 4),
      status: broken || !text ? 'failed' : 'ready',
      error_code: broken ? 'file_unreadable' : text ? null : 'file_empty',
      char_count: text.length,
      created_at: nowS(),
      expires_at: null,
      owner: user.id,
      text,
      bytes: data,
    };
    files.push(file);
    return HttpResponse.json(summary(file), { status: 201 });
  }),

  http.get(api('/teacher/files'), async ({ request }) => {
    const user = requireRole(request, 'docente');
    if (isResponse(user)) return user;
    await latency();
    const list: UserFileList = {
      files: files.filter((f) => f.owner === user.id).sort((a, b) => b.created_at - a.created_at).map(summary),
      limit: MAX_USER_FILES,
    };
    return HttpResponse.json(list);
  }),

  http.get(api('/teacher/files/:id'), async ({ request, params }) => {
    const user = requireRole(request, 'docente');
    if (isResponse(user)) return user;
    await latency();
    const file = files.find((f) => f.id === params.id && f.owner === user.id);
    if (!file) return notFound();
    const detail: UserFileDetail = { ...summary(file), preview: file.status === 'ready' ? file.text.slice(0, USER_FILE_PREVIEW_CHARS) : '' };
    return HttpResponse.json(detail);
  }),

  http.delete(api('/teacher/files/:id'), async ({ request, params }) => {
    const user = requireRole(request, 'docente');
    if (isResponse(user)) return user;
    await latency();
    const before = files.length;
    files = files.filter((f) => !(f.id === params.id && f.owner === user.id));
    return files.length < before ? HttpResponse.json({ ok: true }) : notFound();
  }),
];
