import { db } from '../db/runtime'
import { newId } from '../utils/id'
import { hideRecord } from './hiddenRecords'
import type { JWTPayload } from '../utils/jwt'
import { getTeacherClass } from './teacherClasses'
import {
  DRAFT_KINDS, DRAFT_LIMITS, parseDraftContent, publishedKindOf,
  type AssessmentDraft, type DraftContent, type DraftKind, type DraftOrigin, type DraftStatus, type PublishedKind,
} from '@shared/assessments/draftContract'

/**
 * Assessment drafts: saved but unpublished tareas, asignaciones, cuestionarios and exámenes.
 * Every query is scoped to the owning teacher and school. Students never read this table.
 */

type Owner = Pick<JWTPayload, 'sub' | 'schoolId'>

interface DraftRow {
  id: string
  class_id: string
  kind: DraftKind
  title: string
  content_json: string
  revision: number
  origin: DraftOrigin
  status: DraftStatus
  published_kind: PublishedKind | null
  published_id: string | null
  created_at: number
  updated_at: number
}

export class DraftError extends Error {
  constructor(readonly status: 400 | 404 | 409, readonly code: string, message: string, readonly draft?: AssessmentDraft) {
    super(message)
    this.name = 'DraftError'
  }
}

const COLUMNS = 'id, class_id, kind, title, content_json, revision, origin, status, published_kind, published_id, created_at, updated_at'
const now = () => Math.floor(Date.now() / 1000)

export function isDraftKind(value: unknown): value is DraftKind {
  return typeof value === 'string' && (DRAFT_KINDS as readonly string[]).includes(value)
}

function toDraft(row: DraftRow): AssessmentDraft {
  return {
    id: row.id,
    kind: row.kind,
    classId: row.class_id,
    status: row.status,
    origin: row.origin,
    revision: Number(row.revision),
    title: row.title,
    content: JSON.parse(row.content_json) as DraftContent,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    published: row.published_kind && row.published_id ? { kind: row.published_kind, id: row.published_id } : null,
  }
}

function checkedContent(kind: DraftKind, value: unknown) {
  const content = parseDraftContent(kind, value)
  if (!content) throw new DraftError(400, 'draft_invalid', 'Contenido del borrador inválido')
  const json = JSON.stringify(content)
  if (json.length > DRAFT_LIMITS.bytes) throw new DraftError(400, 'draft_too_large', 'Borrador demasiado grande')
  return { content, json, title: content.title.trim() }
}

async function requireClass(owner: Owner, classId: unknown) {
  const cls = typeof classId === 'string' && classId ? await getTeacherClass(owner, classId) : null
  if (!cls) throw new DraftError(404, 'class_not_found', 'Clase no encontrada')
  return cls
}

async function findRow(owner: Owner, id: string) {
  return (await db.query(`SELECT ${COLUMNS} FROM assessment_drafts WHERE id = ? AND teacher_id = ? AND school_id = ?`)
    .get(id, owner.sub, owner.schoolId)) as DraftRow | null
}

export async function getDraft(owner: Owner, id: string): Promise<AssessmentDraft | null> {
  const row = await findRow(owner, id)
  return row && row.status !== 'discarded' ? toDraft(row) : null
}

/**
 * Saves a new draft. A `sourceActionId` makes creation idempotent: retrying the same
 * assistant action returns the draft it already created instead of a duplicate.
 */
export async function createDraft(owner: Owner, input: {
  classId: unknown
  kind: unknown
  content: unknown
  origin: DraftOrigin
  sourceActionId?: string
}): Promise<AssessmentDraft> {
  if (!isDraftKind(input.kind)) throw new DraftError(400, 'draft_invalid', 'Tipo de borrador inválido')
  const cls = await requireClass(owner, input.classId)
  const { json, title } = checkedContent(input.kind, input.content)
  const id = newId()
  const time = now()
  await db.run(`INSERT INTO assessment_drafts
      (id, teacher_id, school_id, class_id, kind, title, content_json, revision, origin, source_action_id, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'draft', ?, ?)
    ON CONFLICT (source_action_id) DO NOTHING`,
  [id, owner.sub, owner.schoolId, cls.id, input.kind, title, json, input.origin, input.sourceActionId ?? null, time, time])
  const row = input.sourceActionId
    ? (await db.query(`SELECT ${COLUMNS} FROM assessment_drafts WHERE source_action_id = ? AND teacher_id = ? AND school_id = ?`)
      .get(input.sourceActionId, owner.sub, owner.schoolId)) as DraftRow | null
    : await findRow(owner, id)
  if (!row) throw new DraftError(409, 'draft_conflict', 'El borrador ya existe')
  return toDraft(row)
}

