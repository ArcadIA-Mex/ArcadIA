import { http, HttpResponse } from 'msw';
import {
  LESSON_LIMITS, fitSectionMinutes, isLessonDate, isLessonMinutes, parseLessonPlanContent,
  type LessonPlan, type LessonPlanContent, type LessonPlanSummary, type LessonSource,
} from '@shared/lessons/lessonPlanContract';
import type { CurriculumNode } from '@/api';
import type { MockLesson } from '../db';
import { db } from '../db';
import { api, isResponse, latency, newId, nowS, requireRole } from './util';

/** Mirrors backend/src/routes/teacher/lessons.ts and services/lessonPlans.ts. Generation is canned. */

const fail = (status: number, errorCode: string, error: string, lesson?: MockLesson) =>
  HttpResponse.json({ error, errorCode, ...(lesson ? { lesson: publicLesson(lesson) } : {}) }, { status });

function publicLesson({ teacherId: _, ...lesson }: MockLesson): LessonPlan {
  return structuredClone(lesson);
}

function summary(lesson: MockLesson): LessonPlanSummary {
  const { content: _, ...rest } = publicLesson(lesson);
  return rest;
}

const find = (teacherId: string, id: string) => db.lessons.find(l => l.id === id && l.teacherId === teacherId);

function unitOf(classId: string, unitId: string) {
  for (const book of db.curriculum[classId]?.books ?? []) {
    for (const discipline of book.disciplines) {
      const nodes: CurriculumNode[] = discipline.units.flatMap(u => [u, ...u.children]);
      const node = nodes.find(n => n.id === unitId);
      if (node) return { node, book: book.title };
    }
  }
  return null;
}

/** What the backend would build from the textbook, written from the unit or topic. */
export function cannedContent(topic: string, minutes: number, source: LessonSource | null): LessonPlanContent {
  const fit = fitSectionMinutes({}, minutes);
  const fuentes = source ? [source] : [];
  return {
    version: 1,
    objective: `Comprender ${topic.toLowerCase()} con ejemplos del libro de texto y aplicarlo en ejercicios guiados.`,
    sections: {
      inicio: {
        minutes: fit.inicio,
        activities: [`Pregunta al grupo qué saben sobre ${topic.toLowerCase()} y anota sus ideas en el pizarrón.`, 'Presenta el propósito de la sesión.'],
        fuentes,
      },
      desarrollo: {
        minutes: fit.desarrollo,
        activities: [
          'Lee con el grupo la explicación del libro y resuelvan juntos el primer ejemplo.',
          'En equipos, resuelven los ejercicios del libro y comparan sus procedimientos.',
          'Revisa los errores más comunes con dos ejemplos en el pizarrón.',
        ],
        fuentes,
      },
      cierre: {
        minutes: fit.cierre,
        activities: ['Cada alumno escribe en su cuaderno lo más importante que aprendió y comparten tres respuestas.'],
        fuentes,
      },
    },
    materials: ['Libro de texto', 'Cuaderno'],
    assessment: 'Pregunta de salida: cada alumno resuelve un ejercicio breve y lo entrega al terminar la clase.',
  };
}

