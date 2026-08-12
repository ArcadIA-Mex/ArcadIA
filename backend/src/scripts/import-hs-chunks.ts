/**
 * Import pre-exported HS pdf_chunks from the bundled gzipped JSON file.
 * Usage: bun run src/scripts/import-hs-chunks.ts
 * Called automatically at server startup when HS grades have no chunks.
 */

import { db, initDB } from '../db/client'
import { gunzipSync } from 'node:zlib'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const BUNDLE = join(import.meta.dir, '../../data/hs_chunks.json.gz')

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
}

export async function importHsChunks(): Promise<number> {
  if (!existsSync(BUNDLE)) {
    console.log('⏭️  hs_chunks.json.gz not found, skipping')
    return 0
  }

  console.log('📖 Leyendo hs_chunks.json.gz...')
  const compressed = readFileSync(BUNDLE)
  const rows: ChunkRow[] = JSON.parse(gunzipSync(compressed).toString('utf-8'))

  console.log(`🗑️  Limpiando fragmentos HS existentes...`)
  db.run('DELETE FROM pdf_chunks WHERE grade >= 10')

  console.log(`💾 Insertando ${rows.length} fragmentos HS...`)
  const insert = db.prepare(`
    INSERT OR IGNORE INTO pdf_chunks
      (id, grade, subject, book_title, file_name, chunk_index, content, page_approx, school_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  db.run('BEGIN TRANSACTION')
  try {
    for (const r of rows) {
      insert.run(r.id, r.grade, r.subject, r.book_title, r.file_name, r.chunk_index, r.content, r.page_approx ?? null, r.school_type)
    }
    db.run('COMMIT')
  } catch (err) {
    db.run('ROLLBACK')
    throw err
  }

  try {
    console.log('🔍 Reconstruyendo índice FTS...')
    db.run("INSERT INTO pdf_chunks_fts(pdf_chunks_fts) VALUES('rebuild')")
    console.log('✅ Índice FTS reconstruido')
  } catch (err) {
    console.warn('⚠️  FTS rebuild failed (búsqueda por texto seguirá usando LIKE):', err)
  }

  const stats = db.query(
    'SELECT grade, COUNT(*) as cnt FROM pdf_chunks WHERE grade >= 10 GROUP BY grade ORDER BY grade'
  ).all() as { grade: number; cnt: number }[]
  for (const s of stats) {
    const label = s.grade === 10 ? 'Cuarto Prepa' : s.grade === 11 ? 'Quinto Prepa' : 'Sexto Prepa'
    console.log(`   ${label}: ${s.cnt} fragmentos`)
  }

  return rows.length
}

async function main() {
  console.log('🔧 Inicializando base de datos...')
  initDB()
  await importHsChunks()
  console.log('✨ Listo')
}

if (import.meta.main) {
  main().catch(err => { console.error(err); process.exit(1) })
}
