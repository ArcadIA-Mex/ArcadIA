import { describe, expect, it } from 'vitest';
import type { StudentWork } from '@/api';
import { overallProgress, subjectProgress } from './progress';

const base = { title: '', grade: 7, created_at: 0, teacher_nombre: '', teacher_apellido: '' };
const work: StudentWork = {
  assignments: [
    { ...base, id: 'a1', subject: 'Ciencias', instructions: '', due_at: null, max_score: 20, submission_id: 's1', status: 'graded', score: 15, submitted_at: 1 },
    { ...base, id: 'a2', subject: 'Ciencias', instructions: '', due_at: null, max_score: 100, submission_id: 's2', status: 'pending', score: null, submitted_at: 1 },
    { ...base, id: 'a3', subject: 'Lenguajes', instructions: '', due_at: null, submission_id: null, status: null, score: null, submitted_at: null },
  ],
  quizzes: [{ ...base, id: 'q1', subject: 'Ciencias', quiz_number: 1, score: 9, total: 10, submitted_at: 1 }],
};

describe('student progress', () => {
  it('averages released grades per subject and counts pending work', () => {
    const [ciencias, lenguajes, historia] = subjectProgress(['Ciencias', 'Lenguajes', 'Historia'], work);
    expect(ciencias).toEqual({ subject: 'Ciencias', average: 83, graded: 2, pending: 0 });
    expect(lenguajes).toEqual({ subject: 'Lenguajes', average: null, graded: 0, pending: 1 });
    expect(historia).toEqual({ subject: 'Historia', average: null, graded: 0, pending: 0 });
  });

  it('totals the student overall', () => {
    expect(overallProgress(subjectProgress(['Ciencias', 'Lenguajes'], work), work)).toEqual({ average: 83, delivered: 2, quizzesDone: 1 });
  });
});
