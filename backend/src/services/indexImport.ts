/**
 * Import TOC from pre-built JSON index files into toc_items table.
 * All index files use the canonical format: { book: { subjects: [{ name, units: [{ title, page, sections? }] }] } }
 * Usage: bun run import-indices (or bun run src/services/indexImport.ts)
 */

import { db, initializeDatabase, withTransaction, closeDatabase } from '../db/runtime'
import { newId } from '../utils/id'
import { normalizeText } from './queryExpander'
import { env } from '../utils/env'
import { log } from '../utils/logger'
import { readdirSync, readFileSync, existsSync } from 'fs'
import { join, basename } from 'path'

// Bundled indices live in backend/data/indices/grade-N/ relative to this file.
// Override individual paths via env vars for local development with external folders.
const BUNDLED = join(import.meta.dir, '../../indices')

const SUPPORTED_GRADES = [6, 7, 8, 10, 11, 12]

function indexPath(grade: number): string {
  if (!SUPPORTED_GRADES.includes(grade)) throw new Error('Unsupported curriculum grade.')
  return env(`INDEX_GRADE${grade}_PATH`) ?? join(BUNDLED, `grade-${grade}`)
}

const SUBJECT_PATTERNS: Array<{ pattern: RegExp; subject: string }> = [
  // ── Middle school ────────────────────────────────────────────────────────────
  { pattern: /recetas|LPM/i, subject: 'Libro Para el Maestro' },
  { pattern: /SEC\d-Multiples|Multiples-lenguajes|múltiples.lenguajes/i, subject: 'Múltiples Lenguajes' },
  { pattern: /Projects.and.Readings|Readings/i, subject: 'Projects and Readings' },
  { pattern: /saberes|pensamiento.cient|SAA/i, subject: 'Saberes y Pensamiento Científico' },
  { pattern: /lenguajes|lenguaje/i, subject: 'Lenguajes' },
  { pattern: /ética|naturaleza|sociedades|etica|-ETA-/i, subject: 'Ética, Naturaleza y Sociedades' },
  { pattern: /proyectos/i, subject: 'Nuestro Libro de Proyectos' },
  { pattern: /humano|comunitario|HUA/i, subject: 'De lo Humano y lo Comunitario' },
  // ── High school (preparatoria) ───────────────────────────────────────────────
  { pattern: /Etica-y-Valores|Etica-y-valores|Ética.y.Valores/i, subject: 'Ética, Naturaleza y Sociedades' },
  { pattern: /Fisica|Física/i, subject: 'Física' },
  { pattern: /Matematicas|Matemáticas/i, subject: 'Matemáticas' },
  { pattern: /Quimica|Química/i, subject: 'Química' },
  { pattern: /Biologia|Biología/i, subject: 'Biología' },
  { pattern: /Literatura/i, subject: 'Literatura' },
  { pattern: /Historia.de.Mexico|Historia-de-Mexico/i, subject: 'Historia de México' },
  { pattern: /Historia.Universal/i, subject: 'Historia Universal' },
  { pattern: /Introduccion.a.las.Ciencias.Sociales|introduccion_a_las_ciencias/i, subject: 'Ciencias Sociales' },
  { pattern: /Taller.de.Lectura|Lectura.y.Redaccion|Lectura-y-Redaccion/i, subject: 'Taller de Lectura y Redacción' },
  { pattern: /Lengua.Adicional|LAE/i, subject: 'Inglés' },
  { pattern: /Metodologia/i, subject: 'Metodología de la Investigación' },
  { pattern: /Desarrollo.Comunitario/i, subject: 'Desarrollo Comunitario' },
  { pattern: /Ciencias.de.la.Comunicacion/i, subject: 'Ciencias de la Comunicación' },
  { pattern: /Ciencias.de.la.Salud/i, subject: 'Ciencias de la Salud' },
  { pattern: /Derecho/i, subject: 'Derecho' },
  { pattern: /Filosofia|Filosofía/i, subject: 'Filosofía y Ética' },
  { pattern: /Geografia|Geografía/i, subject: 'Geografía' },
  { pattern: /Estructura.socioecon|Economia|Economía/i, subject: 'Economía' },
  { pattern: /Ecologia|Ecología/i, subject: 'Ecología' },
  { pattern: /probabilidad|estadistica|estadística/i, subject: 'Probabilidad y Estadística' },
]

