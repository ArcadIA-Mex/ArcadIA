/**
 * Resolve each PDF chunk to the curriculum unit it belongs to.
 *
 * `toc_items` now carries a page span per node (see `derivePageRanges`), so a
 * chunk's `page_approx` can be matched into the deepest node that contains it.
 * That gives retrieval two things it never had: a unit to scope to, and the
 * discipline that unit belongs to — which is what stops a Matemáticas request
 * from pulling Biología chunks out of the same physical book.
 *
 * Chunks that match nothing keep NULL and stay reachable by subject alone.
 */
import { db } from '../db/runtime'
import { log } from '../utils/logger'
import { normalizeText } from './queryExpander'

interface TocNode {
  id: string
  book_title: string
  discipline: string | null
  page_number: number | null
  page_end: number | null
  depth: number
}

export interface BindResult {
  bound: number
  unmatched: number
  ambiguousBooks: string[]
}

/**
 * `pdf_chunks.book_title` and `toc_items.book_title` come from different
 * pipelines (PDF ingest vs. index import) and are not reliably equal, so book
 * identity is resolved leniently: exact match first, then normalized match, and
 * only when a grade+subject has exactly one indexed book do we bind without one.
 */
function pickBookTitle(
  chunkBook: string,
  tocBooks: string[],
): string | null {
  if (tocBooks.includes(chunkBook)) return chunkBook

  const target = normalizeText(chunkBook)
  const normMatch = tocBooks.find((b) => normalizeText(b) === target)
  if (normMatch) return normMatch

  // Substring either way — index titles are cleaned filenames, chunk titles are
  // whatever the ingest run recorded.
  const loose = tocBooks.filter(
    (b) => normalizeText(b).includes(target) || target.includes(normalizeText(b)),
  )
  if (loose.length === 1) return loose[0]

  return tocBooks.length === 1 ? tocBooks[0] : null
}

export async function bindChunksToUnits(opts: { grade?: number; verbose?: boolean; onlyUnbound?: boolean } = {}): Promise<BindResult> {
  const gradeClause = opts.grade ? ' WHERE grade = ?' : ''
  const params = opts.grade ? [opts.grade] : []

  const slices = (await db
    .query(`SELECT DISTINCT grade, subject FROM pdf_chunks${gradeClause}`)
    .all(...params)) as Array<{ grade: number; subject: string }>

  let bound = 0
  let unmatched = 0
  const ambiguousBooks = new Set<string>()

  for (const slice of slices) {
    const nodes = (await db
      .query(
        `SELECT id, book_title, discipline, page_number, page_end, depth
         FROM toc_items
         WHERE grade = ? AND subject = ? AND page_number IS NOT NULL
         ORDER BY depth DESC, page_number ASC`,
      )
      .all(slice.grade, slice.subject)) as TocNode[]
    if (nodes.length === 0) continue

    const tocBooks = [...new Set(nodes.map((n) => n.book_title))]

    const chunks = (await db
      .query(
        `SELECT id, book_title, page_approx FROM pdf_chunks
         WHERE grade = ? AND subject = ? AND page_approx IS NOT NULL${opts.onlyUnbound ? ' AND unit_id IS NULL' : ''}`,
      )
      .all(slice.grade, slice.subject)) as Array<{
        id: string
        book_title: string
        page_approx: number
      }>

    const update = db.prepare('UPDATE pdf_chunks SET unit_id = ?, discipline = ? WHERE id = ?')

    for (const chunk of chunks) {
      const book = pickBookTitle(chunk.book_title, tocBooks)
      if (!book) {
        ambiguousBooks.add(`${slice.subject} g${slice.grade}: ${chunk.book_title}`)
        unmatched++
        continue
      }

      // Nodes are ordered deepest-first, so the first hit is the most specific
      // node containing this page. A NULL page_end is open-ended (last node).
      const match = nodes.find(
        (n) =>
          n.book_title === book &&
          n.page_number != null &&
          chunk.page_approx >= n.page_number &&
          (n.page_end == null || chunk.page_approx <= n.page_end),
      )

      if (!match) {
        unmatched++
        continue
      }

      await update.run(match.id, match.discipline, chunk.id)
      bound++
    }
  }

  if (opts.verbose) {
    // Ambiguous books are left unbound, so their passages lose unit scoping.
    log[ambiguousBooks.size ? 'warn' : 'info']('content.chunks_bound', { bound, unmatched, ambiguousBooks: [...ambiguousBooks] })
  }

  return { bound, unmatched, ambiguousBooks: [...ambiguousBooks] }
}

if (import.meta.main) {
  const { initializeDatabase, closeDatabase } = await import('../db/runtime')
  try {
    await initializeDatabase()
    await bindChunksToUnits({ verbose: true })
  } catch { console.error('Chunk binding failed.'); process.exitCode = 1 }
  finally { await closeDatabase() }
}
