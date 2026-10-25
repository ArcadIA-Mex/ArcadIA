import type { TeacherQuizHistoryAttempt } from '@/api';

export interface SpotlightRow {
  id: string;
  name: string;
  /** Average quiz score, 0 to 100. */
  average: number;
  quizzes: number;
}

export const SUPPORT_BELOW = 60;
export const STRONG_FROM = 85;

/** Splits a class into students who need support and students doing well, from their quiz averages. */
export function spotlight(attempts: TeacherQuizHistoryAttempt[], grade: number, group: string) {
  const byStudent = new Map<string, { name: string; pct: number[] }>();
  for (const a of attempts) {
    if (a.grade !== grade || a.group_name !== group || !a.total) continue;
    const row = byStudent.get(a.student_id) ?? { name: `${a.student_nombre} ${a.student_apellido}`.trim(), pct: [] };
    row.pct.push((a.score / a.total) * 100);
    byStudent.set(a.student_id, row);
  }
  const rows: SpotlightRow[] = [...byStudent].map(([id, r]) => ({
    id, name: r.name, quizzes: r.pct.length, average: Math.round(r.pct.reduce((s, p) => s + p, 0) / r.pct.length),
  }));
  return {
    support: rows.filter((r) => r.average < SUPPORT_BELOW).sort((a, b) => a.average - b.average).slice(0, 3),
    strong: rows.filter((r) => r.average >= STRONG_FROM).sort((a, b) => b.average - a.average).slice(0, 3),
    scored: rows.length,
  };
}
