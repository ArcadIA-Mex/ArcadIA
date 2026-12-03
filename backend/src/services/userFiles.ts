/**
 * Private chat files. A user uploads a document or photo, the text is extracted
 * and kept, and the original bytes are dropped. Only the uploader can list,
 * read or delete a file, always within their school. Role-generic: teachers
 * use it now, students later (with expires_at set).
 *
 * File text never goes in logs or in any response except the short preview.
 */
import { createHash } from 'node:crypto'
import {
  MAX_USER_FILES, MAX_USER_FILE_BYTES, MAX_USER_FILE_TEXT_CHARS, RETRYABLE_USER_FILE_ERRORS, USER_FILE_PREVIEW_CHARS,
  type UserFile, type UserFileDetail, type UserFileErrorCode, type UserFileList, type UserFileRequestErrorCode,
} from '@shared/files/contract'
import { db, lockPublication, withTransaction } from '../db/runtime'
import { newId } from '../utils/id'
import { hideRecord } from './hiddenRecords'
import { extractTextFromDocument, type ParseErrorCode, type ParseProfileName } from './documentParser'
import { normalizeText } from './queryExpander'
import { log } from '../utils/logger'

export interface FileOwner {
  userId: string
  schoolId: string
  role: 'estudiante' | 'docente' | 'admin'
}

/** The parser stops at 60 s. This catches a call stuck waiting for a free AI slot. */
const EXTRACTION_DEADLINE_MS = 75_000
/** A processing row older than this lost its request (restart or crash). */
const STALE_PROCESSING_S = 150

const COLUMNS = 'id, client_upload_id, filename, mime_type, size_bytes, status, error_code, char_count, created_at, expires_at'

// ── Validation ───────────────────────────────────────────────────────────────

type Kind = 'pdf' | 'docx' | 'text' | 'png' | 'jpeg' | 'webp'
const KIND_BY_EXTENSION: Record<string, Kind> = {
  pdf: 'pdf', docx: 'docx', txt: 'text', md: 'text', png: 'png', jpg: 'jpeg', jpeg: 'jpeg', webp: 'webp',
}
const MIME_BY_KIND: Record<Exclude<Kind, 'text'>, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
}

function sniff(bytes: Buffer): Kind | null {
  const starts = (signature: number[] | string, offset = 0) =>
    bytes.subarray(offset, offset + signature.length).equals(Buffer.from(signature as any))
  if (starts('%PDF-')) return 'pdf'
  if (starts([0x50, 0x4b, 0x03, 0x04])) return 'docx'
  if (starts([137, 80, 78, 71, 13, 10, 26, 10])) return 'png'
  if (starts([0xff, 0xd8, 0xff])) return 'jpeg'
  if (starts('RIFF') && starts('WEBP', 8)) return 'webp'
  if (bytes.includes(0)) return null
  try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); return 'text' } catch { return null }
}

export interface ValidUpload {
  clientUploadId: string
  filename: string
  mimeType: string
  sizeBytes: number
  sha256: string
  base64: string
}

/** Canonical base64 of a known type whose bytes match its extension. The declared mime_type is ignored. */
export function validateUpload(body: unknown): ValidUpload | null {
  const b = body as { clientUploadId?: unknown; file?: { filename?: unknown; mime_type?: unknown; file_data?: unknown } } | null
  if (!b || typeof b !== 'object') return null
  if (typeof b.clientUploadId !== 'string' || !/^[A-Za-z0-9-]{16,80}$/.test(b.clientUploadId)) return null
  const f = b.file
  if (!f || typeof f !== 'object' || typeof f.filename !== 'string' || typeof f.file_data !== 'string') return null
  if (f.mime_type !== undefined && typeof f.mime_type !== 'string') return null
  const filename = f.filename.trim()
  if (!filename || filename.length > 200 || /[\x00-\x1f\x7f/\\]/.test(filename)) return null
  const expected = KIND_BY_EXTENSION[filename.includes('.') ? filename.split('.').pop()!.toLowerCase() : '']
  if (!expected) return null
  if (!f.file_data.length || f.file_data.length > Math.ceil(MAX_USER_FILE_BYTES / 3) * 4 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(f.file_data)) return null
  const bytes = Buffer.from(f.file_data, 'base64')
  if (!bytes.length || bytes.length > MAX_USER_FILE_BYTES || bytes.toString('base64') !== f.file_data) return null
  if (sniff(bytes) !== expected) return null
  return {
    clientUploadId: b.clientUploadId,
    filename,
    mimeType: expected === 'text' ? (filename.toLowerCase().endsWith('.md') ? 'text/markdown' : 'text/plain') : MIME_BY_KIND[expected],
    sizeBytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    base64: f.file_data,
  }
}

