import type { QuizAttemptReview } from '@/api/proposed';

/** Points an attempt has once its open answers are graded: one per question. */
export function attemptScore(a: QuizAttemptReview) {
  return a.mcq_score + a.open.reduce((s, g) => s + (g.score ?? 0), 0);
}
