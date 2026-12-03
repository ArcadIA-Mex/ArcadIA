import { MAX_USER_FILES } from '@shared/files/contract'
import { DatabaseError, db, isPostgres, withTransaction } from '../db/runtime'
import { renumberPublishedAssignments } from './publishedAssignments'
import { renumberPublishedQuizzes } from './publishedQuizzes'
import { envNumber } from '../utils/env'
import { newId } from '../utils/id'
import { log } from '../utils/logger'

/**
 * "Delete" in the app hides. The item and every row that belongs to it are copied into
 * hidden_records, one archive row per live row, then removed from the live tables, all in
 * one transaction. Reads never see hidden items, so no query has to filter them. The
 * archive is kept HIDDEN_RETENTION_DAYS (default 30) for recovery, then purged.
 *
 * The database copies each row itself (INSERT … SELECT), so file contents never pass
 * through this process and no single value grows with the size of a class.
 */
export type HiddenEntity =
  | 'assignment' | 'quiz' | 'mass_grading_paper' | 'draft'
  | 'lesson_plan' | 'user_file' | 'class_note_file' | 'study_item'

/**
 * A set of live rows: `where` is SQL over the table's own columns, unqualified, with `?`
 * parameters. Written by this codebase only, never from request input.
 */
export interface HiddenRowSet { table: string; where: string; params: unknown[] }

export interface HideRequest {
  entity: HiddenEntity
  recordId: string
  schoolId: string
  /** The user who hid it. */
  hiddenBy: string
  /** The item's own row. Matching nothing (gone, or not the caller's) hides nothing. */
  item: HiddenRowSet
  /** Rows that go with it, in restore order (a row's parent before the row). Removed in reverse. */
  children?: HiddenRowSet[]
}

const retention = envNumber('HIDDEN_RETENTION_DAYS', 30)
if (!Number.isInteger(retention) || retention < 1) throw new Error('HIDDEN_RETENTION_DAYS must be a whole number of days, 1 or more.')
export const hiddenRetentionDays = retention
export const hiddenCutoff = (now = Date.now()) => Math.floor(now / 1000) - retention * 86400

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`

/** The table's current columns, in order. */
async function liveColumns(table: string): Promise<string[]> {
  const rows = isPostgres
    ? await db.query("SELECT column_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ? ORDER BY ordinal_position").all(table)
    : await db.query(`PRAGMA table_info(${quote(table)})`).all()
  return (rows as { name: string }[]).map(row => row.name)
}

/** One live row as JSON text, built by the database. */
async function rowJsonSql(table: string): Promise<string> {
  if (isPostgres) return `row_to_json(${quote(table)}.*)::text`
  const pairs = (await liveColumns(table)).map(name => `'${name.replace(/'/g, "''")}', ${quote(table)}.${quote(name)}`)
  return `json_object(${pairs.join(', ')})`
}

const randomIdSql = isPostgres ? `md5(random()::text || clock_timestamp()::text)` : `lower(hex(randomblob(16)))`

/** Where each kind of hidden item lives when it is live. */
const LIVE_TABLE: Record<HiddenEntity, string> = {
  assignment: 'published_assignments',
  quiz: 'published_quizzes',
  mass_grading_paper: 'bulk_grading_documents',
  draft: 'assessment_drafts',
  lesson_plan: 'lesson_plans',
  user_file: 'user_files',
  class_note_file: 'class_note_files',
  study_item: 'student_study_items',
}
export const hiddenEntities = Object.keys(LIVE_TABLE) as HiddenEntity[]

/** Rows that can be hidden with an item. Nothing else is ever archived or re-inserted. */
const CHILD_TABLES = new Set(['assignment_submissions', 'assignment_files', 'bulk_grading_sessions', 'bulk_grading_documents', 'quiz_attempts'])

/**
 * `table` and `where` go into SQL as written, so only known tables are accepted, the item's
 * table must be its kind's, and a `where` can't hold a second statement. A careless caller
 * fails loudly here instead of archiving or deleting something unexpected.
 */
function assertKnownSets(entity: HiddenEntity, item: HiddenRowSet, children: HiddenRowSet[]) {
  if (LIVE_TABLE[entity] !== item.table) throw new Error(`hideRecord: ${entity} lives in ${LIVE_TABLE[entity]}, not ${item.table}`)
  for (const set of [item, ...children]) {
    if (set !== item && !CHILD_TABLES.has(set.table)) throw new Error(`hideRecord: ${set.table} is not a table that can be hidden with an item`)
    if (/;|--|\/\*/.test(set.where)) throw new Error(`hideRecord: the condition for ${set.table} must be one plain WHERE clause`)
  }
}
function assertRestorable(table: string) {
  if (!Object.values(LIVE_TABLE).includes(table) && !CHILD_TABLES.has(table)) throw new Error(`restore: ${table} is not a table hidden items come from`)
}

/**
 * Archive and remove in one transaction (joining the caller's, if any), so a failure
 * leaves the live rows untouched. Returns false when the item wasn't there to hide.
 */
