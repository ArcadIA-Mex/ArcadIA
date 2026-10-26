/**
 * The unit page's text reader: GET /api/student/book-page returns one page of a textbook as the
 * extracted chunk text, scoped to the student's grade.
 */
import { beforeEach, describe, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { matchChunkBook } from '../../src/services/bookPages'
import { SUBJECT_1, insertChunk, resetAll, seedCurriculum } from '../helpers/fixtures'
import { asStudent1, asTeacher1, authed } from '../helpers/auth'

const BOOK = `Libro de ${SUBJECT_1}`

async function get(token: string, query: string) {
  const res = await app.request(`/api/student/book-page?${query}`, authed(token))
  return { status: res.status, body: (await res.json()) as any }
}

beforeEach(() => {
  resetAll()
  seedCurriculum()
})

describe('book page reader', () => {
  test('returns the text of a page and the book\'s page range', async () => {
    insertChunk({ grade: 7, subject: SUBJECT_1, page: 45, content: 'Segundo fragmento de la página 45.', skipFtsRebuild: true })
    const { status, body } = await get(await asStudent1(), `book=${encodeURIComponent(BOOK)}&page=45`)
    expect(status).toBe(200)
    expect(body).toMatchObject({ book: BOOK, page: 45, firstPage: 45, lastPage: 195 })
    expect(body.text).toContain('Los triangulos tienen tres angulos')
    expect(body.text).toContain('Segundo fragmento de la página 45.')
  })

  test('clamps out-of-range pages and returns empty text for pages without content', async () => {
    const token = await asStudent1()
    expect((await get(token, `book=${encodeURIComponent(BOOK)}&page=999`)).body.page).toBe(195)
    expect((await get(token, `book=${encodeURIComponent(BOOK)}&page=1`)).body.page).toBe(45)
    const gap = await get(token, `book=${encodeURIComponent(BOOK)}&page=100`)
    expect(gap.status).toBe(200)
    expect(gap.body).toMatchObject({ page: 100, text: '' })
  })

  test('matches the index title to the ingested title despite casing and accents', async () => {
    const { status, body } = await get(await asStudent1(), `book=${encodeURIComponent('LIBRO DE SABERES Y PENSAMIENTO CIENTIFICO')}&page=48`)
    expect(status).toBe(200)
    expect(body.text).toContain('Las fracciones representan')
    expect(matchChunkBook('Saberes y Pensamiento Científico Segundo Grado Secundaria Colección Sk Asolil', [
      'Saberes y pensamiento científico segundo grado secundaria - Colección Sk asolil',
      'Lenguajes segundo grado de secundaria',
    ])).toBe('Saberes y pensamiento científico segundo grado secundaria - Colección Sk asolil')
  })

  test('rejects a missing book, 404s an unknown one and hides other grades\' books', async () => {
    insertChunk({ grade: 8, subject: SUBJECT_1, bookTitle: 'Libro de tercero', page: 12, content: 'Solo tercer grado.', skipFtsRebuild: true })
    const token = await asStudent1()
    expect((await get(token, 'page=10')).status).toBe(400)
    expect((await get(token, `book=${encodeURIComponent('No existe')}&page=10`)).status).toBe(404)
    expect((await get(token, `book=${encodeURIComponent('Libro de tercero')}&page=12`)).status).toBe(404)
  })

  test('is a student route', async () => {
    const { status } = await get(await asTeacher1(), `book=${encodeURIComponent(BOOK)}&page=45`)
    expect(status).toBe(403)
  })
})

describe('health', () => {
  test('reports the deployed branch and commit when Render provides them', async () => {
    process.env.RENDER_GIT_BRANCH = 'staging'
    process.env.RENDER_GIT_COMMIT = 'abcdef1234567890'
    try {
      const body = (await (await app.request('/health')).json()) as any
      expect(body.release).toEqual({ branch: 'staging', commit: 'abcdef1' })
    } finally {
      delete process.env.RENDER_GIT_BRANCH
      delete process.env.RENDER_GIT_COMMIT
    }
  })
})
