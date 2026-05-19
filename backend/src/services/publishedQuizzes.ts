import { db } from '../db/client'

/** Close gaps: Quiz 1, 2, 3… per teacher + grade + group + subject. */
export function renumberPublishedQuizzes(
  teacherId: string,
  grade: number,
  groupName: string,
  subject: string,
) {
  const remaining = db.query(`
    SELECT id FROM published_quizzes
    WHERE teacher_id = ? AND grade = ? AND group_name = ? AND subject = ?
    ORDER BY quiz_number ASC, created_at ASC
  `).all(teacherId, grade, groupName, subject) as { id: string }[]

  remaining.forEach((q, index) => {
    const n = index + 1
    db.run(
      'UPDATE published_quizzes SET quiz_number = ?, title = ? WHERE id = ?',
      [n, `Quiz ${n}`, q.id],
    )
  })
}

/** Renumber all quiz sequences visible to a student in their class. */
export function renumberQuizzesVisibleToStudent(
  schoolId: string,
  grade: number,
  groupName: string,
) {
  const scopes = db.query(`
    SELECT DISTINCT teacher_id, grade, group_name, subject
    FROM published_quizzes
    WHERE school_id = ? AND grade = ? AND group_name = ?
  `).all(schoolId, grade, groupName) as Array<{
    teacher_id: string
    grade: number
    group_name: string
    subject: string
  }>

  for (const s of scopes) {
    renumberPublishedQuizzes(s.teacher_id, s.grade, s.group_name, s.subject)
  }
}
