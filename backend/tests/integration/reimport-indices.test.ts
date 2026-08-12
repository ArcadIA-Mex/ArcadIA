/**
 * POST /api/admin/reimport-indices
 *
 * `importBundledContent()` at boot only reimports a grade when it has zero
 * `toc_items` rows, or once via a version bump — after that it's a no-op even
 * if the source folder was wrong. This is the manual escape hatch: an admin
 * fixes an INDEX_GRADE*_PATH env var or the source files, then calls this
 * instead of needing to bump a version constant and restart. Found necessary
 * after a real account's INDEX_GRADE6/7/8_PATH pointed at a folder of raw
 * PDFs instead of pre-built .json indices — grades 6-8 silently imported zero
 * entries and stayed that way indefinitely.
 */
import { describe, expect, test, beforeEach } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { resetAll } from '../helpers/fixtures'
import { asAdmin, asTeacher1, authed } from '../helpers/auth'

async function body<T = any>(res: Response): Promise<T> {
  return (await res.json()) as T
}

beforeEach(() => resetAll())

describe('reimport-indices — auth', () => {
  test('a teacher token is rejected', async () => {
    const res = await app.request(
      '/api/admin/reimport-indices',
      authed(await asTeacher1(), { method: 'POST', body: { grades: [7] } }),
    )
    expect(res.status).toBe(403)
  })

  test('unauthenticated is rejected', async () => {
    const res = await app.request('/api/admin/reimport-indices', { method: 'POST' })
    expect(res.status).toBe(401)
  })
})

describe('reimport-indices — reads the real bundled JSON files', () => {
  test('scoped to grade 7 populates real disciplines, not test fixtures', async () => {
    expect((db.query('SELECT COUNT(*) c FROM toc_items WHERE grade = 7').get() as any).c).toBe(0)

    const res = await app.request(
      '/api/admin/reimport-indices',
      authed(await asAdmin(), { method: 'POST', body: { grades: [7] } }),
    )
    expect(res.status).toBe(200)
    const b = await body(res)
    expect(b.ok).toBe(true)
    expect(b.entriesImported).toBeGreaterThan(0)

    const g7 = b.perGrade.find((r: any) => r.grade === 7)
    expect(g7.toc_rows).toBeGreaterThan(0)
    expect(g7.disciplines).toBeGreaterThan(1) // Saberes alone has Matemáticas + Biología/Física

    // Real content, not synthetic — Matemáticas is a discipline, never a book title.
    const disciplines = db
      .query("SELECT DISTINCT discipline FROM toc_items WHERE grade = 7 AND discipline IS NOT NULL")
      .all() as any[]
    expect(disciplines.map((d) => d.discipline)).toContain('Matemáticas')

    // Grade 8 was not requested and stays untouched.
    expect((db.query('SELECT COUNT(*) c FROM toc_items WHERE grade = 8').get() as any).c).toBe(0)
  })

  test('running it twice does not duplicate rows', async () => {
    const token = await asAdmin()
    const call = () =>
      app.request('/api/admin/reimport-indices', authed(token, { method: 'POST', body: { grades: [7] } }))

    await call()
    const first = (db.query('SELECT COUNT(*) c FROM toc_items WHERE grade = 7').get() as any).c
    await call()
    const second = (db.query('SELECT COUNT(*) c FROM toc_items WHERE grade = 7').get() as any).c
    expect(second).toBe(first)
  })

  test('an unknown grade in the list is dropped, not a crash', async () => {
    const res = await app.request(
      '/api/admin/reimport-indices',
      authed(await asAdmin(), { method: 'POST', body: { grades: [7, 9, 999] } }),
    )
    expect(res.status).toBe(200)
    const b = await body(res)
    expect(b.ok).toBe(true)
  })

  test('omitting "grades" imports every configured grade', async () => {
    const res = await app.request(
      '/api/admin/reimport-indices',
      authed(await asAdmin(), { method: 'POST', body: {} }),
    )
    expect(res.status).toBe(200)
    const b = await body(res)
    // At minimum the grades whose bundled folders exist in this repo.
    const grades = b.perGrade.map((r: any) => r.grade)
    expect(grades).toContain(7)
    expect(grades).toContain(10)
  })

  test('chunk-to-unit binding runs as part of reimport', async () => {
    const { seedCurriculum } = await import('../helpers/fixtures')
    seedCurriculum() // grade-7 pdf_chunks with real page numbers, no unit_id yet

    const res = await app.request(
      '/api/admin/reimport-indices',
      authed(await asAdmin(), { method: 'POST', body: { grades: [7] } }),
    )
    const b = await body(res)
    expect(b.bound).toBeDefined()
    expect(typeof b.bound.bound).toBe('number')
  })
})