export const lessonHandlers = [
  http.post(api('/teacher/lessons'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(900);
    const body = await request.json().catch(() => null) as { classId?: unknown; unitId?: unknown; topic?: unknown; minutes?: unknown; lessonDate?: unknown } | null;
    const cls = db.classes.find(c => c.id === body?.classId && c.teacher_ids.includes(u.id) && c.is_active === 1);
    if (!cls) return fail(404, 'class_not_found', 'Clase no encontrada');
    if (!isLessonMinutes(body?.minutes)) return fail(400, 'lesson_invalid', 'La clase debe durar entre 30 y 120 minutos');
    const lessonDate = body?.lessonDate === undefined || body.lessonDate === null || body.lessonDate === '' ? null : body.lessonDate;
    if (lessonDate !== null && !isLessonDate(lessonDate)) return fail(400, 'lesson_invalid', 'Fecha de la clase inválida');
    const unit = typeof body?.unitId === 'string' && body.unitId ? unitOf(cls.id, body.unitId) : null;
    if (body?.unitId && !unit) return fail(400, 'lesson_unit_invalid', 'La unidad no corresponde a la clase seleccionada.');
    const topic = (typeof body?.topic === 'string' ? body.topic.trim().slice(0, LESSON_LIMITS.topicChars) : '') || unit?.node.title || '';
    if (!topic) return fail(400, 'lesson_topic_required', 'Elige una unidad o escribe el tema de la clase');
    const book = unit?.book ?? db.curriculum[cls.id]?.books[0]?.title ?? null;
    const source = book ? { chunkId: `mock-${unit?.node.id ?? cls.id}`, libro: book, materia: cls.subject, pagina: unit?.node.pageStart ?? null, excerpt: `${topic}: explicación y ejemplos del libro de texto.` } : null;
    const time = nowS();
    const lesson: MockLesson = {
      id: newId('l'), teacherId: u.id, classId: cls.id, grade: cls.grade, groupName: cls.group_name, subject: cls.subject,
      title: topic.slice(0, LESSON_LIMITS.titleChars), topic, unitId: unit?.node.id ?? null, minutes: body.minutes, lessonDate,
      revision: 1, content: cannedContent(topic, body.minutes, source), createdAt: time, updatedAt: time,
    };
    db.lessons.push(lesson);
    return HttpResponse.json(publicLesson(lesson), { status: 201 });
  }),

  http.get(api('/teacher/lessons'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const classId = new URL(request.url).searchParams.get('classId');
    const lessons = db.lessons
      .filter(l => l.teacherId === u.id && (!classId || l.classId === classId))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 100);
    return HttpResponse.json({ lessons: lessons.map(summary) });
  }),

  http.get(api('/teacher/lessons/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const lesson = find(u.id, String(params.id));
    return lesson ? HttpResponse.json(publicLesson(lesson)) : fail(404, 'lesson_not_found', 'Plan de clase no encontrado');
  }),

  http.put(api('/teacher/lessons/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const lesson = find(u.id, String(params.id));
    if (!lesson) return fail(404, 'lesson_not_found', 'Plan de clase no encontrado');
    const body = await request.json().catch(() => null) as { revision?: unknown; content?: unknown; minutes?: unknown; title?: unknown; lessonDate?: unknown } | null;
    const minutes = body?.minutes === undefined ? lesson.minutes : body.minutes;
    const content = isLessonMinutes(minutes) ? parseLessonPlanContent(body?.content, minutes) : null;
    const title = body?.title === undefined ? lesson.title : typeof body.title === 'string' ? body.title.trim() : '';
    const lessonDate = body?.lessonDate === undefined ? lesson.lessonDate : body.lessonDate === null || body.lessonDate === '' ? null : body.lessonDate;
    if (!content || !isLessonMinutes(minutes) || !Number.isInteger(body?.revision) || !title || title.length > LESSON_LIMITS.titleChars || (lessonDate !== null && !isLessonDate(lessonDate))) {
      return fail(400, 'lesson_invalid', 'Plan de clase inválido');
    }
    if (body?.revision !== lesson.revision) return fail(409, 'lesson_changed', 'El plan cambió en otra pestaña', lesson);
    Object.assign(lesson, { content, minutes, title, lessonDate, revision: lesson.revision + 1, updatedAt: nowS() });
    return HttpResponse.json(publicLesson(lesson));
  }),

  http.post(api('/teacher/lessons/:id/hide'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const index = db.lessons.findIndex(l => l.id === String(params.id) && l.teacherId === u.id);
    if (index < 0) return fail(404, 'lesson_not_found', 'Plan de clase no encontrado');
    db.lessons.splice(index, 1);
    return HttpResponse.json({ id: String(params.id), hidden: true });
  }),
];
