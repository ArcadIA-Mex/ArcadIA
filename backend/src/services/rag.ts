import { db } from '../db/client'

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
  'significa', 'ejemplo', 'ejemplos',
])

export function searchChunks(query: string, grade: number, limit = 5): RagChunk[] {
  if (!query.trim()) return []

  // Strip punctuation at start/end of each word and filter out stop words + short words
  const rawTerms = query.trim().split(/\s+/).map(w => w.replace(/^[¿¡"'(]+|[?!.,;:"')]+$/g, ''))
  const terms = rawTerms.filter(w => w.length > 2 && !STOP_WORDS.has(w.toLowerCase()))
  const fallbackTerms = rawTerms.filter(w => w.length > 2)
  const searchTerms = terms.length > 0 ? terms : fallbackTerms
  if (searchTerms.length === 0) return []
  const ftsQuery = searchTerms.map(t => `"${t.replace(/"/g, '')}"*`).join(' OR ')

  try {
    const rows = db.query(`
      SELECT p.id, p.grade, p.subject, p.book_title, p.content, p.page_approx
      FROM pdf_chunks_fts fts
      JOIN pdf_chunks p ON p.rowid = fts.rowid
      WHERE pdf_chunks_fts MATCH ? AND p.grade = ?
      ORDER BY rank
      LIMIT ?
    `).all(ftsQuery, grade, limit) as any[]

    return rows.map(r => ({
      id: r.id,
      grade: r.grade,
      subject: r.subject,
      bookTitle: r.book_title,
      content: r.content,
      pageApprox: r.page_approx,
    }))
  } catch {
    // Fallback to LIKE search if FTS fails
    const pattern = `%${query.slice(0, 100)}%`
    const rows = db.query(`
      SELECT id, grade, subject, book_title, content, page_approx
      FROM pdf_chunks
      WHERE grade = ? AND content LIKE ?
      LIMIT ?
    `).all(grade, pattern, limit) as any[]

    return rows.map(r => ({
      id: r.id,
      grade: r.grade,
      subject: r.subject,
      bookTitle: r.book_title,
      content: r.content,
      pageApprox: r.page_approx,
    }))
  }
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
