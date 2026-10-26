import type { TeacherQuizHistoryAttempt } from '@/api';
import { spotlight } from './spotlight';

const attempt = (student_id: string, score: number, total: number, group_name = 'A'): TeacherQuizHistoryAttempt => ({
  id: `${student_id}-${score}`, quiz_id: 'q', student_id, score, total, submitted_at: 1, student_nombre: student_id, student_apellido: 'X',
  quiz_title: 'Cuestionario 1', subject: 'Ciencias', grade: 7, group_name, quiz_number: 1,
});

it('averages each student and splits support from strong', () => {
  const result = spotlight([
    attempt('ana', 9, 10), attempt('ana', 8, 10),
    attempt('beto', 2, 10), attempt('beto', 6, 10),
    attempt('caro', 7, 10),
    attempt('dani', 1, 10, 'B'),
    attempt('eva', 0, 0),
  ], 7, 'A');
  expect(result.support).toEqual([{ id: 'beto', name: 'beto X', average: 40, quizzes: 2 }]);
  expect(result.strong).toEqual([{ id: 'ana', name: 'ana X', average: 85, quizzes: 2 }]);
  expect(result.scored).toBe(3);
});
