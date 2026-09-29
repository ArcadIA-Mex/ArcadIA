import { http, HttpResponse } from 'msw';
import type { StudentAssignmentDetail, StudentWork } from '@/api';
import { studentStats } from '../data';
import { db } from '../db';
import { draftGrade } from './grading';
import { api, badRequest, isResponse, latency, newId, notFound, nowS, requireRole } from './util';

function studentAssignments(studentId: string) {
  const classIds = db.classes.filter((c) => c.student_ids.includes(studentId)).map((c) => c.id);
  return db.assignments.filter((a) => classIds.includes(a.class_id));
}

export const studentHandlers = [
  http.get(api('/student/stats'), ({ request }) => {
    const u = requireRole(request, 'estudiante');
    return isResponse(u) ? u : HttpResponse.json(studentStats);
  }),

  http.get(api('/student/work'), async ({ request }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    await latency();
    const assignments: StudentWork['assignments'] = studentAssignments(u.id).map((a) => {
      const sub = db.submissions.find((s) => s.assignment_id === a.id && s.student_id === u.id);
      const cls = db.classes.find((c) => c.id === a.class_id)!;
      const released = sub?.review.status === 'released';
      return {
        id: a.id,
        title: a.title,
        subject: cls.subject,
        grade: cls.grade,
        instructions: a.instructions,
        due_at: a.due_at,
        created_at: a.created_at,
        assignment_type: a.assignment_type,
        max_score: a.max_score,
        assignment_number: a.assignment_number,
        teacher_nombre: a.teacher_nombre,
        teacher_apellido: a.teacher_apellido,
        submission_id: sub?.id ?? null,
        status: sub ? (released ? 'graded' : 'pending') : null,
        score: released ? (sub!.review.score ?? 0) + sub!.review.bonus_points : null,
        submitted_at: sub?.submitted_at ?? null,
      };
    });
    const classIds = db.classes.filter((c) => c.student_ids.includes(u.id)).map((c) => c.id);
    const quizzes: StudentWork['quizzes'] = db.quizzes
      .filter((q) => classIds.includes(q.class_id))
      .map((q) => {
        const cls = db.classes.find((c) => c.id === q.class_id)!;
        const attempt = db.attempts.find((a) => a.quiz_id === q.id && a.student_id === u.id && a.submitted_at);
        return {
          id: q.id, title: `${q.title}: ${q.topic}`, grade: cls.grade, subject: cls.subject, quiz_number: q.quiz_number, created_at: q.created_at,
          teacher_nombre: q.teacher_nombre, teacher_apellido: q.teacher_apellido,
          score: attempt?.score ?? null, total: attempt?.total ?? null, submitted_at: attempt?.submitted_at ?? null,
        };
      });
    return HttpResponse.json({ quizzes, assignments });
  }),

  http.get(api('/student/assignments/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    await latency();
    const a = studentAssignments(u.id).find((x) => x.id === params.id);
    if (!a) return notFound();
    const cls = db.classes.find((c) => c.id === a.class_id)!;
    const sub = db.submissions.find((s) => s.assignment_id === a.id && s.student_id === u.id);
    const released = sub?.review.status === 'released';
    const detail: StudentAssignmentDetail & Record<string, unknown> = {
      id: a.id,
      title: a.title,
      subject: cls.subject,
      grade: cls.grade,
      instructions: a.instructions,
      due_at: a.due_at,
      created_at: a.created_at,
      assignment_type: a.assignment_type,
      // Answer keys are withheld until the student has submitted.
      questions: a.questions.map((q) => (sub ? q : { ...q, answer: undefined })),
      max_score: a.max_score,
      teacher_nombre: a.teacher_nombre,
      teacher_apellido: a.teacher_apellido,
      submission_id: sub?.id ?? null,
      content: sub?.content ?? null,
      status: sub ? (released ? 'graded' : 'pending') : null,
      score: released ? sub!.review.score : null,
      feedback: released ? sub!.review.feedback : null,
      submitted_at: sub?.submitted_at ?? null,
      grade_pending: !!sub && !released,
      bonus_points: released ? sub!.review.bonus_points : 0,
      criteria: released ? sub!.review.criteria : null,
    };
    return HttpResponse.json(detail);
  }),

  http.post(api('/student/assignments/:id/submit'), async ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    await latency(600);
    const a = studentAssignments(u.id).find((x) => x.id === params.id);
    if (!a) return notFound();
    if (db.submissions.some((s) => s.assignment_id === a.id && s.student_id === u.id)) {
      return badRequest('Ya entregaste esta tarea');
    }
    const body = (await request.json()) as { content?: string; answers?: string[] };
    const content = body.answers ? JSON.stringify({ answers: body.answers }) : (body.content ?? '');
    if (!content.trim()) return badRequest('La entrega está vacía');
    const draft = draftGrade(a, content);
    const sub = {
      id: newId('sub'),
      assignment_id: a.id,
      student_id: u.id,
      content,
      submitted_at: nowS(),
      review: { status: 'draft' as const, bonus_points: 0, approved_at: null, released_at: null, ...draft },
    };
    db.submissions.push(sub);
    db.audit[sub.id] = [{ id: newId('au'), action: 'ai_draft', actor_name: 'ArcadIA (IA)', at: nowS(), old_score: null, new_score: draft.score, note: null }];
    return HttpResponse.json({ id: sub.id, status: 'pending', released: false, score: null, feedback: null, grade_pending: true });
  }),
];
