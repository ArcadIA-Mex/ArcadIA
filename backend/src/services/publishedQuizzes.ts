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
        [n, `Cuestionario ${n}`, q.id],
      )
    }
  })
}
