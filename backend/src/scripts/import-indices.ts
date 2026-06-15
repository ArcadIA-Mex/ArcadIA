/**
 * Import TOC from pre-built JSON index files into toc_items table.
 * All index files use the canonical format: { book: { subjects: [{ name, units: [{ title, page, sections? }] }] } }
 * Usage: bun run src/scripts/import-indices.ts
 */

import { db, initDB } from '../db/client'
import { newId } from '../utils/id'
import { readdirSync, readFileSync, existsSync } from 'fs'
import { join, basename } from 'path'

// Bundled indices live in backend/data/indices/grade-N/ relative to this file.
// Override individual paths via env vars for local development with external folders.
const BUNDLED = join(import.meta.dir, '../../indices')

const INDEX_PATHS: Record<number, string> = {
  6:  process.env.INDEX_GRADE6_PATH  ?? join(BUNDLED, 'grade-6'),
  7:  process.env.INDEX_GRADE7_PATH  ?? join(BUNDLED, 'grade-7'),
  8:  process.env.INDEX_GRADE8_PATH  ?? join(BUNDLED, 'grade-8'),
  10: process.env.INDEX_GRADE10_PATH ?? join(BUNDLED, 'grade-10'),
  11: process.env.INDEX_GRADE11_PATH ?? join(BUNDLED, 'grade-11'),
  12: process.env.INDEX_GRADE12_PATH ?? join(BUNDLED, 'grade-12'),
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

interface TocEntry { title: string; page: number | null }

function extractEntries(json: any): TocEntry[] {
  const results: TocEntry[] = []

  if (!json.book?.subjects) return results

  for (const subject of json.book.subjects) {
    if (!Array.isArray(subject.units)) continue
    for (const unit of subject.units) {
      if (!unit.title) continue
      const hasSections = Array.isArray(unit.sections) && unit.sections.length > 0
      // Skip pure container units (no page number + has sections) — they're just grouping
      // wrappers that shouldn't appear as numbered entries (e.g. "General", "Bloque 0")
      const isContainer = unit.page == null && hasSections
      if (!isContainer) {
        results.push({ title: unit.title.trim(), page: unit.page ?? null })
      }
      if (hasSections) {
        for (const s of unit.sections) {
          if (!s.title) continue
          // Sections under a real unit get a leading-space prefix to indicate sub-level
          // Sections promoted from a container go in without indent (they ARE the main entries)
          const prefix = isContainer ? '' : '  '
          results.push({ title: `${prefix}${s.title.trim()}`, page: s.page ?? null })
        }
      }
    }
  }

  return results
}

function importIndexFile(filePath: string, grade: number): number {
  const raw = readFileSync(filePath, 'utf-8')
  let json: any
  try {
    json = JSON.parse(raw)
  } catch {
    throw new Error('JSON inválido o incompleto')
  }

  const filename = basename(filePath)
  const subject = detectSubject(filename)
  const rawFileTitle = filename.replace(/\.json$/i, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  const jsonTitle = (json.book?.subjects?.[0]?.name as string | undefined)?.trim()

  let bookTitle: string
  if (grade >= 10) {
    // HS: always derive from filename — JSON metadata can have wrong titles (e.g. Ética y Valores I
    // JSON says "II"). Strip folder-level suffixes and apply accent/numeral restoration.
    bookTitle = toTitleCase(
      restoreAccents(rawFileTitle)
        .replace(/\s+(cuarto|quinto|sexto)\s+de\s+prepa\w*/gi, '')
        .trim()
    )
  } else {
    // MS: SEP filenames are long codes → prefer the cleaner JSON display name
    bookTitle = jsonTitle || rawFileTitle
  }

  const entries = extractEntries(json)
  if (entries.length === 0) return 0

  const schoolType = grade >= 10 ? 'preparatoria' : 'secundaria'

  // Delete only this file's existing entries — avoids overwriting other books that share a subject
  db.run('DELETE FROM toc_items WHERE grade = ? AND file_name = ?', [grade, filename])

  const insert = db.prepare(`
    INSERT INTO toc_items (id, grade, book_title, file_name, subject, unit_name, page_number, item_order, school_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  for (let i = 0; i < entries.length; i++) {
    insert.run(newId(), grade, bookTitle, filename, subject, entries[i].title, entries[i].page ?? null, i, schoolType)
  }

  return entries.length
}

export async function importAllIndices(grades?: number[]): Promise<number> {
  const gradesToRun = grades ?? Object.keys(INDEX_PATHS).map(Number)

  // Wipe only the grades we're about to re-import (preserves other grades)
  const gradesToImport = gradesToRun.filter(g => existsSync(INDEX_PATHS[g]))
  for (const g of gradesToImport) {
    db.run('DELETE FROM toc_items WHERE grade = ?', [g])
  }

  let totalImported = 0

  for (const grade of gradesToRun) {
    const indexPath = INDEX_PATHS[grade]
    if (!indexPath || !existsSync(indexPath)) {
      console.log(`⏭️  Grado ${grade}: carpeta no encontrada`)
      continue
    }

    const files = readdirSync(indexPath).filter(f => f.endsWith('.json'))
    if (files.length === 0) { console.log(`⏭️  Grado ${grade}: sin JSON`); continue }

    const label = grade === 10 ? 'Cuarto Prepa' : grade === 11 ? 'Quinto Prepa' : grade === 12 ? 'Sexto Prepa' : `Grado ${grade}`
    console.log(`\n📂 ${label}`)
    for (const file of files) {
      try {
        const count = importIndexFile(join(indexPath, file), grade)
        const subject = detectSubject(file)
        console.log(`   ✅ ${file.slice(0, 52).padEnd(52)} → ${subject} · ${count} entradas`)
        totalImported += count
      } catch (err: any) {
        console.log(`   ❌ ${file.slice(0, 52)}: ${err.message?.slice(0, 50)}`)
      }
    }
  }

  console.log(`\n✨ Total: ${totalImported} entradas importadas`)
  const stats = db.query('SELECT grade, subject, COUNT(*) as cnt FROM toc_items GROUP BY grade, subject ORDER BY grade, subject').all() as any[]
  for (const s of stats) console.log(`   Grado ${s.grade} · ${s.subject}: ${s.cnt} entradas`)
  return totalImported
}

async function main() {
  console.log('🔧 Inicializando base de datos...')
  initDB()
  await importAllIndices()
}

if (import.meta.main) {
  main().catch(err => { console.error(err); process.exit(1) })
}