// ── Extraction ───────────────────────────────────────────────────────────────

const ERROR_BY_PARSE_CODE: Record<ParseErrorCode, UserFileErrorCode> = {
  unsupported: 'file_unreadable',
  unreadable: 'file_unreadable',
  too_many_pages: 'file_too_many_pages',
  too_long: 'file_too_long',
  ocr_limit: 'file_ocr_limit',
  timeout: 'file_timeout',
  provider_failed: 'file_provider_failed',
}

type Extraction = { text: string; errorCode: null } | { text: null; errorCode: UserFileErrorCode }

async function extract(upload: ValidUpload, profile: ParseProfileName): Promise<Extraction> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<'timeout'>(resolve => { timer = setTimeout(() => resolve('timeout'), EXTRACTION_DEADLINE_MS) })
  try {
    const parsed = await Promise.race([
      extractTextFromDocument(upload.base64, upload.mimeType, upload.filename, { profile }),
      deadline,
    ])
    if (parsed === 'timeout') return { text: null, errorCode: 'file_timeout' }
    if (!parsed.success) return { text: null, errorCode: ERROR_BY_PARSE_CODE[parsed.errorCode ?? 'unreadable'] }
    // PostgreSQL text cannot hold NUL, and some PDF fonts emit it.
    const text = parsed.text.replace(/\u0000/g, '').trim()
    if (!text) return { text: null, errorCode: 'file_empty' }
    if (text.length > MAX_USER_FILE_TEXT_CHARS) return { text: null, errorCode: 'file_too_long' }
    return { text, errorCode: null }
  } catch {
    return { text: null, errorCode: 'file_unreadable' }
  } finally {
    clearTimeout(timer)
  }
}

// ── Storage ──────────────────────────────────────────────────────────────────

const now = () => Math.floor(Date.now() / 1000)

function toUserFile(row: any): UserFile {
  return {
    id: row.id,
    client_upload_id: row.client_upload_id,
    filename: row.filename,
    mime_type: row.mime_type,
    size_bytes: Number(row.size_bytes),
    status: row.status,
    error_code: row.error_code ?? null,
    char_count: Number(row.char_count),
    created_at: Number(row.created_at),
    expires_at: row.expires_at === null || row.expires_at === undefined ? null : Number(row.expires_at),
  }
}

/** Drop expired files and fail processing rows whose request is gone. */
async function tidy(owner: FileOwner) {
  const t = now()
  await db.run('DELETE FROM user_files WHERE user_id = ? AND expires_at IS NOT NULL AND expires_at <= ?', [owner.userId, t])
  await db.run(`UPDATE user_files SET status = 'failed', error_code = 'file_interrupted'
    WHERE user_id = ? AND status = 'processing' AND heartbeat_at < ?`, [owner.userId, t - STALE_PROCESSING_S])
}

async function readOwned(owner: FileOwner, id: string): Promise<UserFile | null> {
  const row = await db.query(`SELECT ${COLUMNS} FROM user_files WHERE id = ? AND user_id = ? AND school_id = ?`)
    .get(id, owner.userId, owner.schoolId)
  return row ? toUserFile(row) : null
}

export type UploadResult =
  | { ok: true; created: boolean; file: UserFile }
  | { ok: false; status: 400 | 404 | 409; errorCode: UserFileRequestErrorCode }

type Claim =
  | { kind: 'done'; created: boolean; id: string }
  | { kind: 'extract'; created: boolean; id: string; heartbeat: number }
  | { kind: 'error'; status: 409; errorCode: UserFileRequestErrorCode }

