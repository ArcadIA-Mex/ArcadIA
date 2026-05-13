import { db } from '../db/client'
import { expandQuery, normalizeText } from './queryExpander'

export interface RagChunk {
  id: string
  grade: number
  subject: string
  bookTitle: string
  content: string
  pageApprox: number | null
}

const STOP_WORDS = new Set([
  'que', 'qué', 'como', 'cómo', 'para', 'por', 'con', 'una', 'uno', 'los', 'las',
  'del', 'sus', 'son', 'esta', 'este', 'esto', 'más', 'muy', 'hay', 'pero', 'sin',
  'sobre', 'cada', 'entre', 'dice', 'libro', 'debo', 'dame', 'saber', 'busca',
  'explica', 'explícame', 'explique', 'resumen', 'resume', 'define', 'definición',
  'concepto', 'conceptos', 'término', 'términos', 'importante', 'importancia',
  'principales', 'esencial', 'clave', 'claves', 'información', 'significa',
  'ejemplo', 'ejemplos',
])

function toFtsQuery(terms: string[]): string {
  return terms.map(t => `"${t.replace(/"/g, '')}"*`).join(' OR ')
}

// Strategy 1: FTS with provided terms (exact prefix match)
function ftsSearch(terms: string[], grade: number, limit: number): RagChunk[] {
  if (terms.length === 0) return []
  try {
    const rows = db.query(`
      SELECT p.id, p.grade, p.subject, p.book_title, p.content, p.page_approx
      FROM pdf_chunks_fts fts
      JOIN pdf_chunks p ON p.rowid = fts.rowid
      WHERE pdf_chunks_fts MATCH ? AND p.grade = ?
      ORDER BY rank
      LIMIT ?
    `).all(toFtsQuery(terms), grade, limit) as any[]

    return rows.map(r => ({
      id: r.id, grade: r.grade, subject: r.subject,
      bookTitle: r.book_title, content: r.content, pageApprox: r.page_approx,
    }))
  } catch {
    return []
  }
}

// Strategy 2: FTS with accent-stripped normalized terms
function ftsNormalizedSearch(terms: string[], grade: number, limit: number): RagChunk[] {
  const normalized = terms.map(t => normalizeText(t)).filter(t => t.length > 2)
  if (normalized.length === 0) return []
  return ftsSearch(normalized, grade, limit)
}

// Strategy 3: LIKE search per term against content (accent-insensitive via LOWER)
function likeSearch(terms: string[], grade: number, limit: number): RagChunk[] {
  if (terms.length === 0) return []
  try {
    const conditions = terms.slice(0, 4).map(() => 'LOWER(content) LIKE ?').join(' OR ')
    const params: any[] = terms.slice(0, 4).map(t => `%${normalizeText(t)}%`)
    params.push(grade, limit)

    const rows = db.query(`
      SELECT id, grade, subject, book_title, content, page_approx
      FROM pdf_chunks
      WHERE (${conditions}) AND grade = ?
      LIMIT ?
    `).all(...params) as any[]

    return rows.map(r => ({
      id: r.id, grade: r.grade, subject: r.subject,
      bookTitle: r.book_title, content: r.content, pageApprox: r.page_approx,
    }))
  } catch {
    return []
  }
}

// Merge results from multiple strategies, deduplicate by id, preserve priority order
function mergeResults(strategyResults: RagChunk[][], limit: number): RagChunk[] {
  const seen = new Set<string>()
  const merged: RagChunk[] = []
  for (const results of strategyResults) {
    for (const chunk of results) {
      if (!seen.has(chunk.id)) {
        seen.add(chunk.id)
        merged.push(chunk)
        if (merged.length >= limit) return merged
      }
    }
  }
  return merged
}

// Main search — signature unchanged, existing callers (explica, resumia, etc.) unaffected
export function searchChunks(query: string, grade: number, limit = 5): RagChunk[] {
  if (!query.trim()) return []

  const rawTerms = query.trim().split(/\s+/).map(w => w.replace(/^[¿¡"'(]+|[?!.,;:"')]+$/g, ''))
  const terms = rawTerms.filter(w => w.length > 2 && !STOP_WORDS.has(w.toLowerCase()))
  const fallbackTerms = rawTerms.filter(w => w.length > 2)
  const searchTerms = terms.length > 0 ? terms : fallbackTerms
  if (searchTerms.length === 0) return []

  // S1: FTS with original terms
  const s1 = ftsSearch(searchTerms, grade, limit)
  if (s1.length >= limit) return s1

  // S2: FTS with accent-normalized terms
  const s2 = ftsNormalizedSearch(searchTerms, grade, limit)

  // S3: LIKE fallback
  const s3 = likeSearch(searchTerms, grade, limit)

  return mergeResults([s1, s2, s3], limit)
}

// Quick search — used by busca agent; runs AI expansion for short/typo queries
export async function quickSearchChunks(query: string, grade: number, limit = 5): Promise<RagChunk[]> {
  if (!query.trim()) return []

  const expandedTerms = await expandQuery(query)
  if (expandedTerms.length === 0) return []

  // S1: FTS with AI-expanded (corrected) terms — highest confidence
  const s1 = ftsSearch(expandedTerms, grade, limit)

  // S2: FTS with accent-normalized expanded terms
  const s2 = ftsNormalizedSearch(expandedTerms, grade, limit)

  // S3: LIKE per expanded term
  const s3 = likeSearch(expandedTerms, grade, limit)

  const results = mergeResults([s1, s2, s3], limit)

  // If still empty, fall back to the plain searchChunks with original query
  if (results.length === 0) return searchChunks(query, grade, limit)

  return results
}

export function buildContext(chunks: RagChunk[]): string {
  if (chunks.length === 0) return ''
  return chunks.map((c, i) =>
    `[Fuente ${i + 1}: ${c.bookTitle}${c.pageApprox ? `, pág. ${c.pageApprox}` : ''}, Materia: ${c.subject}]\n${c.content}`
  ).join('\n\n---\n\n')
}

export function getGradeChunkCount(grade: number): number {
  const row = db.query('SELECT COUNT(*) as cnt FROM pdf_chunks WHERE grade = ?').get(grade) as any
  return row?.cnt ?? 0
}
