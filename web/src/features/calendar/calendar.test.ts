import { describe, expect, it } from 'vitest';
import type { ClassRow, TeacherAssignmentListItem } from '@/api';
import { calendarItems, classKey, mexicoDay, pendingReviews, shiftDay, weekStart } from './calendar';
const cls: ClassRow = { id: 'c1', grade: 7, group_name: 'A', subject: 'Matemáticas', student_count: 4, is_active: 1, day_of_week: 1, start_time: '08:00', end_time: '09:00' };
const task = (id: string, due: string | null, pending = 1): TeacherAssignmentListItem => ({ id, grade: 7, group_name: 'A', subject: cls.subject, title: id, instructions: '', due_at: due ? Date.parse(due) / 1000 : null, created_at: 0, submission_count: pending, pending_count: pending });
describe('Mexico City calendar', () => {
  it('uses Mexico City midnight and civil week boundaries, independent of host timezone', () => {
    expect(mexicoDay(Date.parse('2026-11-02T05:59:59Z'))).toBe('2026-11-01');
    expect(mexicoDay(Date.parse('2026-11-02T06:00:00Z'))).toBe('2026-11-02');
    expect(weekStart('2026-11-01')).toBe('2026-10-26');
    expect(weekStart('2027-01-01')).toBe('2026-12-28');
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('includes exactly one week of local deadlines and deduplicates each source', () => {
    const assignments = [task('before', '2026-11-02T05:59:59Z'), task('first', '2026-11-02T06:00:00Z'), task('last', '2026-11-09T05:59:59Z'), task('after', '2026-11-09T06:00:00Z'), task('undated', null)];
    const items = calendarItems([cls, cls, { ...cls, id: 'unscheduled', day_of_week: null }], [...assignments, assignments[1]!], '2026-11-02');
    expect(items.map(item => item.id)).toEqual(['due:first', 'class:c1:2026-11-02', 'due:last']);
    expect(items[0]).toMatchObject({ day: '2026-11-02', time: '00:00' });
    expect(items[2]).toMatchObject({ day: '2026-11-08', time: '23:59' });
  });
  it('filters by subject/cohort while retaining overdue and undated reviews once', () => {
    const older = task('overdue', '2026-10-01T18:00:00Z', 2);
    const undated = task('undated', null, 3);
    const other = { ...task('other', '2026-11-03T18:00:00Z', 5), subject: 'Historia' };
    expect(calendarItems([cls, { ...cls, id: 'c2', subject: 'Historia' }], [other], '2026-11-02', classKey(cls)).map(item => item.id)).toEqual(['class:c1:2026-11-02']);
    expect(pendingReviews([undated, other, task('released', null, 0), older, older], classKey(cls)).map(item => [item.id, item.pending_count])).toEqual([['overdue', 2], ['undated', 3]]);
  });
});
