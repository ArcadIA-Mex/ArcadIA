import { db } from '../db/runtime'
import type { JWTPayload } from '../utils/jwt'

/** Teacher class lookups shared by the teacher routes and the assistant. */

export interface TeacherClass { id: string; grade: number; group_name: string; subject: string; school_id: string }

/** An active class taught by this teacher in their own school, or null. */
export async function getTeacherClass(user: Pick<JWTPayload, 'sub' | 'schoolId'>, classId: string) {
  return (await db.query(`
    SELECT id, grade, group_name, subject, school_id FROM classes
    WHERE id = ? AND teacher_id = ? AND school_id = ? AND is_active = 1
  `).get(classId, user.sub, user.schoolId)) as TeacherClass | null
}
