import type { StudentWork } from '@/api';

export interface SubjectProgress {
  subject: string;
  /** Average of released grades as a percentage, or null before anything is graded. */
  average: number | null;
  graded: number;
  pending: number;
}

/** A released score as a share of its maximum; null while ungraded or unpublished. */
const share = (score: number | null, max: number | null | undefined) =>
  score === null || !max ? null : Math.max(0, Math.min(1, score / max));

/** Per-subject progress from the student's own graded work: tasks out of their max score, quizzes out of their total. */
export function subjectProgress(subjects: string[], work: StudentWork | undefined): SubjectProgress[] {
  return subjects.map((subject) => {
    const assignments = (work?.assignments ?? []).filter((a) => a.subject === subject);
    const quizzes = (work?.quizzes ?? []).filter((q) => q.subject === subject);
    const shares = [
      ...assignments.map((a) => share(a.score, a.max_score ?? 100)),
      ...quizzes.map((q) => share(q.score, q.total)),
    ].filter((v): v is number => v !== null);
    const pending = assignments.filter((a) => a.submission_id === null).length + quizzes.filter((q) => q.submitted_at === null).length;
    return {
      subject,
      average: shares.length ? Math.round((shares.reduce((sum, v) => sum + v, 0) / shares.length) * 100) : null,
      graded: shares.length,
      pending,
    };
  });
}

/** Totals for the "Mi progreso" card. */
export function overallProgress(rows: SubjectProgress[], work: StudentWork | undefined) {
  const graded = rows.reduce((sum, r) => sum + r.graded, 0);
  const weighted = rows.reduce((sum, r) => sum + (r.average ?? 0) * r.graded, 0);
  return {
    average: graded ? Math.round(weighted / graded) : null,
    delivered: (work?.assignments ?? []).filter((a) => a.submission_id !== null).length,
    quizzesDone: (work?.quizzes ?? []).filter((q) => q.submitted_at !== null).length,
  };
}
