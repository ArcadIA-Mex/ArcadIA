import { describe, expect, test } from 'bun:test'
import { LESSON_LIMITS, fitSectionMinutes, isLessonDate, parseLessonPlanContent, sectionMinutesTotal } from '@shared/lessons/lessonPlanContract'

const source = { chunkId: 'chunk-1', libro: 'Saberes', materia: 'Saberes', pagina: 45, excerpt: 'Los triángulos…' }
const section = (minutes: number, fuentes: unknown[] = [source]) => ({ minutes, activities: ['Actividad.'], fuentes })
const content = (overrides: Record<string, unknown> = {}) => ({
  version: 1,
  objective: 'Calcular ángulos.',
  sections: { inicio: section(10), desarrollo: section(30), cierre: section(10, []) },
  materials: ['Libro'],
  assessment: 'Pregunta de salida.',
  ...overrides,
})

describe('parseLessonPlanContent', () => {
  test('accepts a whole plan and keeps only the known fields', () => {
    const parsed = parseLessonPlanContent({ ...content(), extra: true, sections: { ...content().sections, repaso: section(5) } }, 50)
    expect(parsed).toEqual(content() as never)
  })

  test('allows empty text while the teacher edits', () => {
    expect(parseLessonPlanContent(content({ objective: '', assessment: '', materials: [] }), 50)).not.toBeNull()
  })

  test('rejects bad structure, sizes and minutes', () => {
    const { inicio, desarrollo, cierre } = content().sections
    const bad: Array<[unknown, number]> = [
      [null, 50],
      [content({ version: 2 }), 50],
      [content({ sections: { inicio, desarrollo } }), 50],
      [content({ sections: { inicio, desarrollo, cierre: section(15) } }), 50],
      [content({ sections: { inicio: section(0), desarrollo: section(40), cierre } }), 50],
      [content({ sections: { inicio: section(10.5), desarrollo: section(29.5), cierre } }), 50],
      [content({ sections: { inicio, desarrollo: { ...desarrollo, activities: 'Explicar' }, cierre } }), 50],
      [content({ sections: { inicio, desarrollo: { ...desarrollo, activities: Array(LESSON_LIMITS.activities + 1).fill('x') }, cierre } }), 50],
      [content({ sections: { inicio, desarrollo: section(30, [{ pagina: '45' }]), cierre } }), 50],
      [content({ objective: 'x'.repeat(LESSON_LIMITS.textChars + 1) }), 50],
      [content({ materials: [1] }), 50],
      [content(), 20],
      [content(), 130],
    ]
    for (const [value, minutes] of bad) expect(parseLessonPlanContent(value, minutes)).toBeNull()
  })
})

describe('fitSectionMinutes', () => {
  test('keeps proposals that already add up', () => {
    expect(fitSectionMinutes({ inicio: 10, desarrollo: 30, cierre: 10 }, 50)).toEqual({ inicio: 10, desarrollo: 30, cierre: 10 })
  })

  test('always adds up to the lesson length with at least a minute each', () => {
    const proposals = [{}, { inicio: 5, desarrollo: 20, cierre: 5 }, { inicio: 100, desarrollo: 1, cierre: 100 }, { inicio: 'diez', desarrollo: -4 }, { cierre: 90 }]
    for (const total of [30, 45, 50, 60, 90, 120]) {
      for (const proposal of proposals) {
        const fitted = fitSectionMinutes(proposal, total)
        expect(sectionMinutesTotal({ sections: { inicio: { minutes: fitted.inicio }, desarrollo: { minutes: fitted.desarrollo }, cierre: { minutes: fitted.cierre } } } as never)).toBe(total)
        expect(Math.min(fitted.inicio, fitted.desarrollo, fitted.cierre)).toBeGreaterThanOrEqual(1)
      }
    }
  })

  test('gives most of the time to desarrollo without proposals', () => {
    expect(fitSectionMinutes({}, 50)).toEqual({ inicio: 10, desarrollo: 32, cierre: 8 })
  })
})

test('isLessonDate takes real calendar days only', () => {
  expect(isLessonDate('2026-11-10')).toBe(true)
  expect(isLessonDate('2028-02-29')).toBe(true)
  for (const value of ['2026-02-30', '2026-13-01', '10/11/2026', '2026-11-10T00:00:00Z', 20261110, null]) expect(isLessonDate(value)).toBe(false)
})
