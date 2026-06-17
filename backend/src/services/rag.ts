import { db } from '../db/client'
import { expandQuery, expandQuizTopic, normalizeText } from './queryExpander'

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

// Terms so broad they span an entire subject's textbook rather than a specific topic.
// Allowing these as standalone per-term LIKE searches causes intra-subject drift —
// e.g. "matematicas" matches every chunk in the math book, not just geometry chapters.
const TOPIC_SEARCH_STOPWORDS = new Set([
  // Subject names
  'matematicas', 'ciencias', 'historia', 'lenguajes', 'biologia', 'fisica', 'quimica',
  'etica', 'sociedad', 'naturaleza', 'tecnologia', 'educacion', 'espanol', 'ingles',
  // Ubiquitous math terms that appear in every chapter
  'numeros', 'numero', 'calculo', 'operacion', 'operaciones', 'resultado', 'resultados',
  'ejercicio', 'ejercicios', 'problema', 'problemas', 'solucion', 'soluciones',
  // Generic educational vocabulary
  'conceptos', 'ideas', 'ejemplos', 'definicion', 'informacion', 'contenido',
  'capitulo', 'unidad', 'temas', 'lectura', 'analisis', 'actividad', 'actividades',
  // Generic science/process terms
  'fenomeno', 'proceso', 'procesos', 'sistema', 'sistemas', 'metodo', 'teoria',
  'experimento', 'experimentos', 'desarrollo', 'aplicacion', 'aplicaciones',
])

function toFtsQuery(terms: string[]): string {
  return terms.map(t => `"${t.replace(/"/g, '')}"*`).join(' OR ')
}

