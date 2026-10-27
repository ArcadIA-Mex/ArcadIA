import { db } from '../../db/runtime'

/** Helpers shared by several teacher route modules. */

export async function getTeacherClass(teacherId: string, classId: string) {
  return (await db.query(`
    SELECT id, grade, group_name, subject, school_id FROM classes
    WHERE id = ? AND teacher_id = ? AND is_active = 1
  `).get(classId, teacherId)) as { id: string; grade: number; group_name: string; subject: string; school_id: string } | null
}
