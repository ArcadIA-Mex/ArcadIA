import { db, withTransaction, lockPublication } from '../db/runtime'

/** Close gaps: Quiz 1, 2, 3… per teacher + grade + group + subject. */
export async function renumberPublishedQuizzes(
  teacherId: string,
  grade: number,
  groupName: string,
  subject: string,
) {
  return withTransaction(async () => {
    await lockPublication(`publications:${teacherId}`)
    const remaining = (await db.query(`
      SELECT id FROM published_quizzes
      WHERE teacher_id = ? AND grade = ? AND group_name = ? AND subject = ?
      ORDER BY quiz_number ASC, created_at ASC
    `).all(teacherId, grade, groupName, subject)) as { id: string }[]

    for (const [index, q] of remaining.entries()) {
      const n = index + 1
      await db.run(
        'UPDATE published_quizzes SET quiz_number = ?, title = ? WHERE id = ?',
        [n, `Quiz ${n}`, q.id],
      )
    }
  })
}

/** Renumber all quiz sequences visible to a student in their class. */
export async function renumberQuizzesVisibleToStudent(
  schoolId: string,
  grade: number,
  groupName: string,
) {
  const scopes = (await db.query(`
    SELECT DISTINCT teacher_id, grade, group_name, subject
    FROM published_quizzes
    WHERE school_id = ? AND grade = ? AND group_name = ?
  `).all(schoolId, grade, groupName)) as Array<{
    teacher_id: string
    grade: number
    group_name: string
    subject: string
  }>

  for (const s of scopes) {
    await renumberPublishedQuizzes(s.teacher_id, s.grade, s.group_name, s.subject)
  }
}
