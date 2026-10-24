import { http, HttpResponse } from 'msw';
import type { PedagogyData, PromptLimit, SetLimitsData, TrendsData } from '@/api';
import type { BloomLevel, LessonPlan, SchoolInsights, UnitTopics } from '@/api/proposed';
import { db } from '../db';
import { mockPrompts } from '../prompts';
import { api, badRequest, forbidden, isResponse, latency, newId, notFound, nowS, requireRole } from './util';

const LIBRO = 'Saberes y pensamiento científico. Segundo grado';
const MIN_PROMPTS_PER_UNIT = 10;
const MIN_GROUP = 5;
const day = 86_400;

function teacherStudentIds(teacherId: string, grade?: string | null, group?: string | null) {
  return new Set(
    db.classes
      .filter((c) => c.teacher_ids.includes(teacherId) && (!grade || String(c.grade) === grade) && (!group || c.group_name === group))
      .flatMap((c) => c.student_ids),
  );
}

/** Repeat the sample prompts across more students/time so aggregates look realistic. */
function expanded(days: number) {
  const since = nowS() - days * day;
  const out = [];
  for (let k = 0; k < 4; k++) {
    for (const p of mockPrompts) {
      const created = p.created_at - k * 3 * day;
      // Each copy stands for a different student in the same grade (the school has more students than the seed).
      if (created >= since) out.push({ ...p, id: `${p.id}-${k}`, created_at: created, synthetic_student: `${p.student_id}#${k}` });
    }
  }
  return out;
}

