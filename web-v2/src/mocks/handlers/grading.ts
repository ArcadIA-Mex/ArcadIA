import type { AssignmentQuestion } from '@/api';
import type { CriterionScore, Rubric, SubmissionReview } from '@/api/proposed';
import type { MockAssignment } from '../db';

export const AI_DRAFT_CAP = 0.8;

export function parseAnswers(content: string): string[] | null {
  try {
    const parsed = JSON.parse(content) as { answers?: unknown };
    return Array.isArray(parsed.answers) ? parsed.answers.map((a) => String(a ?? '')) : null;
  } catch {
    return null;
  }
}

/** Deterministic "AI" draft: exact-match objective questions, length-based open answers, capped at 80%. */
export function draftGrade(assignment: MockAssignment, content: string): Pick<SubmissionReview, 'original_ai_score' | 'score' | 'feedback' | 'criteria'> {
  const answers = parseAnswers(content) ?? [];
  const cap = Math.floor(assignment.max_score * AI_DRAFT_CAP);
  let raw: number;
  if (assignment.assignment_type === 'comprehension' || assignment.questions.length === 0) {
    raw = Math.min(1, content.trim().length / 600) * assignment.max_score;
  } else {
    const totalPts = assignment.questions.reduce((s, q) => s + (q.points ?? 1), 0) || 1;
    const earned = assignment.questions.reduce((s, q: AssignmentQuestion, i) => {
      const a = (answers[i] ?? '').trim().toLowerCase();
      const pts = q.points ?? 1;
      if (q.type === 'mcq' || q.type === 'true_false' || q.type === 'fill_blank') {
        return s + (a && a === (q.answer ?? '').trim().toLowerCase() ? pts : 0);
      }
      return s + Math.min(1, a.length / 120) * pts;
    }, 0);
    raw = (earned / totalPts) * assignment.max_score;
  }
  const score = Math.min(cap, Math.round(raw));
  return {
    original_ai_score: score,
    score,
    feedback:
      score >= cap * 0.75
        ? 'Buen trabajo: tus respuestas muestran que entiendes el tema. Revisa la explicación de las preguntas abiertas para hacerla más completa.'
        : 'Revisa los pasos del procedimiento en tu libro y vuelve a intentar los ejercicios en los que tuviste errores.',
    criteria: assignment.rubric ? criteriaFor(assignment.rubric, score / Math.max(1, cap)) : null,
  };
}

export function criteriaFor(rubric: Rubric, ratio: number): CriterionScore[] {
  return rubric.criteria.map((c) => ({
    criterion_id: c.id,
    name: c.name,
    score: Math.round(c.max_points * Math.min(1, ratio) * AI_DRAFT_CAP),
    max_points: c.max_points,
    comment: ratio > 0.7 ? 'Cumple con lo esperado en este criterio.' : 'Puede mejorar en este criterio; revisa el libro.',
  }));
}
