import type { ScheduleClassRow, StudentWorkAssignment } from '@/api';
import { todayPlan } from './today';

const now = new Date(2026, 9, 26, 10, 0); // a Monday
const at = (h: number, dayOffset = 0) => Math.floor(new Date(2026, 9, 26 + dayOffset, h).getTime() / 1000);
const cls = (id: string, day_of_week: number | null, start_time: string | null): ScheduleClassRow => ({ id, grade: 7, group_name: 'A', subject: id, student_count: 1, is_active: 1, day_of_week, start_time, end_time: null });
const task = (id: string, due_at: number | null, submission_id: string | null = null) => ({ id, title: id, subject: 'Ciencias', grade: 7, instructions: '', due_at, created_at: 0, teacher_nombre: '', teacher_apellido: '', submission_id, status: null, score: null, submitted_at: null }) as StudentWorkAssignment;

it('lists today classes by time and tasks due today or late', () => {
  const plan = todayPlan(
    [cls('Historia', 1, '11:00'), cls('Ciencias', 1, '08:00'), cls('Arte', 2, '08:00'), cls('Sin hora', 1, null)],
    { quizzes: [], assignments: [task('late', at(9, -1)), task('today', at(18)), task('tomorrow', at(9, 1)), task('done', at(8), 's1'), task('open', null)] },
    now,
  );
  expect(plan.classes.map((c) => c.id)).toEqual(['Ciencias', 'Historia']);
  expect(plan.tasks.map((t) => [t.id, t.overdue])).toEqual([['late', true], ['today', false]]);
});
