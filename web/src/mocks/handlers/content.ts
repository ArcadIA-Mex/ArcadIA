import { http, HttpResponse } from 'msw';
import type { ClassNote } from '@/api';
import type { BatchDocument, BatchSession, TeacherMaterial, TextbookRequest } from '@/api/proposed';
import type { MockBatchDoc, MockMaterial } from '../db';
import { db } from '../db';
import { createJob, fileStore } from './files';
import { AI_DRAFT_CAP } from './grading';
import { api, badRequest, forbidden, isResponse, latency, newId, notFound, nowS, requireRole, userFromRequest } from './util';

const MATERIAL_QUOTA = 500 * 1024 * 1024;
const MAX_BATCH = 40;

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z]/g, ' ');

function publicDoc(d: MockBatchDoc): BatchDocument {
  const st = d.student_id ? db.students.find((s) => s.id === d.student_id) : null;
  return {
    id: d.id, filename: d.filename, student_id: d.student_id, student_name: st ? `${st.nombre} ${st.apellido}` : null, match_status: d.match_status,
    status: d.status, ai_score: d.ai_score, ai_feedback: d.ai_feedback, error_message: d.error_message, low_confidence: d.low_confidence,
    plagiarism: d.plagiarism, job_id: d.job_id,
  };
}

function matchStudent(filename: string, rosterIds: string[]) {
  const f = norm(filename);
  return db.students.find((s) => rosterIds.includes(s.id) && norm(s.apellido.split(' ')[0]!).trim() && f.includes(norm(s.apellido.split(' ')[0]!).trim()) && f.includes(norm(s.nombre).trim()))?.id ?? null;
}

/** Grade one document and, when it belongs to a student, store the result as a review draft (US-01 → US-03). */
function gradeDoc(d: MockBatchDoc) {
  if (/error|corrupt/i.test(d.filename)) {
    d.status = 'error';
    d.error_message = 'No se pudo leer el archivo. Revisa que no esté dañado y reinténtalo.';
    return;
  }
  const a = db.assignments.find((x) => x.id === d.assignment_id)!;
  const cap = Math.floor(a.max_score * AI_DRAFT_CAP);
  const score = Math.min(cap, 50 + (d.filename.length * 7) % 31);
  d.status = 'graded';
  d.ai_score = score;
  d.ai_feedback = 'Tu trabajo aborda el tema principal y usa ejemplos del libro. Para mejorar, desarrolla más la conclusión y revisa la ortografía.';
  d.low_confidence = /\.(jpe?g|png)$/i.test(d.filename);
  d.plagiarism = /copia|copy/i.test(d.filename)
    ? { status: 'possible_match', source: 'es.wikipedia.org/wiki/Independencia_de_México' }
    : { status: 'clear', source: null };
  if (d.student_id) {
    const existing = db.submissions.find((s) => s.assignment_id === a.id && s.student_id === d.student_id);
    const review = { status: 'draft' as const, original_ai_score: score, score, bonus_points: 0, feedback: d.ai_feedback, criteria: null, approved_at: null, released_at: null };
    if (existing) {
      if (existing.review.status !== 'released') existing.review = review;
    } else {
      db.submissions.push({ id: newId('sub'), assignment_id: a.id, student_id: d.student_id, content: `Archivo entregado: ${d.filename}`, submitted_at: nowS(), review });
    }
  }
}

function startGrading(docs: MockBatchDoc[]) {
  const job = createJob('bulk_grading', docs.length, {
    onStep: (step) => {
      const d = docs[step - 1];
      if (d) gradeDoc(d);
    },
  });
  docs.forEach((d) => {
    d.status = 'grading';
    d.job_id = job.jobId;
  });
  return job;
}

function publicMaterial(m: MockMaterial, q?: string): TeacherMaterial {
  const { text, teacher_id: _t, ...rest } = m;
  const idx = q ? norm(text).indexOf(norm(q).trim()) : -1;
  return { ...rest, snippet: idx >= 0 ? `…${text.slice(Math.max(0, idx - 30), idx + 60)}…` : null };
}

function publicRequest(r: (typeof db.textbookRequests)[number]): TextbookRequest {
  const { school_id: _s, ...rest } = r;
  return rest;
}

function requireStaff(request: Request) {
  const u = userFromRequest(request) as ({ isPlatformStaff?: boolean } & ReturnType<typeof userFromRequest>) | null;
  if (!u) return HttpResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!u.isPlatformStaff) return forbidden();
  return u;
}