const NO_CAP = new Set(['y', 'de', 'del', 'la', 'las', 'lo', 'los', 'el', 'al', 'a', 'e', 'o'])

function toTitleCase(s: string): string {
  return s.split(' ').map((w, i) =>
    (i > 0 && NO_CAP.has(w.toLowerCase())) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1)
  ).join(' ')
}

function restoreAccents(s: string): string {
  const NUM_TO_ROM: Record<string, string> = { '1': 'I', '2': 'II', '3': 'III', '4': 'IV', '5': 'V', '6': 'VI' }
  return s
    // Expand known abbreviations first
    .replace(/\bLAE\b/gi,              'Lengua Adicional al Español')
    // Restore accents
    .replace(/\bEtica\b/gi,            'Ética')
    .replace(/\bFisica\b/gi,           'Física')
    .replace(/\bMatematicas\b/gi,      'Matemáticas')
    .replace(/\bQuimica\b/gi,          'Química')
    .replace(/\bBiologia\b/gi,         'Biología')
    .replace(/\bFilosofia\b/gi,        'Filosofía')
    .replace(/\bGeografia\b/gi,        'Geografía')
    .replace(/\bEcologia\b/gi,         'Ecología')
    .replace(/\bCalculo\b/gi,          'Cálculo')
    .replace(/\bRedaccion\b/gi,        'Redacción')
    .replace(/\bInvestigacion\b/gi,    'Investigación')
    .replace(/\bComunicacion\b/gi,     'Comunicación')
    .replace(/\bEconomia\b/gi,         'Economía')
    .replace(/\bEstadistica\b/gi,      'Estadística')
    .replace(/\bProbabilidad\b/gi,     'Probabilidad')
    .replace(/\bEspanol\b/gi,          'Español')
    .replace(/\bMetodologia\b/gi,      'Metodología')
    .replace(/\bIntroduccion\b/gi,     'Introducción')
    .replace(/\bComunicacion\b/gi,     'Comunicación')
    .replace(/\bSocioecon\w+/gi,       'Socioeconómica')
    .replace(/\bDerecho\b/gi,          'Derecho')
    // Convert trailing digits to Roman numerals
    .replace(/(\s)(\d+)$/,             (_, sp, n) => sp + (NUM_TO_ROM[n] ?? n))
}

function detectSubject(filename: string): string {
  for (const { pattern, subject } of SUBJECT_PATTERNS) {
    if (pattern.test(filename)) return subject
  }
  return 'General'
}

/**
 * Discipline names that are not curriculum content. `Créditos` holds the
 * bibliographic and iconographic credit pages; `General` is the placeholder a
 * single-discipline book carries. Neither should be selectable as a topic.
 */
const NON_CURRICULUM_DISCIPLINES = new Set([
  'creditos', 'credito', 'guia docente', 'libro para el maestro',
])

/**
 * Back-matter that appears as an ordinary unit rather than as its own discipline
 * — "Créditos bibliográficos", "Créditos iconográficos", colophons, indexes.
 * Without this they become selectable quiz topics.
 */
// "Simbología," bare "Presentación," "Portada," etc. used to slip through
// here — this list only caught "presentacion del libro" specifically, not
// the far more common bare "Presentación" a book's own index uses. Since
// this runs on every backend startup (see index.ts), any front-matter title
// missing from this list keeps reappearing as a dead-end clickable topic on
// every restart/deploy, even after being manually cleaned from the DB once.
const NON_CURRICULUM_TITLE_RE =
  /^(creditos?|bibliografia|bibliograficas?|indice|tabla de contenido|contenido|glosario|colofon|directorio|agradecimientos|anexos?|apendice|fuentes de consulta|referencias|presentacion(?: del libro)?|introduccion|portada|simbologia|bienvenida|prologo|como esta estructurado este libro|con que conocimientos cuento)\b/