/**
 * Store an upload and extract its text before returning.
 * The same client id or the same bytes return the existing file. A failure that
 * might pass on a second try (timeout, provider error, restart) extracts again.
 */
export async function uploadUserFile(owner: FileOwner, body: unknown, options: {
  expiresAt?: number | null
  /** `student` for attachments in the student chat: fewer OCR pages and less text. */
  profile?: ParseProfileName
  /** Mime types this caller accepts, after the bytes were checked. Every known type otherwise. */
  accept?: readonly string[]
} = {}): Promise<UploadResult> {
  const upload = validateUpload(body)
  if (!upload || (options.accept && !options.accept.includes(upload.mimeType))) return { ok: false, status: 400, errorCode: 'file_invalid' }

  const claim = await withTransaction(async (): Promise<Claim> => {
    await lockPublication(`user-files:${owner.userId}`)
    await tidy(owner)
    const heartbeat = now()
    let matches = await db.query(`SELECT id, school_id, client_upload_id, sha256, status, error_code FROM user_files
      WHERE user_id = ? AND (client_upload_id = ? OR sha256 = ?)`).all(owner.userId, upload.clientUploadId, upload.sha256) as any[]
    // A row left in another school can never be reached again, so it gives way.
    for (const row of matches.filter(row => row.school_id !== owner.schoolId)) {
      await db.run('DELETE FROM user_files WHERE id = ?', [row.id])
    }
    matches = matches.filter(row => row.school_id === owner.schoolId)
    const sameId = matches.find(row => row.client_upload_id === upload.clientUploadId)
    if (sameId && sameId.sha256 !== upload.sha256) return { kind: 'error', status: 409, errorCode: 'file_upload_conflict' }
    const existing = sameId ?? matches[0]
    if (existing) {
      if (existing.status !== 'failed' || !RETRYABLE_USER_FILE_ERRORS.includes(existing.error_code)) {
        return { kind: 'done', created: false, id: existing.id }
      }
      await db.run(`UPDATE user_files SET status = 'processing', error_code = NULL, heartbeat_at = ? WHERE id = ?`, [heartbeat, existing.id])
      return { kind: 'extract', created: false, id: existing.id, heartbeat }
    }
    const count = await db.query('SELECT COUNT(*) AS n FROM user_files WHERE user_id = ? AND school_id = ?').get(owner.userId, owner.schoolId)
    if (Number(count.n) >= MAX_USER_FILES) return { kind: 'error', status: 409, errorCode: 'file_quota_exceeded' }
    const id = newId()
    await db.run(`INSERT INTO user_files (id, client_upload_id, user_id, school_id, owner_role, filename, mime_type,
        size_bytes, sha256, status, expires_at, heartbeat_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'processing', ?, ?)`,
      [id, upload.clientUploadId, owner.userId, owner.schoolId, owner.role, upload.filename, upload.mimeType,
        upload.sizeBytes, upload.sha256, options.expiresAt ?? null, heartbeat])
    return { kind: 'extract', created: true, id, heartbeat }
  })
  if (claim.kind === 'error') return { ok: false, status: claim.status, errorCode: claim.errorCode }

  if (claim.kind === 'extract') {
    const result = await extract(upload, options.profile ?? 'material')
    // The heartbeat is the claim: a later retry of a stale row must not be overwritten by this one.
    await db.run(`UPDATE user_files SET status = ?, error_code = ?, text_content = ?, char_count = ?
      WHERE id = ? AND status = 'processing' AND heartbeat_at = ?`,
      [result.errorCode ? 'failed' : 'ready', result.errorCode, result.text, result.text?.length ?? 0, claim.id, claim.heartbeat])
    if (result.errorCode) log.warn('file.extract_failed', { fileId: claim.id, errorCode: result.errorCode })
  }
  const file = await readOwned(owner, claim.id)
  // Deleted while it was being extracted.
  if (!file) return { ok: false, status: 404, errorCode: 'file_not_found' }
  return { ok: true, created: claim.created, file }
}

