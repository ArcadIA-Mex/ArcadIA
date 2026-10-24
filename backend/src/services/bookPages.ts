import { db } from '../db/runtime'
import { normalizeText } from './queryExpander'

export interface BookPage {
  /** The index (toc_items) title the student asked for. */
  book: string
  /** The page served, clamped into [firstPage, lastPage]. */
  page: number
  firstPage: number
  lastPage: number
  /** Extracted text of the page, chunks joined in order; empty when the page has none. */
  text: string
}

/**
 * `pdf_chunks.book_title` comes from the PDF ingest and `toc_items.book_title` from the index
 * import, and they are not reliably equal (casing, accents, "- Colección" vs "Colección").
 * Same lenient order as bind-chunks: exact, normalized, then a single loose match.
 */
export function matchChunkBook(tocTitle: string, chunkTitles: string[]): string | null {
  if (chunkTitles.includes(tocTitle)) return tocTitle
  const target = normalizeText(tocTitle)
  const normalized = chunkTitles.find((t) => normalizeText(t) === target)
  if (normalized) return normalized
  const loose = chunkTitles.filter((t) => {
    const n = normalizeText(t)
    return n.includes(target) || target.includes(n)
  })
  return loose.length === 1 ? loose[0]! : null
}

/**
 * Text of one page of a textbook for a grade, by the chunks' approximate page number (the same
 * numbering the index uses; see bind-chunks). Returns null when the book has no page-tagged text.
 */
export async function getBookPage(grade: number, tocTitle: string, requestedPage: number): Promise<BookPage | null> {
  const titles = (await db.query(
    'SELECT DISTINCT book_title FROM pdf_chunks WHERE grade = ? AND page_approx IS NOT NULL',
  ).all(grade)) as Array<{ book_title: string }>
  const chunkTitle = matchChunkBook(tocTitle, titles.map((t) => t.book_title))
  if (!chunkTitle) return null

  const range = (await db.query(
    'SELECT MIN(page_approx) AS first_page, MAX(page_approx) AS last_page FROM pdf_chunks WHERE grade = ? AND book_title = ? AND page_approx IS NOT NULL',
  ).get(grade, chunkTitle)) as { first_page: number | null; last_page: number | null } | null
  if (range?.first_page == null || range.last_page == null) return null
  const firstPage = Number(range.first_page)
  const lastPage = Number(range.last_page)

  const page = Math.min(lastPage, Math.max(firstPage, Math.trunc(requestedPage) || firstPage))
  const chunks = (await db.query(
    'SELECT content FROM pdf_chunks WHERE grade = ? AND book_title = ? AND page_approx = ? ORDER BY chunk_index ASC, id ASC',
  ).all(grade, chunkTitle, page)) as Array<{ content: string }>

  return {
    book: tocTitle,
    page,
    firstPage,
    lastPage,
    text: chunks.map((c) => c.content.trim()).filter(Boolean).join('\n\n'),
  }
}