function isCurriculumTitle(title: string): boolean {
  return !NON_CURRICULUM_TITLE_RE.test(normalizeText(title))
}

/** Disciplines whose content is operational rather than descriptive (TASK-04). */
const EXACT_SCIENCE_DISCIPLINE_RE = /matemat|fisic|quimic|estadist|probabilidad|calculo/

export interface TocEntry {
  id: string
  parentId: string | null
  /** 0 = discipline, 1 = unit, 2 = section, 3 = subsection. */
  depth: number
  discipline: string | null
  title: string
  page: number | null
  isExactScience: boolean
}

/**
 * Flatten a book index into an ordered node list that preserves the tree.
 *
 * Two things changed versus the original:
 *
 *  1. `subject.name` is captured as the **discipline**. It used to be read only
 *     to reach `.units` and then discarded, which is what collapsed Matemáticas
 *     and Biología into one indistinguishable pile under a single subject.
 *  2. Depth is a field, not two leading spaces inside the title, and
 *     `sections[].subsections[]` are finally descended into — they were dropped
 *     entirely, so the finest-grained SEP topics never reached the database.
 *
 * Order is a flat pre-order walk; the caller assigns `item_order` from it,
 * because several queries and the student Explorar numbering depend on a single
 * global sequence.
 */
export function extractEntries(json: any): TocEntry[] {
  const results: TocEntry[] = []
  if (!json.book?.subjects) return results

  const push = (
    parentId: string | null,
    depth: number,
    discipline: string | null,
    title: string,
    page: number | null,
  ): string => {
    const id = newId()
    results.push({
      id,
      parentId,
      depth,
      discipline,
      title: title.trim(),
      page: page ?? null,
      isExactScience: discipline
        ? EXACT_SCIENCE_DISCIPLINE_RE.test(normalizeText(discipline))
        : false,
    })
    return id
  }

  for (const subjectNode of json.book.subjects) {
    if (!Array.isArray(subjectNode.units)) continue

    const rawName = typeof subjectNode.name === 'string' ? subjectNode.name.trim() : ''
    const norm = normalizeText(rawName)

    // Credit pages and teacher guides are not teachable content — skip the whole
    // branch rather than letting "Créditos bibliográficos" become a quiz topic.
    if (norm && NON_CURRICULUM_DISCIPLINES.has(norm)) continue

    // "General" is the placeholder a single-discipline book carries. Treat it as
    // "no discipline" so those books keep their existing flat shape.
    const discipline = norm && norm !== 'general' ? rawName : null
    const disciplineId = discipline ? push(null, 0, discipline, discipline, null) : null

    for (const unit of subjectNode.units) {
      if (!unit.title || !isCurriculumTitle(unit.title)) continue

      // A unit with no page but with children is a grouping wrapper ("Bloque 0").
      // Keep it as a node so the tree is complete — it used to be dropped, which
      // orphaned its sections up to the top level.
      const unitId = push(disciplineId, 1, discipline, unit.title, unit.page ?? null)

      const sections = Array.isArray(unit.sections) ? unit.sections : []
      for (const section of sections) {
        if (!section.title || !isCurriculumTitle(section.title)) continue
        const sectionId = push(unitId, 2, discipline, section.title, section.page ?? null)

        const subsections = Array.isArray(section.subsections) ? section.subsections : []
        for (const sub of subsections) {
          if (!sub.title || !isCurriculumTitle(sub.title)) continue
          push(sectionId, 3, discipline, sub.title, sub.page ?? null)
        }
      }
    }
  }

  return results
}