export async function listUserFiles(owner: FileOwner): Promise<UserFileList> {
  await tidy(owner)
  const rows = await db.query(`SELECT ${COLUMNS} FROM user_files WHERE user_id = ? AND school_id = ?
    ORDER BY created_at DESC, id DESC`).all(owner.userId, owner.schoolId)
  return { files: rows.map(toUserFile), limit: MAX_USER_FILES }
}

export async function getUserFile(owner: FileOwner, id: string): Promise<UserFileDetail | null> {
  await tidy(owner)
  const row = await db.query(`SELECT ${COLUMNS},
      CASE WHEN status = 'ready' THEN substr(text_content, 1, ${USER_FILE_PREVIEW_CHARS}) ELSE '' END AS preview
    FROM user_files WHERE id = ? AND user_id = ? AND school_id = ?`).get(id, owner.userId, owner.schoolId)
  return row ? { ...toUserFile(row), preview: row.preview ?? '' } : null
}

/**
 * "Delete": kept 30 days in hidden_records, then purged. Leaves the file quota and the
 * same-file check, so the same file can be uploaded again. Doesn't give back the
 * student's daily upload count, as before.
 */
export async function hideUserFile(owner: FileOwner, id: string): Promise<boolean> {
  return hideRecord({
    entity: 'user_file', recordId: id, schoolId: owner.schoolId, hiddenBy: owner.userId,
    item: { table: 'user_files', where: 'id = ? AND user_id = ? AND school_id = ?', params: [id, owner.userId, owner.schoolId] },
  })
}

export interface FileText { id: string; filename: string; text: string }

/**
 * The text of the owner's ready files, in the order asked for. `missing` lists
 * ids that are not the owner's, not in their school, or not ready. Callers
 * reject the request when it is not empty, before any AI call.
 */
export async function loadFileTexts(owner: FileOwner, ids: string[]): Promise<{ files: FileText[]; missing: string[] }> {
  const unique = [...new Set(ids)]
  if (!unique.length) return { files: [], missing: [] }
  await tidy(owner)
  const rows = await db.query(`SELECT id, filename, text_content FROM user_files
    WHERE user_id = ? AND school_id = ? AND status = 'ready' AND id IN (${unique.map(() => '?').join(', ')})`)
    .all(owner.userId, owner.schoolId, ...unique) as { id: string; filename: string; text_content: string }[]
  const byId = new Map(rows.map(row => [row.id, row]))
  return {
    files: unique.flatMap(id => { const row = byId.get(id); return row ? [{ id, filename: row.filename, text: row.text_content }] : [] }),
    missing: unique.filter(id => !byId.has(id)),
  }
}

// ── Retrieval ────────────────────────────────────────────────────────────────

const CHUNK_TARGET_CHARS = 1200
const STOPWORDS = new Set([
  'para', 'como', 'pero', 'este', 'esta', 'esto', 'estos', 'estas', 'sobre', 'entre', 'cuando', 'donde', 'porque',
  'desde', 'hasta', 'todo', 'todos', 'tiene', 'tienen', 'puede', 'hacer', 'haz', 'quiero', 'necesito', 'usando',
  'with', 'from', 'that', 'this', 'what', 'about', 'make', 'into', 'your', 'have',
])

export interface FileContextRef { fileId: string; filename: string; ordinal: number }
export interface FileContextPassage extends FileContextRef { handle: string; text: string }
export interface FileContext {
  /** In document order: the files as given, then position within each file. */
  passages: FileContextPassage[]
  /** M1..Mn, so a model can cite a passage without seeing ids. */
  handles: Record<string, FileContextRef>
  chars: number
  /** True when some text did not fit. */
  truncated: boolean
}

/** Cut one long paragraph at a line break, then a sentence end, then a space, at or before `target`. */
function splitLong(paragraph: string, target: number): string[] {
  const pieces: string[] = []
  let rest = paragraph
  while (rest.length > target) {
    const window = rest.slice(0, target)
    let cut = -1
    for (const boundary of [/\n/g, /[.!?…](?=\s)/g, /\s/g]) {
      for (const match of window.matchAll(boundary)) {
        if (match.index >= target / 2) cut = match.index + match[0].length
      }
      if (cut > 0) break
    }
    if (cut <= 0) cut = target
    pieces.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) pieces.push(rest)
  return pieces.filter(Boolean)
}

