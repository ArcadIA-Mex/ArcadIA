import { http, HttpResponse } from 'msw';
import type { ClassNote } from '@/api';
import { db } from '../db';
import { api, forbidden, isResponse, latency, newId, nowS, requireRole } from './util';

export const contentHandlers = [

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

  http.post(api('/teacher/class-note-files/:fileId/hide'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    for (const n of db.notes) n.files = n.files.filter((f) => f.id !== params.fileId);
    return HttpResponse.json({ id: String(params.fileId), hidden: true });
  }),
];
