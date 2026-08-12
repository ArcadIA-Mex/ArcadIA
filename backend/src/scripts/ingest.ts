/**
 * PDF Ingestion Script
 * Usage: bun run ingest
 * - Tracks exact page numbers per chunk (OCR: from pdftoppm filenames; native: form-feed split)
 * - Extracts table of contents (TOC) from the first pages of each book
 */

import { db, initDB } from '../db/client'
import { newId } from '../utils/id'
import { readdirSync, existsSync, mkdtempSync, rmSync } from 'fs'
import { join, extname, basename } from 'path'
import { tmpdir } from 'os'
import { $ } from 'bun'

const GRADE_PATHS: Record<number, string | undefined> = {
  6:  process.env.PDF_GRADE6_PATH,
  7:  process.env.PDF_GRADE7_PATH,
  8:  process.env.PDF_GRADE8_PATH,
  10: process.env.PDF_HS_CUARTO_PATH,  // Cuarto (sem 1-2)
  11: process.env.PDF_HS_QUINTO_PATH,  // Quinto (sem 3-4)
  12: process.env.PDF_HS_SEXTO_PATH,   // Sexto  (sem 5-6)
}

const SUBJECT_PATTERNS: Array<{ pattern: RegExp; subject: string }> = [
  // ── Middle school ────────────────────────────────────────────────────────────
  { pattern: /readings|projects.and.readings/i, subject: 'Projects and Readings' },
  { pattern: /saberes|pensamiento.cient/i, subject: 'Saberes y Pensamiento Científico' },
  { pattern: /SEC\d-Multiples|Multiples-lenguajes|múltiples.lenguajes/i, subject: 'Múltiples Lenguajes' },
  { pattern: /lenguajes|lenguaje/i, subject: 'Lenguajes' },
  { pattern: /etica|ética|naturaleza|sociedades/i, subject: 'Ética, Naturaleza y Sociedades' },
  { pattern: /proyectos/i, subject: 'Nuestro Libro de Proyectos' },
  { pattern: /humano|comunitario/i, subject: 'De lo Humano y lo Comunitario' },
  { pattern: /recetas|LPM/i, subject: 'Libro Para el Maestro' },
  // ── High school (preparatoria) — checked before generic middle-school patterns ─
  { pattern: /Etica.y.Valores|Etica-y-Valores/i, subject: 'Ética, Naturaleza y Sociedades' },
  { pattern: /lengua.adicional|^LAE[\s-]/i, subject: 'Inglés' },
  { pattern: /metodolog/i, subject: 'Metodología de la Investigación' },
  { pattern: /ciencias.de.la.comunicac/i, subject: 'Ciencias de la Comunicación' },
  { pattern: /ciencias.de.la.salud/i, subject: 'Ciencias de la Salud' },
  { pattern: /desarrollo.comunitario/i, subject: 'De lo Humano y lo Comunitario' },
  { pattern: /historia.de.mexico|historia-de-mexico/i, subject: 'Historia de México' },
  { pattern: /historia.universal/i, subject: 'Historia Universal' },
  { pattern: /probabilidad|estadistica|estadística/i, subject: 'Probabilidad y Estadística' },
  { pattern: /calculo|cálculo/i, subject: 'Cálculo' },
  { pattern: /algebra|álgebra/i, subject: 'Álgebra' },
  { pattern: /geometria|geometría|trigonometria|trigonometría/i, subject: 'Geometría y Trigonometría' },
  { pattern: /quimica|química/i, subject: 'Química' },
  { pattern: /fisica|física/i, subject: 'Física' },
  { pattern: /biologia|biología/i, subject: 'Biología' },
  { pattern: /ecologia|ecología/i, subject: 'Ecología' },
  { pattern: /filosofia|filosofía/i, subject: 'Filosofía y Ética' },
  { pattern: /ciencias.social|sociologia|sociología/i, subject: 'Ciencias Sociales' },
  { pattern: /economia|economía|socioecon/i, subject: 'Economía' },
  { pattern: /derecho|juridic/i, subject: 'Derecho' },
  { pattern: /taller.de.lectura|lectura.redaccion|lectura.y.redacción/i, subject: 'Taller de Lectura y Redacción' },
  { pattern: /literatura/i, subject: 'Literatura' },
  { pattern: /ingles|inglés|english/i, subject: 'Inglés' },
  { pattern: /matematicas|matemáticas/i, subject: 'Matemáticas' },
  { pattern: /historia/i, subject: 'Historia' },
  { pattern: /geografía|geografia/i, subject: 'Geografía' },
  { pattern: /informatica|informática|computacion|computación/i, subject: 'Informática' },
]