/** Paragraphs packed into chunks of at most `target` characters. */
export function chunkText(text: string, target = CHUNK_TARGET_CHARS): string[] {
  const pieces = text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
    .flatMap(p => p.length > target ? splitLong(p, target) : [p])
  const chunks: string[] = []
  let current = ''
  for (const piece of pieces) {
    if (current && current.length + 2 + piece.length > target) { chunks.push(current); current = piece }
    else current = current ? `${current}\n\n${piece}` : piece
  }
  if (current) chunks.push(current)
  return chunks
}

/** Light Spanish plural folding so "fracciones" meets "fracción" and "clases" meets "clase". */
const stem = (word: string) => word.length > 4 ? word.replace(/s$/, '').replace(/e$/, '') : word
const terms = (text: string) => new Set(normalizeText(text).split(' ').filter(w => w.length >= 4 && !STOPWORDS.has(w)).map(stem))

/**
 * Pick file text for a prompt. When everything fits in `maxChars`, files go in
 * whole. Otherwise each file is split on paragraphs into ~1,200-character
 * chunks and ranked by how many query terms they share. Ties go to earlier
 * chunks, taking turns between files. The best that fit come back in document order.
 */
export function selectFileContext(files: FileText[], query: string, { maxChars = 14_000 }: { maxChars?: number } = {}): FileContext {
  const texts = files.map(file => ({ ...file, text: file.text.trim() })).filter(file => file.text)
  const total = texts.reduce((sum, file) => sum + file.text.length, 0)
  type Candidate = { fileIndex: number; ordinal: number; text: string; score: number }
  let chosen: Candidate[]
  let truncated = false
  if (total <= maxChars) {
    chosen = texts.map((file, fileIndex) => ({ fileIndex, ordinal: 1, text: file.text, score: 0 }))
  } else {
    const wanted = terms(query)
    const candidates: Candidate[] = texts.flatMap((file, fileIndex) => chunkText(file.text).map((text, i) => {
      const found = terms(text)
      return { fileIndex, ordinal: i + 1, text, score: [...wanted].filter(term => found.has(term)).length }
    }))
    let used = 0
    chosen = []
    for (const candidate of [...candidates].sort((a, b) => b.score - a.score || a.ordinal - b.ordinal || a.fileIndex - b.fileIndex)) {
      if (used + candidate.text.length > maxChars) { truncated = true; continue }
      chosen.push(candidate)
      used += candidate.text.length
    }
    chosen.sort((a, b) => a.fileIndex - b.fileIndex || a.ordinal - b.ordinal)
  }
  const passages = chosen.map((c, i) => ({
    handle: `M${i + 1}`, fileId: texts[c.fileIndex]!.id, filename: texts[c.fileIndex]!.filename, ordinal: c.ordinal, text: c.text,
  }))
  return {
    passages,
    handles: Object.fromEntries(passages.map(({ handle, fileId, filename, ordinal }) => [handle, { fileId, filename, ordinal }])),
    chars: passages.reduce((sum, p) => sum + p.text.length, 0),
    truncated,
  }
}

/**
 * Whether this upload is a file the owner already has (same client id or same bytes) that
 * won't be extracted again. Such an upload costs nothing.
 */
export async function isKnownUpload(owner: FileOwner, body: unknown): Promise<boolean> {
  const upload = validateUpload(body)
  if (!upload) return false
  const rows = await db.query(`SELECT status, error_code FROM user_files WHERE user_id = ? AND school_id = ? AND (client_upload_id = ? OR sha256 = ?)`)
    .all(owner.userId, owner.schoolId, upload.clientUploadId, upload.sha256) as Array<{ status: string; error_code: UserFileErrorCode | null }>
  return rows.some(row => row.status !== 'failed' || !RETRYABLE_USER_FILE_ERRORS.includes(row.error_code!))
}
