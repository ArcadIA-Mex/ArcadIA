/**
 * EXTRA-06 — the contamination test.
 *
 * `Saberes y Pensamiento Científico` is one `subject` holding two disciplines.
 * A Matemáticas request must never reach the Biología pages of the same book.
 * Subject-filtered retrieval alone cannot prevent that, which is the whole
 * reason `discipline` exists as a column.
 */
import { describe, expect, test, beforeEach } from 'bun:test'
import { searchChunksForSubject, searchChunksForSubjectQuiz } from '../../src/services/rag'
import { db } from '../../src/db/client'
import {
  DISCIPLINE_BIO,
  DISCIPLINE_MATH,
  SUBJECT_1,
  resetAll,
  seedCurriculum,
} from '../helpers/fixtures'
import { installDefaultAI } from '../helpers/ai'

beforeEach(() => {
  resetAll()
  installDefaultAI()
  seedCurriculum()
})

function unitIdFor(name: string): string {
  const row = db.query('SELECT id FROM toc_items WHERE unit_name = ?').get(name) as { id: string }
  return row.id
}

describe('discipline scoping', () => {
  test('the hazard is real: biology is reachable under the same subject', async () => {
    // Both disciplines live under SUBJECT_1, so an unscoped search can and does
    // return biology content for a request made against a maths class. This is
    // what the discipline column exists to prevent.
    const chunks = await searchChunksForSubjectQuiz('ciclos biogeoquimicos', 7, SUBJECT_1, 10)
    expect(chunks.length).toBeGreaterThan(0)
    expect(chunks.some((c) => c.discipline === DISCIPLINE_BIO)).toBe(true)
  })

  test('the same query scoped to Matemáticas returns nothing rather than biology', async () => {
    // Failing closed is the point: an empty result surfaces as an explicit
    // "no content for this unit" error, never as biology questions on a maths exam.
    const chunks = await searchChunksForSubjectQuiz('ciclos biogeoquimicos', 7, SUBJECT_1, 10, {
      discipline: DISCIPLINE_MATH,
    })
    expect(chunks.every((c) => c.discipline !== DISCIPLINE_BIO)).toBe(true)
  })

  test('a Matemáticas-scoped search never returns Biología chunks', async () => {
    // "suma" appears in the math chunk AND the biology chunk on purpose.
    const chunks = await searchChunksForSubjectQuiz('suma fracciones', 7, SUBJECT_1, 10, {
      discipline: DISCIPLINE_MATH,
    })
    expect(chunks.length).toBeGreaterThan(0)
    for (const c of chunks) expect(c.discipline).not.toBe(DISCIPLINE_BIO)
  })

  test('a Biología-scoped search never returns Matemáticas chunks', async () => {
    const chunks = await searchChunksForSubjectQuiz('ciclos', 7, SUBJECT_1, 10, {
      discipline: DISCIPLINE_BIO,
    })
    expect(chunks.length).toBeGreaterThan(0)
    for (const c of chunks) expect(c.discipline).not.toBe(DISCIPLINE_MATH)
  })

  test('unit scoping returns that unit even when keywords do not match', async () => {
    // The unit IS the topic — everything on its pages is on-topic by construction,
    // so retrieval must not depend on the query sharing words with the content.
    const chunks = await searchChunksForSubjectQuiz('zzz-no-match', 7, SUBJECT_1, 10, {
      unitId: unitIdFor('Triángulos y ángulos'),
      discipline: DISCIPLINE_MATH,
    })
    expect(chunks.length).toBeGreaterThan(0)
    for (const c of chunks) expect(c.discipline).toBe(DISCIPLINE_MATH)
  })

  test('scoping is stable across repeated generations', async () => {
    // The PDF reported the same wrong question recurring across separate runs.
    for (let i = 0; i < 5; i++) {
      const chunks = await searchChunksForSubjectQuiz('triangulos angulos', 7, SUBJECT_1, 10, {
        discipline: DISCIPLINE_MATH,
      })
      for (const c of chunks) expect(c.discipline).not.toBe(DISCIPLINE_BIO)
    }
  })

  test('searchChunksForSubject honours the discipline too', async () => {
    const chunks = (await searchChunksForSubject('suma', 7, SUBJECT_1, 8, DISCIPLINE_MATH))
    for (const c of chunks) expect(c.discipline).not.toBe(DISCIPLINE_BIO)
  })

  test('chunks with no resolved discipline are still retrievable', async () => {
    // Binding is page-range based and fails for books whose ingested page
    // numbers do not line up with the index. A NULL discipline means "unknown",
    // so excluding it would tell the teacher a unit is empty when it is not —
    // a worse failure than the contamination we are guarding against.
    const { insertChunk } = await import('../helpers/fixtures')
    insertChunk({
      grade: 7,
      subject: SUBJECT_1,
      page: 50,
      content:
        'El teorema de Pitagoras relaciona los lados de un triangulo rectangulo. ' +
        'La hipotenusa al cuadrado es igual a la suma de los catetos al cuadrado.',
    })
    // Left unbound on purpose: no bindChunk call, so discipline stays NULL.

    const chunks = await searchChunksForSubjectQuiz('teorema pitagoras', 7, SUBJECT_1, 10, {
      discipline: DISCIPLINE_MATH,
    })
    expect(chunks.some((c) => c.discipline == null)).toBe(true)
    // …and a positively-identified biology chunk is still kept out.
    expect(chunks.every((c) => c.discipline !== DISCIPLINE_BIO)).toBe(true)
  })

  test('an empty discipline scope is not treated as a filter', async () => {
    // `undefined` must mean "no constraint", not "discipline IS NULL" — otherwise
    // every existing caller silently retrieves nothing.
    const chunks = await searchChunksForSubjectQuiz('fracciones', 7, SUBJECT_1, 10)
    expect(chunks.length).toBeGreaterThan(0)
  })
})
