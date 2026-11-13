import { db, isPostgres, withTransaction } from '../db/runtime'
import { mexicoDayStart } from '../utils/calendar'
import { newId } from '../utils/id'
import type { JWTPayload } from '../utils/jwt'

/**
 * The student's daily AI quota. Every AI request a student makes reserves one
 * `prompt_logs` row before the model runs, and the row is deleted when the request is
 * refused or fails. The row is also what teachers see in Monitor.
 */

export type PromptAgent = 'explica' | 'resumia' | 'destaca' | 'planifica' | 'busca'

export interface PromptLimits {
  dailyLimit: number
  buscaDailyLimit: number
  isEnabled: boolean
}

export async function getPromptLimits(schoolId: string, grade: number, groupName: string | null, studentId: string): Promise<PromptLimits> {
  // Student-specific limit takes priority, then group/grade limit, then school default
  const specific = (await db.query(`
    SELECT daily_limit, busca_daily_limit, is_enabled FROM prompt_limits
    WHERE school_id = ? AND student_id = ?
    ORDER BY updated_at DESC LIMIT 1
  `).get(schoolId, studentId)) as any

  const group = (await db.query(`
    SELECT daily_limit, busca_daily_limit, is_enabled FROM prompt_limits
    WHERE school_id = ? AND grade = ? AND (group_name = ? OR group_name IS NULL) AND student_id IS NULL
    ORDER BY group_name DESC NULLS LAST, updated_at DESC NULLS LAST LIMIT 1
  `).get(schoolId, grade, groupName)) as any

  return {
    dailyLimit: specific?.daily_limit ?? group?.daily_limit ?? 30,
    buscaDailyLimit: specific?.busca_daily_limit ?? group?.busca_daily_limit ?? 10,
    isEnabled: (specific?.is_enabled ?? group?.is_enabled ?? 1) === 1,
  }
}

export const getStudentLimits = (user: JWTPayload) => getPromptLimits(user.schoolId, user.grade ?? 7, user.groupName ?? null, user.sub)

export async function countTodayPrompts(userId: string, agent?: string): Promise<number> {
  const dayStart = mexicoDayStart()
  if (agent) {
    const row = (await db.query('SELECT COUNT(*) as cnt FROM prompt_logs WHERE user_id = ? AND agent = ? AND created_at >= ?')
      .get(userId, agent, dayStart)) as any
    return row?.cnt ?? 0
  }
  const row = (await db.query('SELECT COUNT(*) as cnt FROM prompt_logs WHERE user_id = ? AND created_at >= ?')
    .get(userId, dayStart)) as any
  return row?.cnt ?? 0
}

export type PromptReservation =
  | { ok: true; id: string }
  | { ok: false; status: 429; body: { error: string; limitReached: true } }

/**
 * Reserves one prompt for today, or says which limit was reached. The count and the insert
 * run in one transaction, under a per-student advisory lock on Postgres, so two requests
 * at once can't both take the last prompt.
 */
export async function reservePrompt(
  user: JWTPayload,
  limits: PromptLimits,
  entry: { agent: PromptAgent; subject: string | null; prompt: string; id?: string },
): Promise<PromptReservation> {
  const id = entry.id ?? newId()
  return withTransaction(async (): Promise<PromptReservation> => {
    if (isPostgres) await db.query('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))').get(`quota:${user.sub}`)
    const dailyTotal = await countTodayPrompts(user.sub)
    const effectiveLimit = entry.agent === 'busca' ? limits.buscaDailyLimit : limits.dailyLimit
    const agentCount = await countTodayPrompts(user.sub, entry.agent)

    if (agentCount >= effectiveLimit) {
      return { ok: false, status: 429, body: {
        error: `Alcanzaste el límite diario de ${effectiveLimit} consulta(s) para ${entry.agent}. Intenta mañana.`,
        limitReached: true,
      } }
    }

    if (entry.agent !== 'busca' && dailyTotal >= limits.dailyLimit) {
      return { ok: false, status: 429, body: {
        error: `Alcanzaste el límite diario de ${limits.dailyLimit} consultas. Intenta mañana.`,
        limitReached: true,
      } }
    }
    await db.run(`INSERT INTO prompt_logs (id, user_id, school_id, grade, group_name, agent, subject, prompt, response_preview, tokens_used)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [id, user.sub, user.schoolId, user.grade ?? 7,
        user.groupName ?? null, entry.agent, entry.subject, entry.prompt.slice(0, 500), '', 0])
    return { ok: true, id }
  })
}

/** Gives a reserved prompt back, for a refused or failed request. */
export async function refundPrompt(reservationId: string): Promise<void> {
  await db.run('DELETE FROM prompt_logs WHERE id = ?', [reservationId])
}
