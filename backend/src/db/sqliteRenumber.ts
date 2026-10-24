import { db } from './client'

function numberedTitle(assignmentType: string | null, n: number): string {
  return assignmentType === 'qa' ? `Preguntas y respuestas ${n}` : `Text Analysis ${n}`
}

/** Titles the server generated. Only these follow renumbering; a teacher's own title is kept. */
const NUMBERED_TITLE = /^(Preguntas y respuestas|Text Analysis) \d+$/

function titleFor(a: { assignment_type: string | null; title: string | null }, n: number): string {
  return !a.title || NUMBERED_TITLE.test(a.title) ? numberedTitle(a.assignment_type, n) : a.title
}

/** Renumber Text Analysis 1, 2, 3… per teacher + grade + group + subject, keeping custom titles. */
export function renumberPublishedAssignments(
  teacherId: string,
  grade: number,
  groupName: string,
  subject: string,
) {
  const remaining = db.query(`
    SELECT id, assignment_type, title FROM published_assignments
    WHERE teacher_id = ? AND grade = ? AND group_name = ? AND subject = ?
    ORDER BY assignment_number ASC, created_at ASC
  `).all(teacherId, grade, groupName, subject) as { id: string; assignment_type: string; title: string | null }[]

  remaining.forEach((a, index) => {
    const n = index + 1
    db.run(
      'UPDATE published_assignments SET assignment_number = ?, title = ? WHERE id = ?',
      [n, titleFor(a, n), a.id],
    )
  })
}

export function renumberAllPublishedAssignments() {
  const scopes = db.query(`
    SELECT DISTINCT teacher_id, grade, group_name, subject
    FROM published_assignments
  `).all() as Array<{ teacher_id: string; grade: number; group_name: string; subject: string }>

  for (const s of scopes) {
    renumberPublishedAssignments(s.teacher_id, s.grade, s.group_name, s.subject)
  }
}