/**
 * Give every node a page span so a chunk's `page_approx` can be resolved to the
 * unit it belongs to.
 *
 * For a node that has its own page, `page_end` is one before the next node that
 * starts a later page. A container with no page of its own inherits the span of
 * its deepest descendant. The final node runs to the end of the book, which the
 * index cannot tell us — left NULL and treated as open-ended by the binder.
 */
export function derivePageRanges(entries: TocEntry[]): Map<string, number | null> {
  const ends = new Map<string, number | null>()

  // A node runs until the next thing that displaces it — the next entry at the
  // SAME depth or shallower with a later page. Scanning all nodes flat instead
  // would end a unit at its own first section, so selecting "Ángulos" would
  // retrieve only its title page rather than the whole topic.
  for (let i = 0; i < entries.length; i++) {
    const node = entries[i]
    if (node.page == null) continue

    let end: number | null = null
    for (let j = i + 1; j < entries.length; j++) {
      const next = entries[j]
      if (next.page == null) continue
      if (next.depth <= node.depth && next.page > node.page) {
        end = next.page - 1
        break
      }
    }
    ends.set(node.id, end)
  }

  const childrenOf = new Map<string, TocEntry[]>()
  for (const e of entries) {
    if (!e.parentId) continue
    const list = childrenOf.get(e.parentId) ?? []
    list.push(e)
    childrenOf.set(e.parentId, list)
  }

  // Containers (a discipline, or a unit with no page of its own) span their
  // descendants. Resolved depth-first so a parent sees settled child ranges.
  const resolve = (node: TocEntry): number | null => {
    const known = ends.get(node.id)
    if (known !== undefined) return known

    let last: number | null = null
    for (const child of childrenOf.get(node.id) ?? []) {
      const childEnd = resolve(child)
      if (childEnd != null && (last == null || childEnd > last)) last = childEnd
      if (child.page != null && (last == null || child.page > last)) last = child.page
    }
    ends.set(node.id, last)
    return last
  }

  for (const e of entries) resolve(e)

  // A node whose own range is open-ended inherits its parent's end, so the last
  // section of a unit stops at the unit boundary instead of running to the book's end.
  const byId = new Map(entries.map((e) => [e.id, e]))
  for (const e of entries) {
    if (ends.get(e.id) != null || e.page == null) continue
    let parent = e.parentId ? byId.get(e.parentId) : undefined
    while (parent) {
      const parentEnd = ends.get(parent.id)
      if (parentEnd != null) { ends.set(e.id, parentEnd); break }
      parent = parent.parentId ? byId.get(parent.parentId) : undefined
    }
  }

  return ends
}

interface PreparedIndex {
  grade: number
  filename: string
  subject: string
  bookTitle: string
  entries: TocEntry[]
  pageEnds: Map<string, number | null>
}

function validateNodes(nodes: unknown, childKey?: 'sections' | 'subsections'): void {
  if (!Array.isArray(nodes)) throw new Error('Curriculum nodes must be arrays.')
  for (const node of nodes) {
    if (!node || typeof node.title !== 'string' || !node.title.trim()) {
      throw new Error('Curriculum nodes require nonempty titles.')
    }
    if (node.page != null && (!Number.isSafeInteger(node.page) || node.page < 0)) {
      throw new Error('Curriculum page numbers must be nonnegative integers.')
    }
    if (childKey && node[childKey] !== undefined) {
      validateNodes(node[childKey], childKey === 'sections' ? 'subsections' : undefined)
    }
  }
}

