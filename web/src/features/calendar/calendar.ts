import type { ClassRow, TeacherAssignmentListItem } from '@/api';

export const CALENDAR_TIME_ZONE = 'America/Mexico_City';
const dateParts = new Intl.DateTimeFormat('en', { timeZone: CALENDAR_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: CALENDAR_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** A civil date in Mexico City, independent of the browser's timezone. */
export function mexicoDay(milliseconds = Date.now()): string {
  const parts = dateParts.formatToParts(milliseconds);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)!.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
}

export function shiftDay(day: string, offset: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function weekStart(day: string): string {
  return shiftDay(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
}

export function classKey(item: Pick<ClassRow, 'grade' | 'group_name' | 'subject'>): string {
  return JSON.stringify([item.grade, item.group_name, item.subject]);
}

export type CalendarItem = {
  id: string;
  kind: 'class' | 'due';
  day: string;
  time: string;
  endTime?: string;
  title: string;
  cohort: Pick<ClassRow, 'grade' | 'group_name' | 'subject'>;
  href: string;
};

export function calendarItems(classes: ClassRow[], assignments: TeacherAssignmentListItem[], start: string, selectedClass = ''): CalendarItem[] {
  const end = shiftDay(start, 7);
  const items: CalendarItem[] = [];
  for (const cls of new Map(classes.map(item => [item.id, item])).values()) {
    if (selectedClass && classKey(cls) !== selectedClass) continue;
    if (cls.day_of_week == null || !cls.start_time || !cls.end_time) continue;
    for (let i = 0; i < 7; i++) {
      const day = shiftDay(start, i);
      if (new Date(`${day}T12:00:00Z`).getUTCDay() === cls.day_of_week) {
        items.push({ id: `class:${cls.id}:${day}`, kind: 'class', day, time: cls.start_time, endTime: cls.end_time, title: cls.subject, cohort: cls, href: `/docente/clases/${encodeURIComponent(cls.id)}` });
      }
    }
  }
  for (const assignment of new Map(assignments.map(item => [item.id, item])).values()) {
    if (assignment.due_at == null || !Number.isFinite(assignment.due_at)) continue;
    if (selectedClass && classKey(assignment) !== selectedClass) continue;
    const day = mexicoDay(assignment.due_at * 1000);
    if (day < start || day >= end) continue;
    items.push({ id: `due:${assignment.id}`, kind: 'due', day, time: clock.format(assignment.due_at * 1000), title: assignment.title, cohort: assignment, href: `/docente/tareas/${encodeURIComponent(assignment.id)}` });
  }
  return items.sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
}

/** Reviews span all dates, so overdue and undated submissions remain actionable. */
export function pendingReviews(assignments: TeacherAssignmentListItem[], selectedClass = ''): TeacherAssignmentListItem[] {
  return [...new Map(assignments.map(item => [item.id, item])).values()]
    .filter(item => item.pending_count > 0 && (!selectedClass || classKey(item) === selectedClass))
    .sort((a, b) => (a.due_at ?? Infinity) - (b.due_at ?? Infinity) || a.id.localeCompare(b.id));
}
