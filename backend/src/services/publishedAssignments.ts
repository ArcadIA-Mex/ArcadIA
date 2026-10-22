import { db, withTransaction, lockPublication } from '../db/runtime'

function numberedTitle(assignmentType: string | null, n: number): string {
  return assignmentType === 'qa' ? `Preguntas y respuestas ${n}` : `Text Analysis ${n}`
}

/** Renumber Text Analysis 1, 2, 3… per teacher + grade + group + subject. */
export async function renumberPublishedAssignments(
  teacherId: string,
  grade: number,
  groupName: string,
  subject: string,
) {
  return withTransaction(async () => {
    await lockPublication(`publications:${teacherId}`)
    const remaining = (await db.query(`
      SELECT id, assignment_type FROM published_assignments
      WHERE teacher_id = ? AND grade = ? AND group_name = ? AND subject = ?
      ORDER BY assignment_number ASC, created_at ASC
    `).all(teacherId, grade, groupName, subject)) as { id: string; assignment_type: string }[]

    for (const [index, a] of remaining.entries()) {
      const n = index + 1
      await db.run(
        "UPDATE published_assignments SET assignment_number = ?, title = CASE WHEN assignment_type = 'upload' THEN title ELSE ? END WHERE id = ?",
        [n, numberedTitle(a.assignment_type, n), a.id],
      )
    }
  })
}