function detectSubject(filename: string, title: string): string {
  const text = `${filename} ${title}`
  for (const { pattern, subject } of SUBJECT_PATTERNS) {
    if (pattern.test(text)) return subject
  }
  return 'General'
}

// --- Per-page text extraction ---

interface PageText { text: string; page: number }

async function extractPagesNative(filePath: string): Promise<PageText[]> {
  try {
    const pdfParse = (await import('pdf-parse')).default
    const { readFileSync } = await import('fs')
    const buffer = readFileSync(filePath)
    const data = await pdfParse(buffer)
    return data.text
      .split('\f')
      .map((text: string, idx: number) => ({ text: text.trim(), page: idx + 1 }))
      .filter((p: PageText) => p.text.replace(/\s/g, '').length > 50)
  } catch {
    return []
  }
}

async function extractPagesNativeSafe(filePath: string): Promise<PageText[]> {
  try {
    const workerPath = join(import.meta.dir, 'pdf-extract-worker.ts')
    const proc = Bun.spawn(['bun', workerPath, filePath], {
      stdout: 'pipe',
      stderr: 'ignore',
    })
    const raw = await new Response(proc.stdout).text()
    const code = await proc.exited
    if (code !== 0 || !raw.trim()) return []
    // pdf-parse may print warnings before the JSON — extract the array
    const jsonMatch = raw.match(/(\[[\s\S]*\])/)
    if (!jsonMatch) return []
    return JSON.parse(jsonMatch[1]) as PageText[]
  } catch {
    return []
  }
}

async function extractPagesOCR(filePath: string): Promise<PageText[]> {
  const tmpDir = mkdtempSync(join(tmpdir(), 'arcadia-ocr-'))
  try {
    // Use nothrow so a non-zero exit doesn't throw; parse Pages manually
    const pdfInfoResult = await $`pdfinfo ${filePath}`.nothrow().quiet()
    const pagesMatch = pdfInfoResult.stdout.toString().match(/Pages:\s*(\d+)/)
    const totalPages = pagesMatch ? parseInt(pagesMatch[1]) : 0
    if (totalPages === 0) return []

    const outPrefix = join(tmpDir, 'page')
    await $`pdftoppm -r 150 -png ${filePath} ${outPrefix}`.quiet()

    const imageFiles = readdirSync(tmpDir)
      .filter(f => f.endsWith('.png'))
      .sort()

    const result: PageText[] = []
    for (const imgFile of imageFiles) {
      const pageNum = parseInt(imgFile.match(/(\d+)\.png$/)?.[1] ?? '1')
      const imgPath = join(tmpDir, imgFile)
      const outBase = join(tmpDir, imgFile.replace('.png', ''))
      await $`tesseract ${imgPath} ${outBase} -l spa+eng --oem 1 --psm 6 quiet`.nothrow().quiet()
      const txtPath = outBase + '.txt'
      if (existsSync(txtPath)) {
        const { readFileSync } = await import('fs')
        const pageText = readFileSync(txtPath, 'utf-8').trim()
        if (pageText.replace(/\s/g, '').length > 20) {
          result.push({ text: pageText, page: pageNum })
        }
      }
    }
    return result
  } finally {
    rmSync(tmpDir, { recursive: true, force: true })
  }
}

// --- Chunking (per page, so every chunk carries the exact page number) ---

function chunkPages(pageTexts: PageText[], chunkSize = 900, overlap = 150): Array<{ content: string; page: number }> {
  const all: Array<{ content: string; page: number }> = []

  for (const { text, page } of pageTexts) {
    const paragraphs = text.split(/\n\s*\n+/).filter(p => p.trim().length > 60)
    let current = ''

    for (const para of paragraphs) {
      const clean = para.replace(/\s+/g, ' ').trim()
      if (!clean || clean.length < 40) continue

      if ((current + '\n' + clean).length <= chunkSize) {
        current = current ? current + '\n' + clean : clean
      } else {
        if (current.length > 100) all.push({ content: current.trim(), page })
        const words = current.split(' ')
        const overlapText = words.slice(-Math.floor(overlap / 6)).join(' ')
        current = overlapText ? overlapText + ' ' + clean : clean
      }
    }
    if (current.length > 100) all.push({ content: current.trim(), page })
  }

  return all
}