export const contentHandlers = [
  // ── US-01 batch grading ───────────────────────────────────────────────────
  http.get(api('/teacher/assignments/:id/batch'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const a = db.assignments.find((x) => x.id === params.id);
    if (!a) return notFound();
    const cls = db.classes.find((c) => c.id === a.class_id)!;
    if (!cls.teacher_ids.includes(u.id) && a.teacher_id !== u.id) return forbidden();
    const docs = db.batchDocs.filter((d) => d.assignment_id === a.id);
    const session: BatchSession = {
      assignment_id: a.id, assignment_title: a.title, max_score: a.max_score, job_id: docs.find((d) => d.status === 'grading')?.job_id ?? null,
      documents: docs.map(publicDoc),
      roster: db.students.filter((s) => cls.student_ids.includes(s.id)).map((s) => ({ id: s.id, nombre: s.nombre, apellido: s.apellido })),
    };
    return HttpResponse.json(session);
  }),

  http.post(api('/teacher/assignments/:id/batch'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const a = db.assignments.find((x) => x.id === params.id);
    if (!a) return notFound();
    const cls = db.classes.find((c) => c.id === a.class_id)!;
    const { file_ids } = (await request.json()) as { file_ids: string[] };
    if (!file_ids.length) return badRequest('Sube al menos un archivo');
    if (file_ids.length > MAX_BATCH) return badRequest(`Puedes subir hasta ${MAX_BATCH} archivos a la vez`);
    const docs: MockBatchDoc[] = [];
    for (const fid of file_ids) {
      const f = fileStore.get(fid);
      if (!f || f.status !== 'ready') return badRequest('Un archivo no terminó de subirse');
      const student = matchStudent(f.original_filename, cls.student_ids);
      docs.push({
        id: newId('bd'), assignment_id: a.id, file_id: fid, filename: f.original_filename, student_id: student, match_status: student ? 'matched' : 'unmatched',
        status: 'pending', ai_score: null, ai_feedback: null, error_message: null, low_confidence: false, plagiarism: null, job_id: null,
      });
    }
    db.batchDocs.push(...docs);
    const job = startGrading(docs);
    return HttpResponse.json({ jobId: job.jobId, status: job.status }, { status: 202 });
  }),

  http.patch(api('/teacher/batch-documents/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const d = db.batchDocs.find((x) => x.id === params.id);
    if (!d) return notFound();
    const { student_id } = (await request.json()) as { student_id: string };
    d.student_id = student_id;
    d.match_status = 'manual';
    if (d.status === 'graded') gradeDoc(d);
    return HttpResponse.json(publicDoc(d));
  }),

  http.post(api('/teacher/batch-documents/:id/retry'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const d = db.batchDocs.find((x) => x.id === params.id);
    if (!d) return notFound();
    if (d.status !== 'error') return badRequest('Solo se pueden reintentar archivos con error');
    d.filename = d.filename.replace(/error|corrupt/gi, 'reintento');
    d.error_message = null;
    const job = startGrading([d]);
    return HttpResponse.json({ jobId: job.jobId, status: job.status }, { status: 202 });
  }),

  http.delete(api('/teacher/batch-documents/:id'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    db.batchDocs = db.batchDocs.filter((x) => x.id !== params.id);
    return HttpResponse.json({ ok: true });
  }),

  http.post(api('/student/assignments/:id/upload'), async ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    const a = db.assignments.find((x) => x.id === params.id);
    if (!a || !db.classes.some((c) => c.id === a.class_id && c.student_ids.includes(u.id))) return notFound();
    if (db.submissions.some((s) => s.assignment_id === a.id && s.student_id === u.id)) return badRequest('Ya entregaste esta tarea');
    const { file_id } = (await request.json()) as { file_id: string };
    const f = fileStore.get(file_id);
    if (!f || f.status !== 'ready') return badRequest('El archivo no terminó de subirse');
    const doc: MockBatchDoc = {
      id: newId('bd'), assignment_id: a.id, file_id, filename: f.original_filename, student_id: u.id, match_status: 'matched',
      status: 'pending', ai_score: null, ai_feedback: null, error_message: null, low_confidence: false, plagiarism: null, job_id: null,
    };
    db.batchDocs.push(doc);
    db.submissions.push({
      id: newId('sub'), assignment_id: a.id, student_id: u.id, content: `Archivo entregado: ${f.original_filename}`, submitted_at: nowS(),
      review: { status: 'ungraded', original_ai_score: null, score: null, bonus_points: 0, feedback: null, criteria: null, approved_at: null, released_at: null },
    });
    const job = startGrading([doc]);
    return HttpResponse.json({ jobId: job.jobId, status: job.status }, { status: 202 });
  }),

  // ── US-04 teacher materials ───────────────────────────────────────────────
  http.get(api('/teacher/materials'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(200);
    const q = new URL(request.url).searchParams.get('q')?.trim() ?? '';
    const mine = db.materials.filter((m) => m.teacher_id === u.id).sort((a, b) => b.created_at - a.created_at);
    const rows = q ? mine.filter((m) => norm(`${m.title} ${m.filename} ${m.text}`).includes(norm(q).trim())) : mine;
    return HttpResponse.json(rows.map((m) => publicMaterial(m, q || undefined)));
  }),

  http.get(api('/teacher/materials/quota'), ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const used = db.materials.filter((m) => m.teacher_id === u.id).reduce((s, m) => s + m.size_bytes, 0);
    return HttpResponse.json({ used_bytes: used, limit_bytes: MATERIAL_QUOTA });
  }),

  http.post(api('/teacher/materials'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const body = (await request.json()) as { file_id: string; title: string; unit_id: string; class_ids: string[] };
    const f = fileStore.get(body.file_id);
    if (!f || f.status !== 'ready') return badRequest('El archivo no terminó de subirse');
    if (!body.unit_id) return badRequest('Elige la unidad del currículo');
    if (!body.class_ids.length) return badRequest('Elige al menos una clase');
    const used = db.materials.filter((m) => m.teacher_id === u.id).reduce((s, m) => s + m.size_bytes, 0);
    if (used + f.size_bytes > MATERIAL_QUOTA) return HttpResponse.json({ error: 'Llegaste a tu límite de 500 MB. Elimina materiales que ya no uses.', code: 'quota' }, { status: 413 });
    const nodes = Object.values(db.curriculum).flatMap((c) => c.books.flatMap((b) => b.disciplines.flatMap((d) => d.units.flatMap((n) => [n, ...n.children]))));
    const m: MockMaterial = {
      id: newId('m'), teacher_id: u.id, title: body.title.trim() || f.original_filename, filename: f.original_filename, mime_type: f.mime_type,
      size_bytes: f.size_bytes, unit_id: body.unit_id, unit_name: nodes.find((n) => n.id === body.unit_id)?.title ?? '', class_ids: body.class_ids,
      status: 'processing', job_id: null, created_at: nowS(), text: `Contenido extraído de ${f.original_filename}.`,
    };
    const job = createJob('material_ingestion', 3, {
      onComplete: () => {
        m.status = 'ready';
        return { material_id: m.id };
      },
    });
    m.job_id = job.jobId;
    db.materials.push(m);
    return HttpResponse.json({ material: publicMaterial(m), jobId: job.jobId, status: job.status }, { status: 202 });
  }),

  http.delete(api('/teacher/materials/:id'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const m = db.materials.find((x) => x.id === params.id);
    if (!m) return notFound();
    if (m.teacher_id !== u.id) return forbidden();
    db.materials = db.materials.filter((x) => x.id !== m.id);
    return HttpResponse.json({ ok: true });
  }),

  // ── US-12 textbook requests ───────────────────────────────────────────────
  http.get(api('/admin/textbook-requests'), async ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    await latency();
    return HttpResponse.json([...db.textbookRequests].sort((a, b) => b.created_at - a.created_at).map(publicRequest));
  }),

  http.post(api('/admin/textbook-requests'), async ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const body = (await request.json()) as { title: string; edition?: string; isbn?: string; grade?: number; subject?: string; file_id?: string };
    if (!body.title?.trim()) return badRequest('El título es obligatorio');
    if (body.isbn && !/^(97[89])?\d{9}[\dX]$/i.test(body.isbn.replace(/[-\s]/g, ''))) return badRequest('ISBN inválido');
    const r = {
      id: newId('tr'), school_id: u.schoolId, title: body.title.trim(), edition: body.edition?.trim() || null, isbn: body.isbn?.replace(/[-\s]/g, '') || null,
      grade: body.grade ?? null, subject: body.subject?.trim() || null, file_id: body.file_id ?? null, status: 'requested' as const, rejection_reason: null,
      school_name: u.schoolName, requested_by_name: `${u.nombre} ${u.apellido}`, created_at: nowS(), updated_at: nowS(), chapters: [], job_id: null,
    };
    db.textbookRequests.push(r);
    return HttpResponse.json(publicRequest(r));
  }),

  http.get(api('/staff/textbook-requests'), async ({ request }) => {
    const staff = requireStaff(request);
    if (isResponse(staff)) return staff;
    await latency();
    return HttpResponse.json(db.textbookRequests.filter((r) => r.status === 'requested' || r.status === 'ingesting').map(publicRequest));
  }),

  http.post(api('/staff/textbook-requests/:id/approve'), ({ request, params }) => {
    const staff = requireStaff(request);
    if (isResponse(staff)) return staff;
    const r = db.textbookRequests.find((x) => x.id === params.id);
    if (!r) return notFound();
    if (r.status !== 'requested') return badRequest('Esta solicitud ya fue revisada');
    r.status = 'ingesting';
    r.updated_at = nowS();
    const job = createJob('textbook_ingestion', 4, {
      onComplete: () => {
        r.status = 'ready';
        r.updated_at = nowS();
        r.chapters = [
          { title: 'Capítulo 1. Causas de la guerra', page_start: 8, page_end: 41 },
          { title: 'Capítulo 2. Desarrollo del conflicto', page_start: 42, page_end: 88 },
          { title: 'Capítulo 3. Consecuencias', page_start: 89, page_end: 130 },
        ];
        return { chapters: r.chapters.length };
      },
    });
    r.job_id = job.jobId;
    return HttpResponse.json({ ...publicRequest(r), jobId: job.jobId, status: job.status }, { status: 202 });
  }),

  http.post(api('/staff/textbook-requests/:id/reject'), async ({ request, params }) => {
    const staff = requireStaff(request);
    if (isResponse(staff)) return staff;
    const r = db.textbookRequests.find((x) => x.id === params.id);
    if (!r) return notFound();
    const { reason } = (await request.json()) as { reason: string };
    if (!reason?.trim()) return badRequest('Escribe el motivo del rechazo');
    r.status = 'rejected';
    r.rejection_reason = reason.trim();
    r.updated_at = nowS();
    return HttpResponse.json(publicRequest(r));
  }),

  // ── Class notes with R2 attachments ───────────────────────────────────────
  http.get(api('/teacher/class-notes/:classId'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(200);
    if (!db.classes.some((c) => c.id === params.classId && c.teacher_ids.includes(u.id))) return forbidden();
    const date = new URL(request.url).searchParams.get('date');
    const rows: ClassNote[] = db.notes.filter((n) => n.class_id === params.classId && (!date || n.note_date === date));
    return HttpResponse.json(rows);
  }),

  http.put(api('/teacher/class-notes/:classId'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    if (!db.classes.some((c) => c.id === params.classId && c.teacher_ids.includes(u.id))) return forbidden();
    const { note_date, content } = (await request.json()) as { note_date: string; content: string };
    let note = db.notes.find((n) => n.class_id === params.classId && n.note_date === note_date);
    if (note) {
      note.content = content;
      note.updated_at = nowS();
      return HttpResponse.json({ id: note.id, updated: true });
    }
    note = { id: newId('n'), class_id: String(params.classId), note_date, content, files: [], created_at: nowS(), updated_at: nowS() };
    db.notes.push(note);
    return HttpResponse.json({ id: note.id, updated: false });
  }),

  http.post(api('/teacher/class-notes/:classId/attachments'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    if (!db.classes.some((c) => c.id === params.classId && c.teacher_ids.includes(u.id))) return forbidden();
    const { note_date, file_id } = (await request.json()) as { note_date: string; file_id: string };
    const f = fileStore.get(file_id);
    if (!f || f.status !== 'ready') return badRequest('El archivo no terminó de subirse');
    let note = db.notes.find((n) => n.class_id === params.classId && n.note_date === note_date);
    if (!note) {
      note = { id: newId('n'), class_id: String(params.classId), note_date, content: '', files: [], created_at: nowS(), updated_at: nowS() };
      db.notes.push(note);
    }
    const attachment = { id: newId('nf'), note_id: note.id, filename: f.original_filename, mime_type: f.mime_type, file_size: f.size_bytes, created_at: nowS(), file_id };
    note.files.push(attachment);
    return HttpResponse.json(attachment);
  }),

  http.delete(api('/teacher/class-note-files/:fileId'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    for (const n of db.notes) n.files = n.files.filter((f) => f.id !== params.fileId);
    return HttpResponse.json({ ok: true });
  }),
];