export async function hideRecord({ entity, recordId, schoolId, hiddenBy, item, children = [] }: HideRequest): Promise<boolean> {
  assertKnownSets(entity, item, children)
  const sets = [item, ...children]
  const childRows = await withTransaction(async () => {
    // PostgreSQL: lock every row first. A student's submission or attempt arriving now waits
    // on its parent's lock and then fails cleanly once the parent is gone, and no row changes
    // between being copied and being removed. SQLite has one writer, so this can't happen there.
    if (isPostgres) {
      for (const set of sets) await db.query(`SELECT 1 FROM ${quote(set.table)} WHERE ${set.where} FOR UPDATE`).all(...set.params)
    }
    const found = await db.query(`SELECT COUNT(*) AS n FROM ${quote(item.table)} WHERE ${item.where}`).get(...item.params) as { n: number | string }
    if (Number(found.n) === 0) return null
    const hideId = newId()
    const hiddenAt = Math.floor(Date.now() / 1000)
    const counts: Record<string, number> = {}
    for (const [row_order, set] of sets.entries()) {
      const copied = await db.query(`INSERT INTO hidden_records
          (id, hide_id, entity, record_id, table_name, row_order, school_id, hidden_by, hidden_at, row_json)
        SELECT ${randomIdSql}, ?, ?, ?, ?, ?, ?, ?, ?, ${await rowJsonSql(set.table)}
        FROM ${quote(set.table)} WHERE ${set.where} RETURNING id`)
        .all(hideId, entity, recordId, set.table, row_order, schoolId, hiddenBy, hiddenAt, ...set.params)
      if (row_order > 0) counts[set.table] = (counts[set.table] ?? 0) + copied.length
    }
    // Children before parents, so foreign keys are satisfied at every step.
    for (const set of [...sets].reverse()) await db.run(`DELETE FROM ${quote(set.table)} WHERE ${set.where}`, set.params)
    return counts
  })
  if (!childRows) return false
  // Ids only: never titles, file names or content.
  log.info('record.hidden', { entity, recordId, userId: hiddenBy, schoolId, childRows })
  return true
}

/** When an archived row stops being kept regardless of retention: a student attachment's own expiry. */
const expiresAtSql = isPostgres ? `(row_json::json->>'expires_at')::bigint` : `json_extract(row_json, '$.expires_at')`

/**
 * Delete archived items older than the retention window, and hidden student attachments
 * whose own 30-day expiry has passed: a hidden copy never outlives the live one's promise.
 * Returns how many items went, by entity.
 */
export async function purgeHiddenRecords(now = Date.now()): Promise<Record<string, number>> {
  const nowSeconds = Math.floor(now / 1000)
  const counts: Record<string, number> = {}
  const tally = (rows: { entity: string; row_order: number | string }[], reason: 'retention' | 'expired') => {
    const purged: Record<string, number> = {}
    for (const { entity, row_order } of rows) if (Number(row_order) === 0) purged[entity] = (purged[entity] ?? 0) + 1
    for (const [entity, count] of Object.entries(purged)) {
      counts[entity] = (counts[entity] ?? 0) + count
      log.info('record.purged', { entity, count, reason, retentionDays: retention })
    }
  }
  tally(await db.query('DELETE FROM hidden_records WHERE hidden_at < ? RETURNING entity, row_order').all(hiddenCutoff(now)) as { entity: string; row_order: number | string }[], 'retention')
  tally(await db.query(`DELETE FROM hidden_records WHERE hide_id IN (
      SELECT hide_id FROM hidden_records WHERE entity = 'user_file' AND row_order = 0 AND ${expiresAtSql} <= ?
    ) RETURNING entity, row_order`).all(nowSeconds) as { entity: string; row_order: number | string }[], 'expired')
  return counts
}

/** Purge now and every 5 minutes. Server entrypoint only. */
export function startHiddenRecordsCleanup(): () => void {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try { await purgeHiddenRecords() }
    catch (error) { log.error('record.purge_failed', { error }) }
    finally { running = false }
  }
  void tick()
  const timer = setInterval(() => void tick(), 5 * 60_000)
  timer.unref()
  return () => clearInterval(timer)
}

export type RestoreFailure = 'not_found' | 'conflict' | 'missing_parent'
export class RestoreError extends Error {
  constructor(readonly reason: RestoreFailure, message: string) { super(message); this.name = 'RestoreError' }
}

