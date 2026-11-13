/**
 * Loads the textbook text bundled in backend/data into pdf_chunks, so a fresh SQLite database can
 * answer questions without running the OCR pipeline (ingest.ts). Called at startup for any level
 * with no chunks; chunkBinding links the chunks to curriculum units right after.
 *
 * Usage: bun run src/services/bundledChunks.ts [secundaria|preparatoria]
 */

import { db, initDB } from '../db/client'
import { gunzipSync } from 'node:zlib'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { log } from '../utils/logger'

interface ChunkRow {
  id: string
  grade: number
  subject: string
  book_title: string
  file_name: string
  chunk_index: number
  content: string
  page_approx: number | null
  school_type: string
  discipline?: string | null
}

export type Level = 'secundaria' | 'preparatoria'

const BUNDLES: Record<Level, { file: string; grades: number[]; rows: (json: any) => ChunkRow[] }> = {
  // Grades 6-8, OCR-ingested and cleaned; the snapshot also has curated index rows we don't need here.
  secundaria: { file: 'secundaria-content-2026-08.json.gz', grades: [6, 7, 8], rows: json => json.chunks },
  preparatoria: { file: 'hs_chunks.json.gz', grades: [10, 11, 12], rows: json => json },
}

export function chunkCount(level: Level): number {
  const grades = BUNDLES[level].grades
  return (db.query(`SELECT COUNT(*) as cnt FROM pdf_chunks WHERE grade IN (${grades.join(', ')})`).get() as { cnt: number }).cnt
}

/** Replaces the level's chunks with the bundled ones and rebuilds the full-text index. Returns the row count. */
export async function importBundledChunks(level: Level): Promise<number> {
  const { file, grades, rows: pick } = BUNDLES[level]
  const path = join(import.meta.dir, '../../data', file)
  if (!existsSync(path)) {
    // /ready stays 503 for these grades until the file is restored.
    log.warn('content.chunks_missing', { level, file })
    return 0
  }

  const rows = pick(JSON.parse(gunzipSync(readFileSync(path)).toString('utf-8')))

  const insert = db.prepare(`
    INSERT OR IGNORE INTO pdf_chunks
      (id, grade, subject, book_title, file_name, chunk_index, content, page_approx, school_type, discipline)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  db.run('BEGIN TRANSACTION')
  try {
    db.run(`DELETE FROM pdf_chunks WHERE grade IN (${grades.join(', ')})`)
    for (const r of rows) {
      insert.run(r.id, r.grade, r.subject, r.book_title, r.file_name, r.chunk_index, r.content, r.page_approx ?? null, r.school_type, r.discipline ?? null)
    }
    db.run('COMMIT')
  } catch (err) {
    db.run('ROLLBACK')
    throw err
  }

  try {
    db.run("INSERT INTO pdf_chunks_fts(pdf_chunks_fts) VALUES('rebuild')")
  } catch (err) {
    // Search keeps working through the slower LIKE fallback.
    log.warn('content.fts_rebuild_failed', { level, error: err })
  }
  log.info('content.chunks_imported', { level, file, rows: rows.length })
  return rows.length
}

if (import.meta.main) {
  initDB()
  const levels = (process.argv[2] ? [process.argv[2]] : ['secundaria', 'preparatoria']) as Level[]
  for (const level of levels) await importBundledChunks(level)
}
