import {
  MAX_USER_FILES,
  STUDENT_DAILY_UPLOADS,
  STUDENT_FILE_DAYS,
  STUDENT_FILE_EXTENSIONS,
  USER_FILE_EXTENSIONS,
  USER_FILE_PREVIEW_CHARS,
  type UploadUserFileRequest,
  type UserFile,
  type UserFileDetail,
  type UserFileList,
} from '@shared/files/contract';
import { http, HttpResponse } from 'msw';
import { db } from '../db';
import { capFor } from './learning';
import { api, isResponse, latency, newId, nowS, requireRole } from './util';

/** A stored mock file. `text` and `bytes` stay here, like the server keeps them out of responses. */
interface MockUserFile extends UserFile {
  owner: string;
  text: string;
  bytes: string;
}

let files: MockUserFile[] = [];
/** New uploads per student today; deleting a file doesn't give one back, like the backend's prompt log. */
let studentUploads = new Map<string, number>();

/** Tests call this through resetMocks(). */
export function resetFileMocks() {
  files = [];
  studentUploads = new Map();
}

/** A student's demo photo named like homework reads as the demo's open quiz question, so hints can be tried. */
const studentText = (filename: string) => /tarea|hoja|ejercicio/i.test(filename)
  ? 'Cuestionario 3. Pregunta 1: ¿Cuál es el valor de x en x + 7 = 12?'
  : `Texto extraído de ${filename} (demostración).`;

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

/** The file routes of one role. Students: photos and PDFs, kept 30 days, five new a day, each costing a prompt. */
const fileRoutes = (role: 'docente' | 'estudiante') => {
  const base = role === 'docente' ? '/teacher/files' : '/student/files';
  const student = role === 'estudiante';
  const extensions: readonly string[] = student ? STUDENT_FILE_EXTENSIONS : USER_FILE_EXTENSIONS;
  return [
  http.post(api(base), async ({ request }) => {
    const user = requireRole(request, role);
    if (isResponse(user)) return user;
    await latency(600);
    const body = (await request.json().catch(() => null)) as Partial<UploadUserFileRequest> | null;
    const filename = body?.file?.filename?.trim() ?? '';
    const extension = filename.includes('.') ? filename.split('.').pop()!.toLowerCase() : '';
    const data = body?.file?.file_data ?? '';
    if (!body || typeof body.clientUploadId !== 'string' || !/^[A-Za-z0-9-]{16,80}$/.test(body.clientUploadId)
      || !filename || !extensions.includes(extension) || !data) {
      return fail(400, 'file_invalid', student ? 'Sube una foto (JPG o PNG) o un PDF de hasta 10 MB.' : 'Archivo no válido. Usa PDF, DOCX, TXT, MD o imagen (JPG, PNG, WEBP) de hasta 10 MB.');
    }
    const mine = files.filter((f) => f.owner === user.id);
    const sameId = mine.find((f) => f.client_upload_id === body.clientUploadId);
    if (sameId && sameId.bytes !== data) return fail(409, 'file_upload_conflict', 'Ese identificador de subida ya se usó con otro archivo.');
    const existing = sameId ?? mine.find((f) => f.bytes === data);
    if (existing) return HttpResponse.json(summary(existing));
    if (mine.length >= MAX_USER_FILES) {
      return fail(409, 'file_quota_exceeded', 'Alcanzaste el límite de archivos. Elimina alguno para subir otro.');
    }
    if (student) {
      if ((studentUploads.get(user.id) ?? 0) >= STUDENT_DAILY_UPLOADS) return fail(429, 'upload_daily_limit', `Puedes subir ${STUDENT_DAILY_UPLOADS} archivos al día. Intenta mañana.`);
      if ((db.promptCounts[user.id] ?? 0) >= capFor(user.id).daily) return fail(429, 'daily_limit', 'Alcanzaste el límite diario de consultas. Intenta mañana.');
    }
    // A name containing "corrupto" exercises the failed state in the demo.
    const broken = /corrupto/i.test(filename);
    const text = broken ? '' : extension === 'txt' || extension === 'md' ? decode(data) : student ? studentText(filename) : `Texto extraído de ${filename} (demostración).`;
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
      expires_at: student ? nowS() + STUDENT_FILE_DAYS * 86_400 : null,
      owner: user.id,
      text,
      bytes: data,
    };
    files.push(file);
    if (student && file.status === 'ready') {
      studentUploads.set(user.id, (studentUploads.get(user.id) ?? 0) + 1);
      db.promptCounts[user.id] = (db.promptCounts[user.id] ?? 0) + 1;
    }
    return HttpResponse.json(summary(file), { status: 201 });
  }),

  http.get(api(base), async ({ request }) => {
    const user = requireRole(request, role);
    if (isResponse(user)) return user;
    await latency();
    const list: UserFileList = {
      files: files.filter((f) => f.owner === user.id).sort((a, b) => b.created_at - a.created_at).map(summary),
      limit: MAX_USER_FILES,
    };
    return HttpResponse.json(list);
  }),

  http.get(api(`${base}/:id`), async ({ request, params }) => {
    const user = requireRole(request, role);
    if (isResponse(user)) return user;
    await latency();
    const file = files.find((f) => f.id === params.id && f.owner === user.id);
    if (!file) return notFound();
    const detail: UserFileDetail = { ...summary(file), preview: file.status === 'ready' ? file.text.slice(0, USER_FILE_PREVIEW_CHARS) : '' };
    return HttpResponse.json(detail);
  }),

  http.post(api(`${base}/:id/hide`), async ({ request, params }) => {
    const user = requireRole(request, role);
    if (isResponse(user)) return user;
    await latency();
    const before = files.length;
    files = files.filter((f) => !(f.id === params.id && f.owner === user.id));
    return files.length < before ? HttpResponse.json({ id: String(params.id), hidden: true }) : notFound();
  }),
  ];
};

export const fileHandlers = [...fileRoutes('docente'), ...fileRoutes('estudiante')];