export async function listDrafts(owner: Owner, filters: { status?: unknown; kind?: unknown; classId?: unknown } = {}) {
  const where = ['teacher_id = ?', 'school_id = ?']
  const params: unknown[] = [owner.sub, owner.schoolId]
  const status = filters.status === 'published' ? 'published' : 'draft'
  where.push('status = ?')
  params.push(status)
  if (isDraftKind(filters.kind)) { where.push('kind = ?'); params.push(filters.kind) }
  if (typeof filters.classId === 'string' && filters.classId) { where.push('class_id = ?'); params.push(filters.classId) }
  const rows = (await db.query(`SELECT ${COLUMNS} FROM assessment_drafts WHERE ${where.join(' AND ')}
    ORDER BY updated_at DESC, id DESC LIMIT 50`).all(...params)) as DraftRow[]
  return rows.map(toDraft)
}

/** Replaces the content when `revision` is still current, so two tabs can't silently overwrite each other. */
export async function updateDraft(owner: Owner, id: string, input: { revision: unknown; content: unknown; classId?: unknown }) {
  const row = await findRow(owner, id)
  if (!row || row.status === 'discarded') throw new DraftError(404, 'draft_not_found', 'Borrador no encontrado')
  if (row.status === 'published') throw new DraftError(409, 'draft_published', 'El borrador ya se publicó', toDraft(row))
  if (!Number.isInteger(input.revision)) throw new DraftError(400, 'draft_invalid', 'Falta la revisión del borrador')
  const { json, title } = checkedContent(row.kind, input.content)
  const classId = input.classId === undefined ? row.class_id : (await requireClass(owner, input.classId)).id
  const updated = await db.query(`UPDATE assessment_drafts
    SET content_json = ?, title = ?, class_id = ?, revision = revision + 1, updated_at = ?
    WHERE id = ? AND teacher_id = ? AND school_id = ? AND status = 'draft' AND revision = ?
    RETURNING ${COLUMNS}`).get(json, title, classId, now(), id, owner.sub, owner.schoolId, input.revision) as DraftRow | null
  if (updated) return toDraft(updated)
  const current = await findRow(owner, id)
  if (!current || current.status === 'discarded') throw new DraftError(404, 'draft_not_found', 'Borrador no encontrado')
  if (current.status === 'published') throw new DraftError(409, 'draft_published', 'El borrador ya se publicó', toDraft(current))
  throw new DraftError(409, 'draft_changed', 'El borrador cambió en otra pestaña', toDraft(current))
}

/**
 * Hides an unpublished draft: kept 30 days in hidden_records, then purged. Published drafts
 * can't be discarded; they stay as the record of where a published assessment came from.
 * Drafts discarded before hiding existed keep their old 'discarded' status.
 */
export async function discardDraft(owner: Owner, id: string) {
  const discarded = await hideRecord({
    entity: 'draft', recordId: id, schoolId: owner.schoolId, hiddenBy: owner.sub,
    item: { table: 'assessment_drafts', where: "id = ? AND teacher_id = ? AND school_id = ? AND status = 'draft'", params: [id, owner.sub, owner.schoolId] },
  })
  if (discarded) return
  const current = await findRow(owner, id)
  if (current?.status === 'published') throw new DraftError(409, 'draft_published', 'El borrador ya se publicó', toDraft(current))
  throw new DraftError(404, 'draft_not_found', 'Borrador no encontrado')
}

/**
 * Marks a draft as published by the assessment it became. Call it inside the publish
 * transaction: false means the draft was already published, discarded, not this teacher's,
 * or of the other kind, and the caller should roll the publication back.
 */
export async function markDraftPublished(owner: Owner, draftId: string, publishedKind: PublishedKind, publishedId: string) {
  const kinds = DRAFT_KINDS.filter(kind => publishedKindOf(kind) === publishedKind)
  const time = now()
  const row = await db.query(`UPDATE assessment_drafts
    SET status = 'published', published_kind = ?, published_id = ?, published_at = ?, updated_at = ?
    WHERE id = ? AND teacher_id = ? AND school_id = ? AND status = 'draft' AND kind IN (${kinds.map(() => '?').join(', ')})
    RETURNING id`).get(publishedKind, publishedId, time, time, draftId, owner.sub, owner.schoolId, ...kinds)
  return !!row
}
