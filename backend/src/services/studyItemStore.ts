import { db } from '../db/runtime'
import { newId } from '../utils/id'
import { hideRecord } from './hiddenRecords'
import type { JWTPayload } from '../utils/jwt'
import {
  STUDY_LIMITS, parseStudyAttempt, parseStudyContent, scoreStudyAttempt, studySize,
  type StudyAttempt, type StudyContent, type StudyItem, type StudyItemSummary, type StudyKind,
} from '@shared/study/studyContract'

/**
 * Saved study items. Every query is scoped to the owning student and school, so another
 * student, or the same id in another school, gets "not found". Teachers never reach these
 * functions: the student routes require the student role.
 */

export type StudyOwner = Pick<JWTPayload, 'sub' | 'schoolId'>

interface StudyRow {
  id: string
  kind: StudyKind
  subject: string
  section_id: string | null
  title: string
  content_json: string
  revision: number
  last_attempt_json: string | null
  created_at: number
  updated_at: number
}

export class StudyItemError extends Error {
  constructor(readonly status: 400 | 404 | 409, readonly code: string, message: string, readonly item?: StudyItem) {
    super(message)
    this.name = 'StudyItemError'
  }
}

const COLUMNS = 'id, kind, subject, section_id, title, content_json, revision, last_attempt_json, created_at, updated_at'
const now = () => Math.floor(Date.now() / 1000)

function readAttempt(json: string | null): StudyAttempt | null {
  if (!json) return null
  try { return parseStudyAttempt(JSON.parse(json)) } catch { return null }
}

function toItem(row: StudyRow): StudyItem {
  return {
    id: row.id,
    kind: row.kind,
    subject: row.subject,
    sectionId: row.section_id,
    title: row.title,
    revision: Number(row.revision),
    content: JSON.parse(row.content_json) as StudyContent,
    lastAttempt: readAttempt(row.last_attempt_json),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  } as StudyItem
}

function toSummary(row: StudyRow): StudyItemSummary {
  const { content, ...item } = toItem(row)
  return { ...item, size: studySize(item.kind, content) }
}

const invalid = (message = 'Contenido de estudio inválido') => new StudyItemError(400, 'study_invalid', message)
export const studyNotFound = () => new StudyItemError(404, 'study_not_found', 'No encontramos ese material de estudio')

/** Content checked for its kind, as stored JSON. */
export function checkedStudyContent(kind: StudyKind, value: unknown) {
  const content = parseStudyContent(kind, value)
  if (!content) throw invalid()
  const json = JSON.stringify(content)
  if (json.length > STUDY_LIMITS.bytes) throw new StudyItemError(400, 'study_too_large', 'El material de estudio es demasiado grande')
  return { content, json }
}

function checkedTitle(value: unknown) {
  const title = typeof value === 'string' ? value.trim() : ''
  if (!title || title.length > STUDY_LIMITS.titleChars) throw invalid('El material necesita un título')
  return title
}

async function findRow(owner: StudyOwner, id: string) {
  return (await db.query(`SELECT ${COLUMNS} FROM student_study_items WHERE id = ? AND student_id = ? AND school_id = ?`)
    .get(id, owner.sub, owner.schoolId)) as StudyRow | null
}

export async function getStudyItem(owner: StudyOwner, id: string): Promise<StudyItem | null> {
  const row = await findRow(owner, id)
  return row ? toItem(row) : null
}

/** The item an assistant action already created, so a retry can skip generating it again. */
export async function findStudyItemBySource(owner: StudyOwner, sourceActionId: string): Promise<StudyItem | null> {
  const row = (await db.query(`SELECT ${COLUMNS} FROM student_study_items WHERE source_action_id = ? AND student_id = ? AND school_id = ?`)
    .get(sourceActionId, owner.sub, owner.schoolId)) as StudyRow | null
  return row ? toItem(row) : null
}

/**
 * Saves a new item. A `sourceActionId` makes creation idempotent: two saves for the same
 * assistant action return the one item the first created.
 */
