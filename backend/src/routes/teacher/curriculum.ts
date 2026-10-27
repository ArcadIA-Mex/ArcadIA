import { Hono } from 'hono'
import { db } from '../../db/runtime'
import type { AppEnv } from '../../middleware/auth'
import { getTeacherClass } from './shared'

/** The textbook units a class can draw from, for the assignment and quiz pickers. */
export const curriculumRoutes = new Hono<AppEnv>()

/**
 * The curriculum tree for a class, grouped by discipline.
 *
 * A SEP campo formativo holds several disciplines — `Saberes y Pensamiento
 * Científico` covers Matemáticas AND Biología — so a flat unit list ordered by
 * `item_order` shows a biology teacher twenty maths topics before reaching any
 * of theirs. Grouping is the point of this endpoint.
 *
 * Availability is reported per DISCIPLINE, not per unit. Chunk→unit binding
 * relies on page numbers recorded at PDF ingest, which are unreliable for many
 * books, so a per-unit count would read 0 almost everywhere and grey out topics
 * that actually have content behind them.
 */
curriculumRoutes.get('/curriculum', async (c) => {
  const user = c.get('user')
  const classId = c.req.query('classId')
  if (!classId) return c.json({ error: 'classId requerido' }, 400)

  const cls = (await getTeacherClass(user.sub, classId))
  if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)

  const { getSubjectChunkCount } = await import('../../services/rag')
  const subjectChunkCount = (await getSubjectChunkCount(cls.grade, cls.subject))

  const rows = (await db.query(`
    SELECT id, unit_name, page_number, page_end, book_title, item_order,
           depth, discipline, parent_id, is_exact_science
    FROM toc_items
    WHERE grade = ? AND subject = ? AND depth > 0
    ORDER BY item_order ASC
  `).all(cls.grade, cls.subject)) as Array<{
    id: string; unit_name: string; page_number: number | null; page_end: number | null
    book_title: string; item_order: number; depth: number
    discipline: string | null; parent_id: string | null; is_exact_science: number | null
  }>

  // How much ingested content sits behind each discipline. Used to disable a
  // whole branch when its book was never ingested, which is the case a teacher
  // can actually act on ("ask the administrator to load this book").
  const perDiscipline = (await db.query(`
    SELECT COALESCE(discipline, '') AS d, COUNT(*) AS c
    FROM pdf_chunks WHERE grade = ? AND subject = ? GROUP BY 1
  `).all(cls.grade, cls.subject)) as Array<{ d: string; c: number }>
  const unresolvedChunks = perDiscipline.find((r) => r.d === '')?.c ?? 0
  const chunksByDiscipline = new Map(perDiscipline.filter((r) => r.d !== '').map((r) => [r.d, r.c]))

  interface Node {
    id: string; title: string; depth: number
    pageStart: number | null; pageEnd: number | null
    isExactScience: boolean
    children: Node[]
  }

  const nodeOf = (r: (typeof rows)[number]): Node => ({
    id: r.id,
    title: r.unit_name.trim(),
    depth: r.depth,
    pageStart: r.page_number,
    pageEnd: r.page_end,
    isExactScience: r.is_exact_science === 1,
    children: [],
  })

  const byId = new Map<string, Node>()
  for (const r of rows) byId.set(r.id, nodeOf(r))

  // Group by book, then discipline, attaching each node under its parent.
  const books = new Map<string, Map<string, Node[]>>()
  for (const r of rows) {
    const node = byId.get(r.id)!
    const parent = r.parent_id ? byId.get(r.parent_id) : undefined
    if (parent) { parent.children.push(node); continue }

    const disciplineKey = r.discipline ?? ''
    if (!books.has(r.book_title)) books.set(r.book_title, new Map())
    const disciplines = books.get(r.book_title)!
    if (!disciplines.has(disciplineKey)) disciplines.set(disciplineKey, [])
    disciplines.get(disciplineKey)!.push(node)
  }

  return c.json({
    classId: cls.id,
    grade: cls.grade,
    subject: cls.subject,
    subjectChunkCount,
    books: [...books.entries()].map(([title, disciplines]) => ({
      title,
      disciplines: [...disciplines.entries()].map(([name, units]) => ({
        name: name || null,
        // Unresolved chunks count toward every discipline: they belong to this
        // subject and we simply do not know which half of the book they are in.
        chunkCount: (chunksByDiscipline.get(name) ?? 0) + unresolvedChunks,
        isExactScience: units.some((u) => u.isExactScience),
        units,
      })),
    })),
  })
})