// Strategy 1: FTS with provided terms (exact prefix match)
function ftsSearch(terms: string[], grade: number, limit: number, subject?: string): RagChunk[] {
  if (terms.length === 0) return []
  try {
    const subjectClause = subject ? ' AND p.subject = ?' : ''
    const params: unknown[] = [toFtsQuery(terms), grade]
    if (subject) params.push(subject)
    params.push(limit)
    const rows = db.query(`
      SELECT p.id, p.grade, p.subject, p.book_title, p.content, p.page_approx
      FROM pdf_chunks_fts fts
      JOIN pdf_chunks p ON p.rowid = fts.rowid
      WHERE pdf_chunks_fts MATCH ? AND p.grade = ?${subjectClause}
      ORDER BY rank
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

// Strategy 2: FTS with accent-stripped normalized terms
function ftsNormalizedSearch(terms: string[], grade: number, limit: number, subject?: string): RagChunk[] {
  const normalized = terms.map(t => normalizeText(t)).filter(t => t.length > 2)
  if (normalized.length === 0) return []
  return ftsSearch(normalized, grade, limit, subject)
}

// Strategy 3: LIKE search per term against content (accent-insensitive via LOWER)
function likeSearch(terms: string[], grade: number, limit: number, subject?: string): RagChunk[] {
  if (terms.length === 0) return []
  try {
    const conditions = terms.slice(0, 4).map(() => 'LOWER(content) LIKE ?').join(' OR ')
    const params: unknown[] = terms.slice(0, 4).map(t => `%${normalizeText(t)}%`)
    const subjectClause = subject ? ' AND subject = ?' : ''
    params.push(grade)
    if (subject) params.push(subject)
    params.push(limit)

    const rows = db.query(`
      SELECT id, grade, subject, book_title, content, page_approx
      FROM pdf_chunks
      WHERE (${conditions}) AND grade = ?${subjectClause}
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

function runSearch(query: string, grade: number, limit: number, subject?: string): RagChunk[] {
  if (!query.trim()) return []

  const rawTerms = query.trim().split(/\s+/).map(w => w.replace(/^[¿¡"'(]+|[?!.,;:"')]+$/g, ''))
  const terms = rawTerms.filter(w => w.length > 2 && !STOP_WORDS.has(w.toLowerCase()))
  const fallbackTerms = rawTerms.filter(w => w.length > 2)
  const searchTerms = terms.length > 0 ? terms : fallbackTerms
  if (searchTerms.length === 0) return []

  const s1 = ftsSearch(searchTerms, grade, limit, subject)
  if (s1.length >= limit) return s1

  const s2 = ftsNormalizedSearch(searchTerms, grade, limit, subject)
  const s3 = likeSearch(searchTerms, grade, limit, subject)

  return mergeResults([s1, s2, s3], limit)
}

// Main search — signature unchanged, existing callers (explica, resumia, etc.) unaffected
export function searchChunks(query: string, grade: number, limit = 5): RagChunk[] {
  return runSearch(query, grade, limit)
}

/** Book-grounded search for a specific subject (teacher quizzes, etc.). */
export function searchChunksForSubject(query: string, grade: number, subject: string, limit = 8): RagChunk[] {
  return runSearch(query, grade, limit, subject)
}

function searchChunksViaToc(query: string, grade: number, subject: string, limit: number): RagChunk[] {
  const norm = normalizeText(query)
  const needles = norm.split(' ').filter((w) => w.length > 3)
  if (needles.length === 0 && norm.length > 2) needles.push(norm)

  const tocMatches: { unit_name: string }[] = []
  for (const needle of needles.slice(0, 4)) {
    const rows = db.query(`
      SELECT DISTINCT unit_name FROM toc_items
      WHERE grade = ? AND subject = ? AND LOWER(unit_name) LIKE ?
      LIMIT 5
    `).all(grade, subject, `%${needle}%`) as { unit_name: string }[]
    tocMatches.push(...rows)
  }

  if (tocMatches.length === 0) return []

  const unitTerms = [...new Set(
    tocMatches.flatMap((r) =>
      normalizeText(r.unit_name).split(' ').filter((w) => w.length > 3),
    ),
  )].slice(0, 8)

  if (unitTerms.length === 0) return []
  return runSearch(unitTerms.join(' '), grade, limit, subject)
}

/**
 * Score each retrieved chunk by how many specific topic terms appear in its content.
 * Returns chunks sorted descending by score.  When ≥4 chunks score above zero,
 * zero-score chunks are dropped entirely — this is what structurally prevents
 * intra-subject contamination: a prime-numbers chunk that shares none of the
 * triangle/angle terms gets score=0 and is excluded before the AI ever sees it.
 */
function scoreChunksForTopic(chunks: RagChunk[], specificTerms: string[]): RagChunk[] {
  if (specificTerms.length === 0 || chunks.length === 0) return chunks

  const scored = chunks.map((chunk) => {
    const content = normalizeText(chunk.content)
    const score = specificTerms.reduce(
      (acc, term) => acc + (content.includes(term) ? 1 : 0),
      0,
    )
    return { chunk, score }
  })

  scored.sort((a, b) => b.score - a.score)

  const relevant = scored.filter((s) => s.score > 0)
  // When zero chunks contain any topic-specific term, return empty so the
  // caller can surface a clear error instead of generating questions from
  // completely unrelated content (the root cause of cross-topic contamination).
  if (relevant.length === 0) return []
  return relevant.map((s) => s.chunk)
}

/** Quiz generation: topic search with translation, expansion, and TOC fallback. */
export async function searchChunksForSubjectQuiz(
  query: string,
  grade: number,
  subject: string,
  limit = 10,
): Promise<RagChunk[]> {
  let chunks = runSearch(query, grade, limit, subject)
  if (chunks.length >= 4) return chunks

  const expanded = await expandQuizTopic(query)

  // Keep only terms that are topic-specific: ≥5 chars and not a subject-level
  // generic (e.g. "matematicas", "numeros") that would match the entire book.
  const specificTerms = expanded.filter(
    (t) => t.length >= 5 && !TOPIC_SEARCH_STOPWORDS.has(t),
  )

  if (expanded.length > 0) {
    const fromExpanded = runSearch(expanded.join(' '), grade, limit, subject)
    chunks = mergeResults([chunks, fromExpanded], limit)
    if (chunks.length >= 4) return scoreChunksForTopic(chunks, specificTerms)

    // Per-term LIKE fallback — iterate specificTerms only, never generic ones.
    // Previously used `expanded` directly, which caused broad terms like
    // "matematicas" to match every chunk in the book (intra-subject drift).
    for (const term of specificTerms.slice(0, 6)) {
      const partial = likeSearch([term], grade, limit, subject)
      chunks = mergeResults([chunks, partial], limit)
      if (chunks.length >= 4) return scoreChunksForTopic(chunks, specificTerms)
    }
  }

  const fromToc = searchChunksViaToc(query, grade, subject, limit)
  chunks = mergeResults([chunks, fromToc], limit)
  if (chunks.length > 0) return scoreChunksForTopic(chunks, specificTerms)

  if (expanded.length > 0) {
    const fromTocExpanded = searchChunksViaToc(expanded.join(' '), grade, subject, limit)
    chunks = mergeResults([chunks, fromTocExpanded], limit)
  }

  return scoreChunksForTopic(chunks, specificTerms)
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

export function getSubjectChunkCount(grade: number, subject: string): number {
  const row = db.query('SELECT COUNT(*) as cnt FROM pdf_chunks WHERE grade = ? AND subject = ?')
    .get(grade, subject) as { cnt: number } | null
  return row?.cnt ?? 0
}

export function getSubjectBooks(grade: number, subject: string): string[] {
  const rows = db.query(`
    SELECT DISTINCT book_title FROM pdf_chunks
    WHERE grade = ? AND subject = ?
    ORDER BY book_title
  `).all(grade, subject) as { book_title: string }[]
  return rows.map((r) => r.book_title)
}
