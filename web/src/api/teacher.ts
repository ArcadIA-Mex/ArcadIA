import { get } from './client';

export interface TeacherClass {
  id: string;
  grade: number;
  group_name: string;
  subject: string;
  student_count: number;
  active_week?: number;
}
export interface TeacherAssignment {
  id: string;
  title: string;
  subject: string;
  due_at: number | null;
  group_name?: string;
  /** Submissions waiting for the teacher to review or release. */
  pending_count?: number;
}
export const teacher = {
  classes: () => get<TeacherClass[]>('/api/teacher/classes'),
  assignments: () => get<TeacherAssignment[]>('/api/teacher/assignments'),
};

export function upcomingAssignments(items: TeacherAssignment[], now = Date.now()) {
  return items.filter(item => item.due_at !== null && item.due_at * 1000 >= now)
    .sort((a, b) => a.due_at! - b.due_at!).slice(0, 3);
}
