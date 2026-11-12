import { db, isPostgres } from '../db/runtime'
import { expandQuery, expandQuizTopic, normalizeText } from './queryExpander'
import { errorName, log } from '../utils/logger'

/**
 * SQLite search strategies degrade to "no results" instead of failing the
 * request; record that so an empty answer can be told apart from a broken
 * index. Only the error class and SQLite code: FTS syntax errors quote the term.
 */
function logSearchFailure(strategy: 'fts' | 'like', grade: number, error: unknown) {
  const code = (error as { code?: unknown })?.code
  log.warn('rag.search_failed', { strategy, grade, reason: errorName(error), code: typeof code === 'string' ? code : undefined })
}

export interface RagChunk {
  id: string
  grade: number
  subject: string
  bookTitle: string
  content: string
  pageApprox: number | null
  /** Academic discipline within the campo formativo, once bound. */
  discipline?: string | null
  /** Curriculum unit this chunk's page falls inside, once bound. */
  unitId?: string | null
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

/**
 * How narrowly to search.
 *
 * `subject` alone is not enough: a SEP campo formativo holds several
 * disciplines, so `Saberes y Pensamiento Científico` covers Matemáticas *and*
 * Biología. `discipline` is the axis that keeps a Math request out of the
 * biology half of the same book, and `unitId` narrows further to one topic.
 */
export interface SearchScope {
  subject?: string
  discipline?: string
  unitId?: string
}

/**
 * Build the shared `AND …` clause and its bound values for a scope.
 *
 * A NULL `discipline` means "not yet resolved", not "belongs to another
 * discipline" — chunk↔unit binding is page-range based and only succeeds where
 * the ingested page numbers line up with the book index, which for some books
 * they do not. Excluding unresolved chunks would trade contamination for false
 * emptiness: the teacher would be told a unit has no content when it does.
 * They are therefore admitted, while anything positively identified as another
 * discipline stays out.
 */
function scopeClause(scope: SearchScope | undefined, alias = ''): { sql: string; params: unknown[] } {
  if (!scope) return { sql: '', params: [] }
  const p = alias ? `${alias}.` : ''
  const parts: string[] = []
  const params: unknown[] = []
  if (scope.subject) { parts.push(` AND ${p}subject = ?`); params.push(scope.subject) }
  if (scope.discipline) {
    parts.push(` AND (${p}discipline = ? OR ${p}discipline IS NULL)`)
    params.push(scope.discipline)
  }
  if (scope.unitId) { parts.push(` AND ${p}unit_id = ?`); params.push(scope.unitId) }
  return { sql: parts.join(''), params }
}

// Strategy 1: FTS with provided terms (exact prefix match)
async function ftsSearch(terms: string[], grade: number, limit: number, scope?: SearchScope): Promise<RagChunk[]> {
  if (terms.length === 0) return []
  try {
    const s = scopeClause(scope, 'p')
    const pgTerms = terms.map(term => term.replace(/[^\p{L}\p{N}_]/gu, '')).filter(Boolean)
    if (isPostgres && !pgTerms.length) return []
    const query = isPostgres ? pgTerms.map(term => `'${term}':*`).join(' | ') : toFtsQuery(terms)
    const params: unknown[] = [query, grade, ...s.params, limit]
    const rows = (await db.query(isPostgres ? `
      WITH search AS (SELECT to_tsquery('spanish', ?) AS query)
      SELECT p.id, p.grade, p.subject, p.book_title, p.content, p.page_approx,
             p.discipline, p.unit_id
      FROM pdf_chunks p CROSS JOIN search
      WHERE to_tsvector('spanish'::regconfig, p.content || ' ' || p.subject || ' ' || p.book_title)
        @@ search.query AND p.grade = ?${s.sql}
      ORDER BY ts_rank(to_tsvector('spanish'::regconfig,
        p.content || ' ' || p.subject || ' ' || p.book_title), search.query) DESC, p.id
      LIMIT ?
    ` : `
      SELECT p.id, p.grade, p.subject, p.book_title, p.content, p.page_approx,
             p.discipline, p.unit_id
      FROM pdf_chunks_fts fts
      JOIN pdf_chunks p ON p.rowid = fts.rowid
      WHERE pdf_chunks_fts MATCH ? AND p.grade = ?${s.sql}
      ORDER BY rank
      LIMIT ?
    `).all(...params)) as any[]

    return rows.map(r => ({
      id: r.id, grade: r.grade, subject: r.subject,
      bookTitle: r.book_title, content: r.content, pageApprox: r.page_approx,
      discipline: r.discipline ?? null, unitId: r.unit_id ?? null,
    }))
  } catch (error) {
    if (isPostgres) throw error
    logSearchFailure('fts', grade, error)
    return []
  }
}

// Strategy 2: FTS with accent-stripped normalized terms
async function ftsNormalizedSearch(terms: string[], grade: number, limit: number, scope?: SearchScope): Promise<RagChunk[]> {
  const normalized = terms.map(t => normalizeText(t)).filter(t => t.length > 2)
  if (normalized.length === 0) return []
  return ftsSearch(normalized, grade, limit, scope)
}

// Strategy 3: LIKE search per term against content.
//
// Each term is matched in BOTH its raw lowercase form and its accent-stripped
// form. SQLite's LOWER() does not fold accents, so comparing LOWER(content)
// (which still holds "fracción") against a normalized needle ("fraccion") never
// matched — this fallback was silently dead for most meaningful Spanish terms.
// Matching both forms catches the accented text and the unaccented query alike.
//
// Rows are ranked by how many distinct terms they contain, so the LIMIT keeps
// the best chunks. Without an ORDER BY, SQLite returned rows in insertion order
// and the slice was effectively arbitrary — a direct source of topic drift when
// this strategy backfilled results for a sparse FTS match.
async function likeSearch(terms: string[], grade: number, limit: number, scope?: SearchScope): Promise<RagChunk[]> {
  if (terms.length === 0) return []
  try {
    const used = terms.slice(0, 4)
    const needles = used.flatMap((t) => {
      const raw = t.toLowerCase()
      const norm = normalizeText(t)
      return norm && norm !== raw ? [raw, norm] : [raw]
    })

    const conditions = needles.map(() => 'LOWER(content) LIKE ?').join(' OR ')
    // One 0/1 term per needle; summed, this is the match count used for ranking.
    const scoreExpr = needles
      .map(() => 'CASE WHEN LOWER(content) LIKE ? THEN 1 ELSE 0 END')
      .join(' + ')

    const s = scopeClause(scope)
    const params: unknown[] = [
      ...needles.map((n) => `%${n}%`), // score expression
      ...needles.map((n) => `%${n}%`), // where clause
      grade,
      ...s.params,
      limit,
    ]

    const rows = (await db.query(`
      SELECT id, grade, subject, book_title, content, page_approx, discipline, unit_id,
             (${scoreExpr}) AS match_score
      FROM pdf_chunks
      WHERE (${conditions}) AND grade = ?${s.sql}
      ORDER BY match_score DESC, length(content) DESC, id ASC
      LIMIT ?
    `).all(...params)) as any[]

    return rows.map(r => ({
      id: r.id, grade: r.grade, subject: r.subject,
      bookTitle: r.book_title, content: r.content, pageApprox: r.page_approx,
      discipline: r.discipline ?? null, unitId: r.unit_id ?? null,
    }))
  } catch (error) {
    if (isPostgres) throw error
    logSearchFailure('like', grade, error)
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

async function runSearch(query: string, grade: number, limit: number, scope?: SearchScope): Promise<RagChunk[]> {
  if (!query.trim()) return []

  const rawTerms = query.trim().split(/\s+/).map(w => w.replace(/^[¿¡"'(]+|[?!.,;:"')]+$/g, ''))
  const terms = rawTerms.filter(w => w.length > 2 && !STOP_WORDS.has(w.toLowerCase()))
  const fallbackTerms = rawTerms.filter(w => w.length > 2)
  const searchTerms = terms.length > 0 ? terms : fallbackTerms
  if (searchTerms.length === 0) return []

  const s1 = (await ftsSearch(searchTerms, grade, limit, scope))
  if (s1.length >= limit) return s1

  const s2 = (await ftsNormalizedSearch(searchTerms, grade, limit, scope))
  const s3 = (await likeSearch(searchTerms, grade, limit, scope))

  return mergeResults([s1, s2, s3], limit)
}

// Main asynchronous search across the selected database.
export async function searchChunks(query: string, grade: number, limit = 5): Promise<RagChunk[]> {
  return runSearch(query, grade, limit)
}

/** Book-grounded search for a specific subject (teacher quizzes, etc.). */
export async function searchChunksForSubject(
  query: string,
  grade: number,
  subject: string,
  limit = 8,
  discipline?: string,
): Promise<RagChunk[]> {
  return runSearch(query, grade, limit, { subject, discipline })
}

/**
 * Last-resort fallback when plain keyword search finds nothing: translates
 * the query to Spanish and extracts book-style keywords via AI, then
 * re-searches with those. Book content is entirely in Spanish, but the app
 * UI (and some students) run in English — a question like "How did the
 * alliance system influence the start of World War I?" shares zero keywords
 * with the Spanish source and previously always fell through to "no
 * encontré información" even when the book covers it. Reuses
 * expandQuizTopic() (already translation-aware) rather than duplicating
 * that prompt for what is functionally the same job: pull Spanish
 * book-search terms out of a possibly-English, possibly-loose query.
 */
async function searchChunksWithTranslation(
  query: string,
  grade: number,
  limit: number,
  subject?: string,
): Promise<RagChunk[]> {
  const expanded = await expandQuizTopic(query)
  if (expanded.length === 0) return []
  const joined = expanded.join(' ')
  return subject
    ? (await runSearch(joined, grade, limit, { subject }))
    : (await runSearch(joined, grade, limit))
}

/**
 * True when at least one chunk actually contains a real word from the
 * query. `runSearch`'s LIKE tier degrades gracefully to loose substring
 * matching, so an English (or garbled) query can come back with a non-empty
 * but entirely irrelevant result set — silently defeating any `chunks.length
 * === 0` fallback check downstream, since the array was never actually
 * empty. Query words are normalized (accent-stripped) since chunk content
 * is Spanish; an all-English query legitimately returns false here, which
 * is exactly the "try translation next" signal callers need.
 */
function hasRelevantOverlap(chunks: RagChunk[], query: string): boolean {
  if (chunks.length === 0) return false
  const terms = normalizeText(query).split(' ').filter((w) => w.length >= 4)
  if (terms.length === 0) return true
  return chunks.some((c) => {
    const content = normalizeText(c.content)
    return terms.some((t) => content.includes(t))
  })
}

/**
 * The full retrieval strategy shared by explica/resumia/planifica/destaca:
 * subject-scoped search, then subject-scoped translation (for a non-Spanish
 * or garbled query), then only as a last resort widen to an unscoped
 * grade-wide search — deliberately the *last* tier, not the first, since an
 * unscoped search can return a same-grade-different-subject chunk that
 * happens to share a word with the query. Search chunks are grade-wide by
 * construction (one book can cover several disciplines), so subject
 * scoping is the only thing standing between "explain this" on a Matemáticas
 * page and getting back an Inglés grammar chunk.
 *
 * Extracted after that exact failure mode shipped in `planifica` and
 * `destaca`, which called searchChunks(query, grade, limit) directly and
 * never passed `subject` through at all despite receiving it — silently
 * unscoped from day one. Centralizing this here means the next new agent
 * can't reintroduce the same gap by hand-rolling its own fallback chain.
 */
export async function robustSubjectSearch(
  query: string,
  grade: number,
  limit: number,
  subject?: string,
): Promise<RagChunk[]> {
  let chunks = subject
    ? (await searchChunksForSubject(query, grade, subject, limit))
    : (await searchChunks(query, grade, limit))
  let relevant = hasRelevantOverlap(chunks, query)
  if (!relevant && subject) {
    const translated = await searchChunksWithTranslation(query, grade, limit * 2, subject)
    if (translated.length > 0) { chunks = translated; relevant = true }
  }
  if (!relevant && subject) {
    chunks = (await searchChunks(query, grade, limit))
    relevant = hasRelevantOverlap(chunks, query)
  }
  if (!relevant) {
    const translated = await searchChunksWithTranslation(query, grade, limit * 2)
    if (translated.length > 0) chunks = translated
  }
  return chunks
}

async function searchChunksViaToc(
  query: string,
  grade: number,
  subject: string,
  limit: number,
  discipline?: string,
): Promise<RagChunk[]> {
  const norm = normalizeText(query)
  const needles = norm.split(' ').filter((w) => w.length > 3)
  if (needles.length === 0 && norm.length > 2) needles.push(norm)

  const disciplineClause = discipline ? ' AND discipline = ?' : ''
  const tocMatches: { unit_name: string }[] = []
  for (const needle of needles.slice(0, 4)) {
    const params: unknown[] = [grade, subject]
    if (discipline) params.push(discipline)
    params.push(`%${needle}%`)
    const rows = (await db.query(`
      SELECT DISTINCT unit_name FROM toc_items
      WHERE grade = ? AND subject = ?${disciplineClause} AND LOWER(unit_name) LIKE ?
      LIMIT 5
    `).all(...params)) as { unit_name: string }[]
    tocMatches.push(...rows)
  }

  if (tocMatches.length === 0) return []

  const unitTerms = [...new Set(
    tocMatches.flatMap((r) =>
      normalizeText(r.unit_name).split(' ').filter((w) => w.length > 3),
    ),
  )].slice(0, 8)

  if (unitTerms.length === 0) return []
  return runSearch(unitTerms.join(' '), grade, limit, { subject, discipline })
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

/**
 * Quiz/assignment generation: topic search with translation, expansion and TOC fallback.
 *
 * `opts.unitId` and `opts.discipline` narrow the corpus before any keyword
 * matching happens. That ordering matters: a SEP book holds several disciplines,
 * so a Matemáticas topic searched across the whole subject legitimately reaches
 * Biología pages. Scoping first makes the contamination unreachable rather than
 * relying on a relevance filter to catch it afterwards.
 *
 * The ladder widens unit → discipline and stops there. Widening to the whole
 * subject is exactly the silent substitution we are trying to prevent.
 */
export async function searchChunksForSubjectQuiz(
  query: string,
  grade: number,
  subject: string,
  limit = 10,
  opts: { unitId?: string; discipline?: string } = {},
): Promise<RagChunk[]> {
  const { unitId, discipline } = opts

  // Unit-scoped first. The unit IS the topic, so a keyword match is not required
  // — everything on those pages is on-topic by construction.
  if (unitId) {
    const inUnit = (await runSearch(query, grade, limit, { subject, discipline, unitId }))
    if (inUnit.length >= 3) return inUnit

    const unitScope = scopeClause({ subject, discipline })
    const allOfUnit = (await db.query(`
      SELECT id, grade, subject, book_title, content, page_approx, discipline, unit_id
      FROM pdf_chunks WHERE unit_id = ? AND grade = ?${unitScope.sql} LIMIT ?
    `).all(unitId, grade, ...unitScope.params, limit)) as any[]
    if (allOfUnit.length > 0) {
      return mergeResults([inUnit, allOfUnit.map((r) => ({
        id: r.id, grade: r.grade, subject: r.subject, bookTitle: r.book_title,
        content: r.content, pageApprox: r.page_approx,
        discipline: r.discipline ?? null, unitId: r.unit_id ?? null,
      }))], limit)
    }
    // Unit has no bound chunks — fall through to discipline scope.
  }

  const scope: SearchScope = { subject, discipline }
  let chunks = (await runSearch(query, grade, limit, scope))

  // Topic-specific words taken straight from the teacher's query, so the fast
  // path below can be scored without paying for an AI expansion call.
  const directTerms = normalizeText(query)
    .split(' ')
    .filter((t) => t.length >= 5 && !TOPIC_SEARCH_STOPWORDS.has(t))

  // Fast path: a plain keyword search already found enough chunks.
  //
  // This used to `return chunks` unscored, which meant scoreChunksForTopic —
  // the guard against intra-subject drift — never ran on the most common path.
  // Anything the keyword search happened to surface went straight into the
  // prompt, which is how a triangles query produced prime-number questions.
  //
  // We now score here. If nothing clears the bar we deliberately do NOT return
  // empty: fall through to AI expansion, which may find the book's own wording
  // for the topic. Failing closed happens only after every strategy is spent.
  if (chunks.length >= 4) {
    const scored = scoreChunksForTopic(chunks, directTerms)
    if (scored.length > 0) return scored
  }

  const expanded = await expandQuizTopic(query)

  // Keep only terms that are topic-specific: ≥5 chars and not a subject-level
  // generic (e.g. "matematicas", "numeros") that would match the entire book.
  // Fall back to the query's own terms when expansion returns nothing usable,
  // otherwise the later scoring passes have no yardstick and pass everything.
  const specificTerms = expanded.filter(
    (t) => t.length >= 5 && !TOPIC_SEARCH_STOPWORDS.has(t),
  )
  const scoringTerms = specificTerms.length > 0 ? specificTerms : directTerms

  if (expanded.length > 0) {
    const fromExpanded = (await runSearch(expanded.join(' '), grade, limit, scope))
    chunks = mergeResults([chunks, fromExpanded], limit)
    if (chunks.length >= 4) return scoreChunksForTopic(chunks, scoringTerms)

    // Per-term LIKE fallback — iterate specificTerms only, never generic ones.
    // Previously used `expanded` directly, which caused broad terms like
    // "matematicas" to match every chunk in the book (intra-subject drift).
    for (const term of specificTerms.slice(0, 6)) {
      const partial = (await likeSearch([term], grade, limit, scope))
      chunks = mergeResults([chunks, partial], limit)
      if (chunks.length >= 4) return scoreChunksForTopic(chunks, scoringTerms)
    }
  }

  const fromToc = (await searchChunksViaToc(query, grade, subject, limit, discipline))
  chunks = mergeResults([chunks, fromToc], limit)
  if (chunks.length > 0) return scoreChunksForTopic(chunks, scoringTerms)

  if (expanded.length > 0) {
    const fromTocExpanded = (await searchChunksViaToc(expanded.join(' '), grade, subject, limit, discipline))
    chunks = mergeResults([chunks, fromTocExpanded], limit)
  }

  return scoreChunksForTopic(chunks, scoringTerms)
}

// Quick search — used by busca agent; runs AI expansion for short/typo queries.
// `subject` used to be silently unscoped (busca searched the whole grade
// regardless of which subject page it was asked from) — same cross-subject
// contamination class as robustSubjectSearch's docstring describes.
export async function quickSearchChunks(query: string, grade: number, limit = 5, subject?: string): Promise<RagChunk[]> {
  if (!query.trim()) return []

  const expandedTerms = await expandQuery(query)
  if (expandedTerms.length === 0) return []

  const scope: SearchScope | undefined = subject ? { subject } : undefined

  // S1: FTS with AI-expanded (corrected) terms — highest confidence
  const s1 = (await ftsSearch(expandedTerms, grade, limit, scope))

  // S2: FTS with accent-normalized expanded terms
  const s2 = (await ftsNormalizedSearch(expandedTerms, grade, limit, scope))

  // S3: LIKE per expanded term
  const s3 = (await likeSearch(expandedTerms, grade, limit, scope))

  const results = mergeResults([s1, s2, s3], limit)

  // Checked by relevance, not just emptiness — the LIKE tier can return a
  // non-empty but irrelevant set for an English query, silently skipping
  // both fallbacks below.
  if (hasRelevantOverlap(results, query)) return results
  const plain = subject ? (await searchChunksForSubject(query, grade, subject, limit)) : (await searchChunks(query, grade, limit))
  if (hasRelevantOverlap(plain, query)) return plain

  // Still nothing relevant — expandQuery() assumes Spanish input and skips
  // AI expansion for anything over 4 words, so a longer English question
  // never gets a translation attempt. Stays subject-scoped for the same
  // cross-subject-contamination reason as robustSubjectSearch; only widens
  // to grade-wide if that subject-scoped translation attempt also fails.
  const translated = await searchChunksWithTranslation(query, grade, limit * 2, subject)
  if (translated.length > 0) return translated
  if (!subject) return []
  return searchChunksWithTranslation(query, grade, limit * 2)
}

export function buildContext(chunks: RagChunk[]): string {
  if (chunks.length === 0) return ''
  return chunks.map((c, i) =>
    `[Fuente ${i + 1}: ${c.bookTitle}${c.pageApprox ? `, pág. ${c.pageApprox}` : ''}, Materia: ${c.subject}]\n${c.content}`
  ).join('\n\n---\n\n')
}

/** A source the teacher can verify, assembled from the chunk row itself. */
export interface Citation {
  handle: string
  chunkId: string
  libro: string
  materia: string
  pagina: number | null
  excerpt: string
}

/**
 * Context whose sources the model can reference back.
 *
 * `buildContext` numbers sources positionally, which is fine for the student
 * agents (they only ever cite in prose) but useless when a generated question
 * has to name where it came from. Here each chunk gets a short stable handle —
 * F1, F2, … — that the model echoes and the caller resolves against
 * `byHandle`. Short beats a raw chunk id: the model reproduces it reliably and
 * it costs almost no tokens.
 *
 * The rendered citation is built from the chunk row, never from model output,
 * so a book or page cannot be hallucinated — only the *mapping* can be wrong,
 * and an unknown handle is rejected by the caller.
 */
export function buildCitedContext(chunks: RagChunk[]): {
  context: string
  byHandle: Map<string, Citation>
} {
  const byHandle = new Map<string, Citation>()
  if (chunks.length === 0) return { context: '', byHandle }

  const parts = chunks.map((c, i) => {
    const handle = `F${i + 1}`
    byHandle.set(handle, {
      handle,
      chunkId: c.id,
      libro: c.bookTitle,
      materia: c.subject,
      pagina: c.pageApprox,
      excerpt: c.content.slice(0, 400),
    })
    const page = c.pageApprox ? `, pág. ${c.pageApprox}` : ''
    return `[${handle} · ${c.bookTitle}${page}]\n${c.content}`
  })

  return { context: parts.join('\n\n---\n\n'), byHandle }
}

/**
 * Keep only the handles that were actually offered.
 *
 * A handle the model invented means it was not working from the context, so the
 * question it belongs to is dropped rather than shown with a fabricated source.
 */
export function resolveCitations(
  handles: unknown,
  byHandle: Map<string, Citation>,
): Citation[] {
  if (!Array.isArray(handles)) return []
  const seen = new Set<string>()
  const out: Citation[] = []
  for (const raw of handles) {
    const key = String(raw ?? '').trim().toUpperCase()
    const hit = byHandle.get(key)
    if (hit && !seen.has(key)) { seen.add(key); out.push(hit) }
  }
  return out
}

export async function getSubjectChunkCount(grade: number, subject: string): Promise<number> {
  const row = (await db.query('SELECT COUNT(*) as cnt FROM pdf_chunks WHERE grade = ? AND subject = ?')
    .get(grade, subject)) as { cnt: number } | null
  return row?.cnt ?? 0
}