function prepareIndexFile(filePath: string, grade: number): PreparedIndex | null {
  const raw = readFileSync(filePath, 'utf-8')
  let json: any
  try {
    json = JSON.parse(raw)
  } catch {
    throw new Error('JSON inválido o incompleto')
  }
  if (!Array.isArray(json?.book?.subjects)) {
    throw new Error('Curriculum requires a book.subjects array.')
  }
  for (const subject of json.book.subjects) validateNodes(subject?.units, 'sections')
  // Preserve the existing exclusion of books containing only credits or teacher guides.
  if (json.book.subjects.length > 0 && json.book.subjects.every((subject: any) =>
    typeof subject.name === 'string' && NON_CURRICULUM_DISCIPLINES.has(normalizeText(subject.name)))) {
    return null
  }

  const filename = basename(filePath)
  const subject = detectSubject(filename)
  const rawFileTitle = filename.replace(/\.json$/i, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()

  // Always derive the book title from the filename, for MS as well as HS.
  //
  // MS used to take `json.book.subjects[0].name`, which is the *first
  // discipline* — so the grade-6 "Saberes y pensamiento científico" book was
  // stored with the title "Matemáticas", the Ética book as "Geografía", and the
  // five single-discipline books all as "General", where they then collided in
  // the student book list. The discipline now lives in its own column.
  const bookTitle = toTitleCase(
    restoreAccents(rawFileTitle)
      .replace(/\s+(cuarto|quinto|sexto)\s+de\s+prepa\w*/gi, '')
      .replace(/\s+-\s+Colecci[oó]n\s+\S+/gi, '')
      .trim(),
  )

  const entries = extractEntries(json)
  if (!entries.some(entry => entry.depth > 0)) {
    throw new Error('Curriculum file contains no usable units.')
  }

  return { grade, filename, subject, bookTitle, entries, pageEnds: derivePageRanges(entries) }
}

async function insertIndexFile(index: PreparedIndex): Promise<number> {
  const { grade, filename, subject, bookTitle, entries, pageEnds } = index
  const schoolType = grade >= 10 ? 'preparatoria' : 'secundaria'

  const insert = db.prepare(`
    INSERT INTO toc_items (
      id, grade, book_title, file_name, subject, unit_name, page_number, item_order, school_type,
      discipline, parent_id, depth, page_end, is_exact_science
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]
    await insert.run(
      e.id, grade, bookTitle, filename, subject, e.title, e.page ?? null, i, schoolType,
      e.discipline, e.parentId, e.depth, pageEnds.get(e.id) ?? null, e.isExactScience ? 1 : 0,
    )
  }

  return entries.length
}

export async function importAllIndices(grades?: number[]): Promise<number> {
  const gradesToRun = [...new Set(grades ?? SUPPORTED_GRADES)]
  const prepared: PreparedIndex[] = []

  // Read and validate the whole replacement batch before starting any database write.
  // Insert these same prepared rows, so files cannot change between validation and use.
  for (const grade of gradesToRun) {
    const directory = indexPath(grade)
    if (!existsSync(directory)) throw new Error(`Curriculum folder missing for grade ${grade}.`)
    const files = readdirSync(directory).filter(file => /\.json$/i.test(file)).sort()
    if (!files.length) throw new Error(`No curriculum JSON files for grade ${grade}.`)
    const gradeFiles = files.map(file => prepareIndexFile(join(directory, file), grade))
      .filter((index): index is PreparedIndex => index !== null)
    if (!gradeFiles.length) throw new Error(`No usable curriculum for grade ${grade}.`)
    prepared.push(...gradeFiles)
  }

  const totalImported = await withTransaction(async () => {
    for (const grade of gradesToRun) {
      await db.run('DELETE FROM toc_items WHERE grade = ?', [grade])
    }
    let total = 0
    for (const index of prepared) total += await insertIndexFile(index)
    return total
  })
  log.info('curriculum.imported', { grades: gradesToRun, entries: totalImported })
  return totalImported
}

async function main() {
  console.log('🔧 Inicializando base de datos...')
  await initializeDatabase()
  await importAllIndices()
}

if (import.meta.main) {
  try { await main() }
  catch { console.error('Index import failed; database changes were rolled back.'); process.exitCode = 1 }
  finally { await closeDatabase() }
}