/** Re-insert one archived row. Columns added since the hide take their defaults; fields of removed columns are dropped. */
async function reinsert(table: string, row: Record<string, unknown>, columns: Set<string>) {
  const names = Object.keys(row).filter(name => columns.has(name))
  await db.run(`INSERT INTO ${quote(table)} (${names.map(quote).join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
    names.map(name => row[name]))
}

/** A clash with a row added while the item was hidden, or a parent that no longer exists. */
function constraintFailure(error: unknown): RestoreFailure | null {
  const sqlstate = error instanceof DatabaseError ? error.sqlstate : undefined
  const code = String((error as { code?: unknown } | null)?.code ?? '')
  if (sqlstate === '23505' || code === 'SQLITE_CONSTRAINT_UNIQUE' || code === 'SQLITE_CONSTRAINT_PRIMARYKEY') return 'conflict'
  if (sqlstate === '23503' || code === 'SQLITE_CONSTRAINT_FOREIGNKEY') return 'missing_parent'
  return null
}

export interface RestoreResult {
  entity: HiddenEntity
  recordId: string
  schoolId: string
  childRows: Record<string, number>
  /** Things the operator should know, for example a user now over their file limit. */
  warnings: string[]
}

/**
 * Put a hidden item back: its own row first, then the rows that went with it in the order
 * they were saved, then its archive rows are deleted, all in one transaction. Rows are read
 * one at a time, so a large assignment never sits in memory at once. Nothing is
 * overwritten: if something took its place while it was hidden (the same file uploaded
 * again) or its class, user or assignment is gone, the restore refuses and the archive
 * stays. Assignments and quizzes are renumbered with their class. Possible only until the
 * retention purge.
 */
export async function restoreHiddenRecord(entity: HiddenEntity, recordId: string, restoredBy: string): Promise<RestoreResult> {
  if (!LIVE_TABLE[entity]) throw new RestoreError('not_found', `Unknown kind of item: ${entity}`)
  let result: RestoreResult
  try {
    result = await withTransaction(async () => {
      const hide = await db.query('SELECT hide_id, school_id FROM hidden_records WHERE entity = ? AND record_id = ? AND row_order = 0 ORDER BY hidden_at DESC LIMIT 1')
        .get(entity, recordId) as { hide_id: string; school_id: string } | null
      if (!hide) throw new RestoreError('not_found', `No hidden ${entity} ${recordId}: it was never hidden, was already restored, or was purged after ${retention} days.`)
      const rows = await db.query('SELECT id, table_name, row_order FROM hidden_records WHERE hide_id = ? ORDER BY row_order, id')
        .all(hide.hide_id) as { id: string; table_name: string; row_order: number | string }[]
      const columns = new Map<string, Set<string>>()
      const childRows: Record<string, number> = {}
      let item: Record<string, unknown> = {}
      for (const archived of rows) {
        assertRestorable(archived.table_name)
        if (!columns.has(archived.table_name)) columns.set(archived.table_name, new Set(await liveColumns(archived.table_name)))
        const { row_json } = await db.query('SELECT row_json FROM hidden_records WHERE id = ?').get(archived.id) as { row_json: string }
        const row = JSON.parse(row_json) as Record<string, unknown>
        await reinsert(archived.table_name, row, columns.get(archived.table_name)!)
        if (Number(archived.row_order) === 0) item = row
        else childRows[archived.table_name] = (childRows[archived.table_name] ?? 0) + 1
      }
      await db.run('DELETE FROM hidden_records WHERE hide_id = ?', [hide.hide_id])
      const owner = item as { teacher_id: string; grade: number; group_name: string; subject: string; user_id: string }
      if (entity === 'assignment') await renumberPublishedAssignments(owner.teacher_id, owner.grade, owner.group_name, owner.subject)
      if (entity === 'quiz') await renumberPublishedQuizzes(owner.teacher_id, owner.grade, owner.group_name, owner.subject)
      const warnings: string[] = []
      if (entity === 'user_file') {
        // Uploads stop at the limit, but a restore doesn't: say so rather than refuse.
        const files = await db.query('SELECT COUNT(*) AS n FROM user_files WHERE user_id = ?').get(owner.user_id) as { n: number | string }
        if (Number(files.n) > MAX_USER_FILES) warnings.push(`The owner now has ${files.n} files, over the limit of ${MAX_USER_FILES}; they can't upload more until they delete some.`)
      }
      return { entity, recordId, schoolId: hide.school_id, childRows, warnings }
    })
  } catch (error) {
    const reason = constraintFailure(error)
    if (!reason) throw error
    log.warn('record.restore_refused', { entity, recordId, reason, restoredBy })
    throw new RestoreError(reason, reason === 'conflict'
      ? `Can't restore ${entity} ${recordId}: something added while it was hidden takes its place (for example the same file uploaded again). Nothing was changed.`
      : `Can't restore ${entity} ${recordId}: something it belongs to (its class, user or assignment) no longer exists. Nothing was changed.`)
  }
  log.info('record.restored', { entity, recordId, schoolId: result.schoolId, restoredBy, childRows: result.childRows, overFileLimit: result.warnings.length > 0 || undefined })
  return result
}

export interface HiddenListing { entity: string; record_id: string; school_id: string; hidden_by: string; hidden_at: number }

/** Recently hidden items, newest first, for an operator choosing what to restore. */
export async function listHiddenRecords(schoolId?: string, limit = 50): Promise<HiddenListing[]> {
  const where = schoolId ? 'AND school_id = ?' : ''
  return await db.query(`SELECT entity, record_id, school_id, hidden_by, hidden_at FROM hidden_records WHERE row_order = 0 ${where}
    ORDER BY hidden_at DESC LIMIT ${Math.max(1, Math.min(500, Math.floor(limit)))}`)
    .all(...(schoolId ? [schoolId] : [])) as HiddenListing[]
}
