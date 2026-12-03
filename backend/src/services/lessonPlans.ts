import { db } from '../db/runtime'
import { newId } from '../utils/id'
import { hideRecord } from './hiddenRecords'
import type { JWTPayload } from '../utils/jwt'
import {
  LESSON_LIMITS, isLessonDate, isLessonMinutes, parseLessonPlanContent,
  type LessonPlan, type LessonPlanContent, type LessonPlanSummary,
} from '@shared/lessons/lessonPlanContract'

/**
 * Saved lesson plans. Every query is scoped to the owning teacher and school, so another
 * teacher, or the same teacher id in another school, gets "not found".
 */

type Owner = Pick<JWTPayload, 'sub' | 'schoolId'>

interface LessonRow {
  id: string
  class_id: string
  grade: number
  group_name: string
  subject: string
  title: string
  topic: string
  unit_id: string | null
  minutes: number
  lesson_date: string | null
  content_json?: string
  revision: number
  created_at: number
  updated_at: number
}

export class LessonPlanError extends Error {
  constructor(readonly status: 400 | 404 | 409, readonly code: string, message: string, readonly lesson?: LessonPlan) {
    super(message)
    this.name = 'LessonPlanError'
  }
}

const SUMMARY_COLUMNS = `l.id, l.class_id, c.grade, c.group_name, c.subject, l.title, l.topic, l.unit_id, l.minutes,
  l.lesson_date, l.revision, l.created_at, l.updated_at`
const COLUMNS = `${SUMMARY_COLUMNS}, l.content_json`
const FROM = 'lesson_plans l JOIN classes c ON c.id = l.class_id'
const now = () => Math.floor(Date.now() / 1000)