export async function insertStudyItem(owner: StudyOwner, input: {
  kind: StudyKind
  subject: string
  sectionId: string | null
  title: unknown
  content: unknown
  sourceActionId?: string
}): Promise<StudyItem> {
  const { json } = checkedStudyContent(input.kind, input.content)
  const title = checkedTitle(input.title)
  const id = newId()
  const time = now()
  await db.run(`INSERT INTO student_study_items
      (id, student_id, school_id, kind, subject, section_id, title, content_json, revision, last_attempt_json, source_action_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, ?, ?, ?)
    ON CONFLICT (source_action_id) DO NOTHING`,
  [id, owner.sub, owner.schoolId, input.kind, input.subject.slice(0, STUDY_LIMITS.subjectChars), input.sectionId, title, json,
    input.sourceActionId ?? null, time, time])
  const saved = input.sourceActionId ? await findStudyItemBySource(owner, input.sourceActionId) : await getStudyItem(owner, id)
  if (!saved) throw new StudyItemError(409, 'study_conflict', 'El material de estudio ya existe')
  return saved
}

export async function listStudyItems(owner: StudyOwner, filters: { subject?: unknown } = {}): Promise<StudyItemSummary[]> {
  const where = ['student_id = ?', 'school_id = ?']
  const params: unknown[] = [owner.sub, owner.schoolId]
  if (typeof filters.subject === 'string' && filters.subject) { where.push('subject = ?'); params.push(filters.subject) }
  const rows = (await db.query(`SELECT ${COLUMNS} FROM student_study_items WHERE ${where.join(' AND ')}
    ORDER BY updated_at DESC, id DESC LIMIT 100`).all(...params)) as StudyRow[]
  return rows.map(toSummary)
}

/**
 * Replaces an item's content when `revision` is still current, so two tabs can't silently
 * overwrite each other. A stale revision gets 409 `study_changed` with the saved item.
 */
export async function updateStudyItem(owner: StudyOwner, id: string, input: { revision: unknown; content: unknown; title?: unknown }): Promise<StudyItem> {
  const row = await findRow(owner, id)
  if (!row) throw studyNotFound()
  if (!Number.isInteger(input.revision)) throw invalid('Falta la revisión del material')
  const { json } = checkedStudyContent(row.kind, input.content)
  const title = input.title === undefined ? row.title : checkedTitle(input.title)
  const updated = await db.query(`UPDATE student_study_items
    SET content_json = ?, title = ?, revision = revision + 1, updated_at = ?
    WHERE id = ? AND student_id = ? AND school_id = ? AND revision = ?
    RETURNING ${COLUMNS}`)
    .get(json, title, now(), id, owner.sub, owner.schoolId, input.revision) as StudyRow | null
  if (updated) return toItem(updated)
  const current = await findRow(owner, id)
  if (!current) throw studyNotFound()
  throw new StudyItemError(409, 'study_changed', 'Este material cambió en otra pestaña', toItem(current))
}

/** Scores and stores the student's latest try. Only the last one is kept. */
export async function recordStudyAttempt(owner: StudyOwner, id: string, body: unknown): Promise<StudyItem> {
  const row = await findRow(owner, id)
  if (!row) throw studyNotFound()
  const item = toItem(row)
  if (item.kind === 'study_plan') throw new StudyItemError(400, 'study_attempt_unsupported', 'Los planes de estudio no tienen intentos')
  const scored = scoreStudyAttempt(item, body)
  if (!scored) throw new StudyItemError(400, 'study_attempt_invalid', 'Intento inválido')
  const time = now()
  const attempt: StudyAttempt = { ...scored, submittedAt: time }
  const updated = await db.query(`UPDATE student_study_items SET last_attempt_json = ?, updated_at = ?
    WHERE id = ? AND student_id = ? AND school_id = ? RETURNING ${COLUMNS}`)
    .get(JSON.stringify(attempt), time, id, owner.sub, owner.schoolId) as StudyRow | null
  if (!updated) throw studyNotFound()
  return toItem(updated)
}

/** "Delete": kept 30 days in hidden_records, then purged. */
export async function hideStudyItem(owner: StudyOwner, id: string) {
  const hidden = await hideRecord({
    entity: 'study_item', recordId: id, schoolId: owner.schoolId, hiddenBy: owner.sub,
    item: { table: 'student_study_items', where: 'id = ? AND student_id = ? AND school_id = ?', params: [id, owner.sub, owner.schoolId] },
  })
  if (!hidden) throw studyNotFound()
}