// --- TOC extraction from the first pages ---

interface TocItem { unit: string; page: number }

// Front-matter/administrative section titles that show up in almost every
// book's index (foreword, symbol legend, cover, credits...) but have no real
// lesson content behind them — a student clicking "Explica Presentación"
// gets a bare TOC listing as the only retrievable chunk and the agent
// correctly has nothing to explain. Excluding these at extraction time means
// they never become a clickable topic anywhere (student browsing, teacher
// quiz-topic suggestions, assignment topic picker) instead of patching each
// surface separately.
const NON_LESSON_TITLES = new Set([
  'presentacion', 'introduccion', 'indice', 'portada', 'creditos', 'prologo',
  'contenido', 'tabla de contenido', 'simbologia', 'bienvenida', 'agradecimientos',
  'como esta estructurado este libro', 'con que conocimientos cuento',
])

function isNonLessonTitle(unit: string): boolean {
  const norm = unit
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
  return NON_LESSON_TITLES.has(norm)
}

function extractTOC(pageTexts: PageText[]): TocItem[] {
  // Only look at the first 12 pages (where the índice/contenido almost always lives)
  const firstPages = pageTexts.filter(p => p.page <= 12)
  const combined = firstPages.map(p => p.text).join('\n')

  const items: TocItem[] = []

  // Primary pattern: classic dot-leader  "Unit name ......... 45"
  // Matches 5-80 chars of text, then 3+ dots/spaces/middle-dots, then 1-3 digit page number
  const dotLeader = /^(.{5,80}?)[.\s·•]{3,}(\d{1,3})\s*$/gm
  let m: RegExpExecArray | null
  while ((m = dotLeader.exec(combined)) !== null) {
    const unit = m[1].trim().replace(/[.\s·•]+$/, '').trim()
    const page = parseInt(m[2])
    if (unit.length >= 5 && page >= 1 && page <= 500) {
      items.push({ unit, page })
    }
  }

  // Secondary pattern (no dots): "Unit name    45" — only use if primary found nothing
  if (items.length < 3) {
    const noDot = /^([A-ZÁÉÍÓÚÑ][^0-9\n]{4,60}?)\s{2,}(\d{1,3})\s*$/gm
    while ((m = noDot.exec(combined)) !== null) {
      const unit = m[1].trim()
      const page = parseInt(m[2])
      if (unit.length >= 5 && page >= 1 && page <= 500) {
        items.push({ unit, page })
      }
    }
  }

  // Deduplicate by unit name, and drop front-matter titles with no lesson content
  const seen = new Set<string>()
  return items.filter(item => {
    if (isNonLessonTitle(item.unit)) return false
    const key = item.unit.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, 40)
}

// --- Main ingestion ---

function gradeToSchoolType(grade: number): 'secundaria' | 'preparatoria' {
  return grade >= 10 ? 'preparatoria' : 'secundaria'
}

async function ingestPDF(filePath: string, grade: number): Promise<{ chunks: number; tocCount: number }> {
  const filename = basename(filePath)
  // HS PDFs (grade ≥ 10) often cause native pdf-parse segfaults → always use OCR
  const forceOCR = grade >= 10

  let pageTexts: PageText[] = []
  let usedOCR = false

  if (forceOCR) {
    // Run native extraction in an isolated subprocess — if the PDF segfaults,
    // the worker process dies but the main process stays alive
    pageTexts = await extractPagesNativeSafe(filePath)
    const nativeChars = pageTexts.reduce((sum, p) => sum + p.text.replace(/\s/g, '').length, 0)
    usedOCR = nativeChars < 200
  } else {
    pageTexts = await extractPagesNative(filePath)
    const totalNativeChars = pageTexts.reduce((sum, p) => sum + p.text.replace(/\s/g, '').length, 0)
    usedOCR = totalNativeChars < 200
  }

  if (usedOCR) {
    process.stdout.write(`[OCR] `)
    pageTexts = await extractPagesOCR(filePath)
  }

  if (pageTexts.length === 0) return { chunks: 0, tocCount: 0 }

  const chunks = chunkPages(pageTexts)
  if (chunks.length === 0) return { chunks: 0, tocCount: 0 }

  const bookTitle = filename
    .replace(/\.pdf$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
  const detectedSubject = detectSubject(filename, bookTitle)

  // Extract table of contents
  const toc = extractTOC(pageTexts)

  // Clear existing data for this file
  db.run('DELETE FROM pdf_chunks WHERE file_name = ? AND grade = ?', [filename, grade])
  db.run('DELETE FROM toc_items WHERE file_name = ? AND grade = ?', [filename, grade])

  const schoolType = gradeToSchoolType(grade)

  // Insert chunks with exact page numbers
  const insertChunk = db.prepare(`
    INSERT INTO pdf_chunks (id, grade, subject, book_title, file_name, chunk_index, content, page_approx, school_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  for (let i = 0; i < chunks.length; i++) {
    insertChunk.run(newId(), grade, detectedSubject, bookTitle, filename, i, chunks[i].content, chunks[i].page, schoolType)
  }

  // Insert TOC items
  if (toc.length > 0) {
    const insertToc = db.prepare(`
      INSERT INTO toc_items (id, grade, book_title, file_name, subject, unit_name, page_number, item_order, school_type)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    for (let i = 0; i < toc.length; i++) {
      insertToc.run(newId(), grade, bookTitle, filename, detectedSubject, toc[i].unit, toc[i].page, i, schoolType)
    }
  }

  // Rebuild FTS index
  db.run(`INSERT INTO pdf_chunks_fts(pdf_chunks_fts) VALUES('rebuild')`)

  return { chunks: chunks.length, tocCount: toc.length }
}

async function main() {
  console.log('🔧 Inicializando base de datos...')
  initDB()

  let totalChunks = 0
  let totalFiles = 0

  for (const [gradeStr, folderPath] of Object.entries(GRADE_PATHS)) {
    const grade = Number(gradeStr)
    if (!folderPath) {
      console.log(`⏭️  Grado ${grade}: sin carpeta configurada, omitiendo`)
      continue
    }
    if (!existsSync(folderPath)) {
      console.warn(`⚠️  Grado ${grade}: carpeta no encontrada: ${folderPath}`)
      continue
    }

    console.log(`\n📂 Procesando Grado ${grade}: ${folderPath}`)
    const files = readdirSync(folderPath)
      .filter(f => extname(f).toLowerCase() === '.pdf')
      .filter(f => !f.startsWith('.'))

    if (files.length === 0) {
      console.log(`   Sin archivos PDF`)
      continue
    }

    for (const file of files) {
      const fullPath = join(folderPath, file)
      try {
        process.stdout.write(`   📄 ${file.slice(0, 55).padEnd(55)} `)
        const { chunks, tocCount } = await ingestPDF(fullPath, grade)
        console.log(`✅ ${chunks} fragmentos · ${tocCount > 0 ? `${tocCount} unidades en índice` : 'índice no detectado'}`)
        totalChunks += chunks
        if (chunks > 0) totalFiles++
      } catch (err: any) {
        console.log(`❌ ${err.message?.slice(0, 60)}`)
      }
    }
  }

  console.log(`\n✨ Ingesta completa: ${totalFiles} archivo(s), ${totalChunks} fragmentos`)

  const gradeLabel = (g: number) =>
    g === 10 ? 'Cuarto Prepa' : g === 11 ? 'Quinto Prepa' : g === 12 ? 'Sexto Prepa' : `Grado ${g}`

  const chunkStats = db.query('SELECT grade, COUNT(*) as cnt FROM pdf_chunks GROUP BY grade').all() as any[]
  for (const s of chunkStats) console.log(`   ${gradeLabel(s.grade)}: ${s.cnt} fragmentos`)

  const tocStats = db.query('SELECT grade, COUNT(*) as cnt FROM toc_items GROUP BY grade').all() as any[]
  for (const s of tocStats) console.log(`   ${gradeLabel(s.grade)}: ${s.cnt} entradas de índice extraídas`)
}

main().catch(err => { console.error(err); process.exit(1) })