function toSummary(row: LessonRow): LessonPlanSummary {
  return {
    id: row.id,
    classId: row.class_id,
    grade: Number(row.grade),
    groupName: row.group_name,
    subject: row.subject,
    title: row.title,
    topic: row.topic,
    unitId: row.unit_id,
    minutes: Number(row.minutes),
    lessonDate: row.lesson_date,
    revision: Number(row.revision),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

const toLesson = (row: LessonRow): LessonPlan => ({ ...toSummary(row), content: JSON.parse(row.content_json!) as LessonPlanContent })

const invalid = (message = 'Plan de clase inválido') => new LessonPlanError(400, 'lesson_invalid', message)
const notFound = () => new LessonPlanError(404, 'lesson_not_found', 'Plan de clase no encontrado')

/** Content checked against the lesson length, as stored JSON. */
export function checkedLessonContent(value: unknown, minutes: unknown) {
  if (!isLessonMinutes(minutes)) throw invalid('La clase debe durar entre 30 y 120 minutos')
  const content = parseLessonPlanContent(value, minutes)
  if (!content) throw invalid()
  const json = JSON.stringify(content)
  if (json.length > LESSON_LIMITS.bytes) throw new LessonPlanError(400, 'lesson_too_large', 'Plan de clase demasiado grande')
  return { content, json, minutes }
}

function checkedTitle(value: unknown) {
  const title = typeof value === 'string' ? value.trim() : ''
  if (!title || title.length > LESSON_LIMITS.titleChars) throw invalid('El plan necesita un título')
  return title
}

function checkedDate(value: unknown) {
  if (value === null || value === undefined || value === '') return null
  if (!isLessonDate(value)) throw invalid('Fecha de la clase inválida')
  return value
}

async function findRow(owner: Owner, id: string) {
  return (await db.query(`SELECT ${COLUMNS} FROM ${FROM} WHERE l.id = ? AND l.teacher_id = ? AND l.school_id = ?`)
    .get(id, owner.sub, owner.schoolId)) as LessonRow | null
}

export async function getLessonPlan(owner: Owner, id: string): Promise<LessonPlan | null> {
  const row = await findRow(owner, id)
  return row ? toLesson(row) : null
}

/** The plan an assistant action already created, so a retry can skip generating it again. */
export async function findLessonPlanBySource(owner: Owner, sourceActionId: string): Promise<LessonPlan | null> {
  const row = (await db.query(`SELECT ${COLUMNS} FROM ${FROM} WHERE l.source_action_id = ? AND l.teacher_id = ? AND l.school_id = ?`)
    .get(sourceActionId, owner.sub, owner.schoolId)) as LessonRow | null
  return row ? toLesson(row) : null
}

/**
 * Saves a new plan for a class the caller has already checked with getTeacherClass. A
 * `sourceActionId` makes creation idempotent: two saves for the same assistant action
 * return the one plan the first created.
 */
export async function insertLessonPlan(owner: Owner, input: {
  classId: string
  title: unknown
  topic: string
  unitId: string | null
  minutes: unknown
  lessonDate?: unknown
  content: unknown
  sourceActionId?: string
}): Promise<LessonPlan> {
  const { json, minutes } = checkedLessonContent(input.content, input.minutes)
  const title = checkedTitle(input.title)
  const lessonDate = checkedDate(input.lessonDate)
  const id = newId()
  const time = now()
  await db.run(`INSERT INTO lesson_plans
      (id, teacher_id, school_id, class_id, title, topic, unit_id, minutes, lesson_date, content_json, revision, source_action_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    ON CONFLICT (source_action_id) DO NOTHING`,
  [id, owner.sub, owner.schoolId, input.classId, title, input.topic.slice(0, LESSON_LIMITS.topicChars), input.unitId,
    minutes, lessonDate, json, input.sourceActionId ?? null, time, time])
  const saved = input.sourceActionId ? await findLessonPlanBySource(owner, input.sourceActionId) : await getLessonPlan(owner, id)
  if (!saved) throw new LessonPlanError(409, 'lesson_conflict', 'El plan de clase ya existe')
  return saved
}

export async function listLessonPlans(owner: Owner, filters: { classId?: unknown } = {}): Promise<LessonPlanSummary[]> {
  const where = ['l.teacher_id = ?', 'l.school_id = ?']
  const params: unknown[] = [owner.sub, owner.schoolId]
  if (typeof filters.classId === 'string' && filters.classId) { where.push('l.class_id = ?'); params.push(filters.classId) }
  const rows = (await db.query(`SELECT ${SUMMARY_COLUMNS} FROM ${FROM} WHERE ${where.join(' AND ')}
    ORDER BY l.updated_at DESC, l.id DESC LIMIT 100`).all(...params)) as LessonRow[]
  return rows.map(toSummary)
}

/**
 * Replaces a plan when `revision` is still current, so two tabs can't silently overwrite
 * each other. A stale revision gets 409 `lesson_changed` with the saved plan.
 */
export async function updateLessonPlan(owner: Owner, id: string, input: {
  revision: unknown
  content: unknown
  minutes?: unknown
  title?: unknown
  lessonDate?: unknown
}): Promise<LessonPlan> {
  const row = await findRow(owner, id)
  if (!row) throw notFound()
  if (!Number.isInteger(input.revision)) throw invalid('Falta la revisión del plan')
  const { json, minutes } = checkedLessonContent(input.content, input.minutes === undefined ? Number(row.minutes) : input.minutes)
  const title = input.title === undefined ? row.title : checkedTitle(input.title)
  const lessonDate = input.lessonDate === undefined ? row.lesson_date : checkedDate(input.lessonDate)
  const updated = await db.query(`UPDATE lesson_plans
    SET content_json = ?, minutes = ?, title = ?, lesson_date = ?, revision = revision + 1, updated_at = ?
    WHERE id = ? AND teacher_id = ? AND school_id = ? AND revision = ?
    RETURNING id, class_id, title, topic, unit_id, minutes, lesson_date, content_json, revision, created_at, updated_at`)
    .get(json, minutes, title, lessonDate, now(), id, owner.sub, owner.schoolId, input.revision) as LessonRow | null
  // The class never changes on an edit, so its labels come from the row read above.
  if (updated) return toLesson({ ...updated, grade: row.grade, group_name: row.group_name, subject: row.subject })
  const current = await findRow(owner, id)
  if (!current) throw notFound()
  throw new LessonPlanError(409, 'lesson_changed', 'El plan cambió en otra pestaña', toLesson(current))
}

/** "Delete": kept 30 days in hidden_records, then purged. */
export async function hideLessonPlan(owner: Owner, id: string) {
  const hidden = await hideRecord({
    entity: 'lesson_plan', recordId: id, schoolId: owner.schoolId, hiddenBy: owner.sub,
    item: { table: 'lesson_plans', where: 'id = ? AND teacher_id = ? AND school_id = ?', params: [id, owner.sub, owner.schoolId] },
  })
  if (!hidden) throw notFound()
}
