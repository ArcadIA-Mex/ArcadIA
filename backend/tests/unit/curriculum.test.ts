/**
 * EXTRA-06 — SEP books are multi-discipline containers.
 *
 * The importer used to iterate `json.book.subjects[]` for its units and discard
 * `subject.name`, flattening Matemáticas and Biología into one indistinguishable
 * pile under a single `subject`. These tests pin the tree it produces now.
 */
import { describe, expect, test } from 'bun:test'
import { extractEntries, derivePageRanges } from '../../src/scripts/import-indices'

/** Shaped like the real grade-6 "Saberes y pensamiento científico" index. */
function multiDisciplineBook() {
  return {
    book: {
      grade_level: 1,
      subjects: [
        {
          name: 'Matemáticas',
          units: [
            { title: 'Ángulos', page: 14 },
            {
              title: 'Circunferencia',
              page: 23,
              sections: [
                { title: 'Trazo de círculos', page: 24 },
                {
                  title: 'El círculo',
                  page: 25,
                  subsections: [{ title: 'Área del círculo', page: 26 }],
                },
              ],
            },
            { title: 'Créditos bibliográficos', page: 300 },
          ],
        },
        {
          name: 'Biología',
          units: [
            { title: 'Ciclos biogeoquímicos', page: 192 },
            { title: 'Biodiversidad local', page: 199 },
          ],
        },
        { name: 'Créditos', units: [{ title: 'Créditos iconográficos', page: 320 }] },
      ],
    },
  }
}

describe('extractEntries', () => {
  test('keeps disciplines apart instead of flattening them', () => {
    const entries = extractEntries(multiDisciplineBook())
    const disciplines = [...new Set(entries.map((e) => e.discipline))]
    expect(disciplines).toContain('Matemáticas')
    expect(disciplines).toContain('Biología')

    const bio = entries.filter((e) => e.discipline === 'Biología').map((e) => e.title)
    expect(bio).toContain('Ciclos biogeoquímicos')
    expect(bio).not.toContain('Ángulos')
  })

  test('emits a discipline node at depth 0 with units beneath it', () => {
    const entries = extractEntries(multiDisciplineBook())
    const mathRoot = entries.find((e) => e.depth === 0 && e.title === 'Matemáticas')
    expect(mathRoot).toBeDefined()

    const angulos = entries.find((e) => e.title === 'Ángulos')
    expect(angulos!.depth).toBe(1)
    expect(angulos!.parentId).toBe(mathRoot!.id)
  })

  test('descends into subsections — they used to be dropped entirely', () => {
    const entries = extractEntries(multiDisciplineBook())
    const area = entries.find((e) => e.title === 'Área del círculo')
    expect(area).toBeDefined()
    expect(area!.depth).toBe(3)

    const parent = entries.find((e) => e.id === area!.parentId)
    expect(parent!.title).toBe('El círculo')
  })

  test('never encodes depth as leading spaces in the title', () => {
    const entries = extractEntries(multiDisciplineBook())
    for (const e of entries) expect(e.title).toBe(e.title.trim())
  })

  test('excludes back matter, as a discipline and as a unit', () => {
    const entries = extractEntries(multiDisciplineBook())
    const titles = entries.map((e) => e.title)
    expect(titles).not.toContain('Créditos bibliográficos')
    expect(titles).not.toContain('Créditos iconográficos')
    expect(entries.every((e) => e.discipline !== 'Créditos')).toBe(true)
  })

  test('flags exact-science disciplines for TASK-04', () => {
    const entries = extractEntries(multiDisciplineBook())
    expect(entries.find((e) => e.title === 'Ángulos')!.isExactScience).toBe(true)
    expect(entries.find((e) => e.title === 'Ciclos biogeoquímicos')!.isExactScience).toBe(false)
  })

  test('a single-discipline book keeps its flat shape', () => {
    const entries = extractEntries({
      book: { subjects: [{ name: 'General', units: [{ title: 'Lectura', page: 5 }] }] },
    })
    expect(entries).toHaveLength(1)
    expect(entries[0].discipline).toBeNull()
    expect(entries[0].depth).toBe(1)
  })

  test('tolerates a malformed index without throwing', () => {
    expect(extractEntries({})).toEqual([])
    expect(extractEntries({ book: {} })).toEqual([])
    expect(extractEntries({ book: { subjects: [{ name: 'X' }] } })).toEqual([])
  })
})

describe('derivePageRanges', () => {
  test('a unit runs to the page before the next unit, not its own first section', () => {
    const entries = extractEntries(multiDisciplineBook())
    const ends = derivePageRanges(entries)

    const angulos = entries.find((e) => e.title === 'Ángulos')!
    // Ángulos p14 → Circunferencia p23, so it owns 14-22. Scanning flat would
    // have ended it at 14, making a unit selection retrieve only its title page.
    expect(ends.get(angulos.id)).toBe(22)
  })

  test('a section is bounded by its sibling, not by the whole unit', () => {
    const entries = extractEntries(multiDisciplineBook())
    const ends = derivePageRanges(entries)
    const trazo = entries.find((e) => e.title === 'Trazo de círculos')!
    expect(ends.get(trazo.id)).toBe(24)
  })

  test('a discipline node spans its descendants', () => {
    const entries = extractEntries(multiDisciplineBook())
    const ends = derivePageRanges(entries)
    const bioRoot = entries.find((e) => e.depth === 0 && e.title === 'Biología')!
    // No page of its own; must still cover its units.
    expect(ends.get(bioRoot.id)).toBeGreaterThanOrEqual(199)
  })

  test('the final node is open-ended rather than wrongly truncated', () => {
    const entries = extractEntries({
      book: { subjects: [{ name: 'General', units: [{ title: 'Última', page: 90 }] }] },
    })
    expect(derivePageRanges(entries).get(entries[0].id)).toBeNull()
  })
})
