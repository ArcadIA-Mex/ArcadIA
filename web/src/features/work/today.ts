import type { ScheduleClassRow, StudentWork } from '@/api';
import { endOfDaySeconds, isoDay } from '@/lib/time';

export interface TodayTask {
  id: string;
  title: string;
  subject: string;
  due_at: number;
  overdue: boolean;
}

/** Today's classes in order and the unsubmitted tasks due today or already late. */
export function todayPlan(schedule: ScheduleClassRow[], work: StudentWork | undefined, now = new Date()) {
  const seconds = Math.floor(now.getTime() / 1000);
  const endOfToday = endOfDaySeconds(isoDay(now));
  const classes = schedule
    .filter((c) => c.day_of_week === now.getDay() && c.start_time)
    .sort((a, b) => (a.start_time ?? '').localeCompare(b.start_time ?? ''));
  const tasks: TodayTask[] = (work?.assignments ?? [])
    .filter((a) => a.submission_id === null && a.due_at !== null && a.due_at <= endOfToday)
    .map((a) => ({ id: a.id, title: a.title, subject: a.subject, due_at: a.due_at!, overdue: a.due_at! < seconds }))
    .sort((a, b) => a.due_at - b.due_at);
  return { classes, tasks };
}
