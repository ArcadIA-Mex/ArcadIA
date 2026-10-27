import { http, HttpResponse } from 'msw';
import type { PedagogyData, TrendsData } from '@/api';
import type { UnitTopics } from '@/api/proposed';
import { db } from '../db';
import { mockPrompts } from '../prompts';
import { api, forbidden, isResponse, latency, nowS, requireRole } from './util';

const MIN_PROMPTS_PER_UNIT = 10;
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

];
