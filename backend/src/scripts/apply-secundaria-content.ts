/**
 * One-time content migration: applies the grade 6-8 (secundaria) pdf_chunks
 * and toc_items that were OCR-ingested and cleaned locally, but never had a
 * path to production — code deploys via git+Render, but this data doesn't.
 *
 * Without this, production has zero searchable book content for grades 6-8:
 * import-indices.ts runs automatically on every backend startup and
 * populates toc_items (the clickable index), but never touches pdf_chunks
 * (the actual text AI agents search against) — that only comes from
 * ingest.ts's OCR pipeline, which needs tesseract/poppler and the source
 * PDFs, neither of which exist on a standard Render web service.
 *
 * Usage (run once, via Render's Shell tab or any environment with access to
 * the production DB): bun run src/scripts/apply-secundaria-content.ts
 *
 * Idempotent — safe to re-run. Deletes existing grade 6-8 pdf_chunks/toc_items
 * before inserting, so re-running just re-applies the same snapshot rather
 * than duplicating rows.
 */
import { gunzipSync } from 'zlib'
import { readFileSync } from 'fs'
import { join } from 'path'
import { db, initDB } from '../db/client'

interface ChunkRow {
  id: string; grade: number; subject: string; book_title: string; file_name: string
  chunk_index: number; content: string; page_approx: number | null
  school_type: string; discipline: string | null; unit_id: string | null
}
interface TocRow {
  id: string; grade: number; book_title: string; file_name: string; subject: string
  unit_name: string; page_number: number | null; item_order: number; school_type: string
  discipline: string | null; parent_id: string | null; depth: number | null
  page_end: number | null; is_exact_science: number | null
}

async function main() {
  initDB()

  const gzPath = join(import.meta.dir, '..', 'migrations', 'secundaria-content-2026-08.json.gz')
  console.log(`Reading ${gzPath}...`)
  const raw = gunzipSync(readFileSync(gzPath))
  const { chunks, toc } = JSON.parse(raw.toString('utf-8')) as { chunks: ChunkRow[]; toc: TocRow[] }
  console.log(`Loaded ${chunks.length} chunks, ${toc.length} toc items from snapshot.`)

  console.log('Clearing existing grade 6-8 pdf_chunks/toc_items...')
  db.run('DELETE FROM pdf_chunks WHERE grade IN (6, 7, 8)')
  db.run('DELETE FROM toc_items WHERE grade IN (6, 7, 8)')

  const insertChunk = db.prepare(`
    INSERT INTO pdf_chunks (id, grade, subject, book_title, file_name, chunk_index, content, page_approx, school_type, discipline, unit_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  for (const c of chunks) {
    insertChunk.run(c.id, c.grade, c.subject, c.book_title, c.file_name, c.chunk_index, c.content, c.page_approx, c.school_type, c.discipline, c.unit_id)
  }
  console.log(`Inserted ${chunks.length} pdf_chunks.`)

  const insertToc = db.prepare(`
    INSERT INTO toc_items (id, grade, book_title, file_name, subject, unit_name, page_number, item_order, school_type, discipline, parent_id, depth, page_end, is_exact_science)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  for (const t of toc) {
    insertToc.run(t.id, t.grade, t.book_title, t.file_name, t.subject, t.unit_name, t.page_number, t.item_order, t.school_type, t.discipline, t.parent_id, t.depth, t.page_end, t.is_exact_science)
  }
  console.log(`Inserted ${toc.length} toc_items.`)

  console.log('Rebuilding FTS index...')
  db.run(`INSERT INTO pdf_chunks_fts(pdf_chunks_fts) VALUES('rebuild')`)

  const counts = db.query('SELECT grade, COUNT(*) as c FROM pdf_chunks WHERE grade IN (6,7,8) GROUP BY grade').all() as any[]
  console.log('\n✨ Done. pdf_chunks by grade:')
  for (const r of counts) console.log(`   Grado ${r.grade}: ${r.c} fragmentos`)
}

main().catch((err) => { console.error(err); process.exit(1) })