export const insightHandlers = [
  // ── Existing: trends, pedagogy, limits ───────────────────────────────────
  http.get(api('/teacher/trends'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const url = new URL(request.url);
    const days = Number(url.searchParams.get('days') ?? 7);
    const ids = teacherStudentIds(u.id, url.searchParams.get('grade'), url.searchParams.get('group'));
    const rows = expanded(days).filter((p) => ids.has(p.student_id));
    const count = (key: (p: (typeof rows)[number]) => string) =>
      Object.entries(rows.reduce<Record<string, number>>((m, p) => ({ ...m, [key(p)]: (m[key(p)] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
    const body: TrendsData = {
      agentStats: count((p) => p.agent).map(([agent, c]) => ({ agent, count: c })),
      subjectStats: count((p) => p.subject).map(([subject, c]) => ({ subject, count: c })),
      subjectStatsNormalized: count((p) => p.subject).map(([subject, c]) => ({ subject, count: c })),
      subjectStatsByGrade: [],
      hourlyUsage: count((p) => String(new Date(p.created_at * 1000).getHours()).padStart(2, '0')).map(([hour, c]) => ({ hour, count: c })).sort((a, b) => a.hour.localeCompare(b.hour)),
      dailyUsage: count((p) => new Date(p.created_at * 1000).toISOString().slice(0, 10)).map(([d, c]) => ({ day: d, count: c })).sort((a, b) => a.day.localeCompare(b.day)),
      keywords: [
        { word: 'despejar', count: 18 },
        { word: 'incógnita', count: 14 },
        { word: 'ecuación', count: 12 },
        { word: 'célula', count: 9 },
        { word: 'proporcional', count: 7 },
      ],
      byGrade: [],
      unitStats: count((p) => p.unit).map(([unit_name, c]) => ({ unit_name, count: c })),
    };
    return HttpResponse.json(body);
  }),

  http.get(api('/teacher/pedagogy'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const body: PedagogyData = {
      friction_clusters: [
        {
          concept: 'Despejar la incógnita', subject_normalized: 'Matemáticas', student_count: 9, prompt_count: 23, reask_count: 11, reask_rate: 48, severity: 'high',
          misconception: 'Aplican la división antes de restar el término independiente.',
          suggestion: 'Modelar con la balanza: primero quitar lo que suma, después repartir.',
          prescription: 'Practicar 5 despejes de dos pasos (págs. 84–85) con verificación.',
        },
        {
          concept: 'Tablas de variación', subject_normalized: 'Matemáticas', student_count: 5, prompt_count: 9, reask_count: 3, reask_rate: 33, severity: 'medium',
          misconception: 'Confunden variación directa con cualquier aumento.',
          suggestion: 'Comparar una tabla proporcional con una que no lo es.',
          prescription: 'Ejercicios de la página 102.',
        },
      ],
      at_risk: [
        { id: 's-3', nombre: 'Ximena', apellido: 'Cruz Flores', grade: 7, group_name: 'B', reason: 'rephrase', concept: 'Despejar la incógnita', subject: 'Matemáticas', rephrase_count: 5, last_seen: nowS() - 3 * day },
        { id: 's-4', nombre: 'Emiliano', apellido: 'Reyes Castillo', grade: 7, group_name: 'B', reason: 'silent', last_seen: undefined },
      ],
      coverage_gaps: [{ grade: 8, group_name: 'A', subject: 'Saberes y pensamiento científico' }],
      monday_opener: 'Abran con la balanza: 2x + 3 = 11. ¿Qué quitamos primero y por qué?',
      analysis_age_hours: 3,
      analysis_pending: false,
    };
    return HttpResponse.json(body);
  }),

  http.post(api('/teacher/pedagogy/refresh'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(1500);
    return HttpResponse.json({ ok: true, prompt_count: 64 });
  }),

  http.get(api('/teacher/limits'), ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const rows: PromptLimit[] = db.teacherLimits.filter((l) => l.teacher_id === u.id).map(({ teacher_id: _t, ...l }) => l);
    return HttpResponse.json(rows);
  }),

  http.put(api('/teacher/limits'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const body = (await request.json()) as SetLimitsData;
    if (!db.classes.some((c) => c.teacher_ids.includes(u.id) && c.grade === body.grade && c.group_name === body.groupName)) return forbidden();
    // A teacher can lower the limit for a group but never exceed the school cap (US-08 / ADM-05).
    if (body.dailyLimit > db.aiSettings.daily_cap || body.buscaDailyLimit > db.aiSettings.busca_daily_cap) {
      return badRequest(`No puedes superar el límite de la escuela (${db.aiSettings.daily_cap} preguntas, ${db.aiSettings.busca_daily_cap} búsquedas).`);
    }
    if (body.dailyLimit < 1 || body.buscaDailyLimit < 1) return badRequest('Los límites deben ser al menos 1');
    const existing = db.teacherLimits.find((l) => l.teacher_id === u.id && l.grade === (body.grade ?? null) && l.group_name === (body.groupName ?? null));
    const values = { daily_limit: body.dailyLimit, busca_daily_limit: body.buscaDailyLimit, is_enabled: body.isEnabled ? 1 : 0 };
    if (existing) Object.assign(existing, values);
    else db.teacherLimits.push({ id: newId('lim'), teacher_id: u.id, grade: body.grade ?? null, group_name: body.groupName ?? null, ...values });
    return HttpResponse.json({ ok: true });
  }),

  // ── Proposed: US-06 topics ────────────────────────────────────────────────
  http.get(api('/teacher/topics'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const url = new URL(request.url);
    const cls = db.classes.find((c) => c.id === url.searchParams.get('classId'));
    if (!cls || !cls.teacher_ids.includes(u.id)) return forbidden();
    const days = Number(url.searchParams.get('days') ?? 7);
    const rows = expanded(days).filter((p) => cls.student_ids.includes(p.student_id) && p.subject === cls.subject);
    const byUnit = new Map<string, typeof rows>();
    rows.forEach((p) => byUnit.set(p.unit, [...(byUnit.get(p.unit) ?? []), p]));
    const units: UnitTopics[] = [...byUnit.entries()].map(([unit, list], i) => {
      const byPrompt = new Map<string, number>();
      list.forEach((p) => byPrompt.set(p.prompt, (byPrompt.get(p.prompt) ?? 0) + 1));
      const topics = [...byPrompt.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([prompt, count]) => ({
          label: prompt.replace(/^¿|\?$/g, '').split(' ').slice(0, 6).join(' '),
          count,
          // Anonymised examples: text only, no student names.
          examples: [prompt, ...list.filter((p) => p.prompt !== prompt).slice(0, 2).map((p) => p.prompt)].slice(0, 3),
        }));
      return { unit_id: `unit-${i}`, unit_name: unit, prompt_count: list.length, topics: list.length >= MIN_PROMPTS_PER_UNIT ? topics : [] };
    });
    return HttpResponse.json({ refreshed_at: nowS() - 5 * 3600, units: units.sort((a, b) => b.prompt_count - a.prompt_count) });
  }),

  // ── Proposed: US-07 school insights ───────────────────────────────────────
  http.get(api('/admin/insights'), async ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    await latency();
    const url = new URL(request.url);
    const grade = url.searchParams.get('grade');
    const subject = url.searchParams.get('subject');
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    const rows = expanded(60).filter((p) => {
      const st = db.students.find((s) => s.id === p.student_id)!;
      const d = new Date(p.created_at * 1000).toISOString().slice(0, 10);
      return (!grade || String(st.grade) === grade) && (!subject || p.subject === subject) && (!from || d >= from) && (!to || d <= to);
    });
    const weekOf = (t: number) => {
      const d = new Date(t * 1000);
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      return d.toISOString().slice(0, 10);
    };
    const weeks = new Map<string, number>();
    rows.forEach((p) => weeks.set(weekOf(p.created_at), (weeks.get(weekOf(p.created_at)) ?? 0) + 1));
    const levels: BloomLevel[] = ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'];
    // Groups (grade + subject) with fewer than MIN_GROUP distinct students are suppressed.
    const groups = new Map<string, { grade: number; subject: string; students: Set<string>; count: number; units: Map<string, number> }>();
    rows.forEach((p) => {
      const st = db.students.find((s) => s.id === p.student_id)!;
      const key = `${st.grade}|${p.subject}`;
      const g = groups.get(key) ?? { grade: st.grade, subject: p.subject, students: new Set(), count: 0, units: new Map() };
      g.students.add(p.synthetic_student);
      g.count += 1;
      g.units.set(p.unit, (g.units.get(p.unit) ?? 0) + 1);
      groups.set(key, g);
    });
    const visible = [...groups.values()].filter((g) => g.students.size >= MIN_GROUP);
    const body: SchoolInsights = {
      weeks: [...weeks.entries()].sort().map(([week, count]) => ({ week, count })),
      bloom: levels.map((level) => ({ level, count: rows.filter((p) => p.bloom === level).length })),
      by_subject: visible
        .map((g) => ({ grade: g.grade, subject: g.subject, count: g.count, top_units: [...g.units.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([unit_name, count]) => ({ unit_name, count })) }))
        .sort((a, b) => b.count - a.count),
      suppressed_groups: groups.size - visible.length,
      min_group_size: MIN_GROUP,
    };
    return HttpResponse.json(body);
  }),

  // ── Proposed: US-11 lessons ───────────────────────────────────────────────
  http.post(api('/teacher/lessons'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(1500);
    const body = (await request.json()) as { classId: string; unitId: string; minutes: number; source: 'textbook' | 'materials' };
    const cls = db.classes.find((c) => c.id === body.classId && c.teacher_ids.includes(u.id));
    if (!cls) return forbidden();
    if (body.minutes < 30 || body.minutes > 120) return badRequest('La clase debe durar entre 30 y 120 minutos');
    const nodes = db.curriculum[cls.id]?.books.flatMap((b) => b.disciplines.flatMap((d) => d.units.flatMap((n) => [n, ...n.children]))) ?? [];
    const unit = nodes.find((n) => n.id === body.unitId)?.title ?? 'Ecuaciones lineales';
    const src = (pagina: number, seccion: string) => [{ libro: body.source === 'materials' ? 'Presentación: despejar ecuaciones' : LIBRO, pagina, seccion }];
    const inicio = Math.round(body.minutes * 0.2);
    const cierre = Math.round(body.minutes * 0.15);
    const desarrollo = body.minutes - inicio - cierre;
    const plan: LessonPlan = {
      id: newId('les'), unit_name: unit, grade: cls.grade, subject: cls.subject, minutes: body.minutes,
      objective: `Que los estudiantes resuelvan problemas de ${unit.toLowerCase()} aplicando operaciones inversas y comprobando su resultado.`,
      sections: [
        { title: 'Inicio', minutes: inicio, sources: src(78, unit), lines: ['Plantea en el pizarrón una balanza con 2x + 3 = 11.', 'Pregunta qué harían para dejar sola la x y registra las ideas.'] },
        { title: 'Desarrollo', minutes: desarrollo, sources: src(84, unit), lines: ['Modela el despeje paso a paso con la balanza.', 'En parejas, resuelven los ejercicios 1 a 4 de la página 84.', 'Cada pareja explica un procedimiento al grupo.'] },
        { title: 'Cierre', minutes: cierre, sources: src(86, unit), lines: ['Resume con el grupo los pasos para despejar.', 'Pide que cada estudiante compruebe una de sus respuestas.'] },
      ],
      script: [
        '"Imaginen que esta balanza está en equilibrio. Si quito 3 de un lado, ¿qué tengo que hacer del otro?"',
        '"Ahora tenemos 2x = 8. ¿Cuánto pesa una sola x?"',
        '"Comprobemos: si x vale 4, ¿2 por 4 más 3 da 11?"',
      ],
      checks: ['¿Por qué restamos el mismo número en ambos lados?', '¿Qué operación deshace una multiplicación?', 'Resuelve y comprueba: 3x − 2 = 10.'],
      reading: [
        { title: 'La balanza y las ecuaciones', sources: src(78, unit), lines: ['Una ecuación es como una balanza en equilibrio: lo que hay de un lado pesa lo mismo que lo del otro.', 'Si quitamos o agregamos lo mismo en ambos lados, la balanza sigue en equilibrio.'] },
        { title: 'Despejar la incógnita', sources: src(84, unit), lines: ['Para encontrar el valor de x usamos operaciones inversas: la resta deshace la suma y la división deshace la multiplicación.', 'En 2x + 3 = 11 primero restamos 3 y después dividimos entre 2, así que x = 4.'] },
        // Comes back without a source so the TCH-09 safeguard shows up in the demo.
        { title: 'Las ecuaciones en la historia', sources: [], lines: ['Los antiguos babilonios ya resolvían ecuaciones hace casi 4,000 años.'] },
      ],
      created_at: nowS(),
    };
    db.lessons.unshift(plan);
    return HttpResponse.json(plan);
  }),

  http.post(api('/teacher/lessons/:id/regenerate-block'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(900);
    const plan = db.lessons.find((l) => l.id === params.id);
    if (!plan) return notFound();
    const body = (await request.json()) as { part: 'sections' | 'reading'; index: number };
    const current = plan[body.part][body.index];
    if (!current) return notFound();
    const sources = [{ libro: LIBRO, pagina: 86, seccion: plan.unit_name }];
    const lines =
      body.part === 'reading'
        ? ['Comprobar es sustituir el valor que encontramos en la ecuación original.', 'Si 2(4) + 3 da 11, sabemos que x = 4 es correcto.']
        : ['Organiza al grupo en equipos de tres y entrega una balanza dibujada a cada uno.', 'Cada equipo resuelve una ecuación y la explica con la balanza.'];
    const title = body.part === 'reading' ? 'Comprobar el resultado' : current.title;
    return HttpResponse.json({ ...current, title, lines, sources });
  }),

  http.get(api('/teacher/lessons'), ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    return HttpResponse.json(db.lessons);
  }),

  http.get(api('/teacher/lessons/:id'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const plan = db.lessons.find((l) => l.id === params.id);
    return plan ? HttpResponse.json(plan) : notFound();
  }),

  http.put(api('/teacher/lessons/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const i = db.lessons.findIndex((l) => l.id === params.id);
    if (i < 0) return notFound();
    const plan = (await request.json()) as LessonPlan;
    db.lessons[i] = { ...plan, id: db.lessons[i]!.id };
    return HttpResponse.json(db.lessons[i]);
  }),

  http.post(api('/teacher/lessons/:id/regenerate'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(700);
    if (!db.lessons.some((l) => l.id === params.id)) return notFound();
    const variants = [
      'Usa tarjetas con ecuaciones para que cada equipo las ordene por dificultad.',
      'Muestra un error común y pide al grupo encontrarlo y corregirlo.',
      'Relaciona el ejercicio con el costo de útiles escolares.',
      'Pide que un voluntario explique el paso con sus propias palabras.',
    ];
    return HttpResponse.json({ text: variants[Math.floor(Math.random() * variants.length)] });
  }),
];
