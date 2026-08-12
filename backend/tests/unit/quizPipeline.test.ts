/**
 * Unit tests for the quiz generation pipeline.
 * Covers EXTRA-05 D1 (dead accent regex) and D6 (placeholder option padding).
 */
import { describe, expect, test } from 'bun:test'
import {
  dropDuplicateStems,
  fixCorrectAnswer,
  isExactScience,
  isTooSimpleForSecondarySchool,
  isTopicAsQuestion,
  looksLikeNumericalQuestion,
  looksLikeRealQuestion,
  parseQuizLines,
  sanitizeQuizQuestions,
  filterOffTopicQuestions,
} from '../../src/services/quizPipeline'
import type { RagChunk } from '../../src/services/rag'

const chunk = (content: string, over: Partial<RagChunk> = {}): RagChunk => ({
  id: over.id ?? 'c1',
  grade: over.grade ?? 7,
  subject: over.subject ?? 'Saberes y Pensamiento Científico',
  bookTitle: over.bookTitle ?? 'Libro',
  content,
  pageApprox: over.pageApprox ?? 10,
})

describe('parseQuizLines', () => {
  test('parses a well-formed pipe-delimited line', () => {
    const [q] = parseQuizLines('¿Cuánto es 12+15?|27|25|28|30|27|Suma directa.')
    expect(q.pregunta).toBe('¿Cuánto es 12+15?')
    expect(q.opciones).toEqual(['27', '25', '28', '30'])
    expect(q.respuesta).toBe('27')
    expect(q.explicacion).toBe('Suma directa.')
  })

  test('recovers from a "PREGUNTA 1" label shifted into the fields', () => {
    const [q] = parseQuizLines('PREGUNTA 1|¿Cuál es la suma?|180°|90°|270°|360°|180°|Suman 180.')
    expect(q.pregunta).toBe('¿Cuál es la suma?')
    expect(q.opciones).toHaveLength(4)
  })

  test('strips A) B) prefixes from options', () => {
    const [q] = parseQuizLines('¿Cuánto?|A) 10|B) 20|C) 30|D) 40|20|Porque sí.')
    expect(q.opciones).toEqual(['10', '20', '30', '40'])
  })

  test('maps a bare letter answer to the option text', () => {
    const [q] = parseQuizLines('¿Cuánto mide?|10°|20°|30°|40°|B|Es la segunda.')
    expect(q.respuesta).toBe('20°')
  })

  test('ignores lines with no pipe', () => {
    expect(parseQuizLines('Aquí van las preguntas:')).toHaveLength(0)
  })

  // EXTRA-05 D6 — an option echoing the question is dropped, leaving three;
  // padding then invented a literal "Opción D" that reached published quizzes.
  test('D6: drops a question left with fewer than four options', () => {
    const line =
      '¿Cuál es la capital de Francia?|¿Cuál es la capital de Francia?|París|Lisboa|Roma|París|Es París.'
    const parsed = parseQuizLines(line)
    const texts = parsed.flatMap((q) => q.opciones)
    expect(texts).not.toContain('Opción D')
    expect(parsed).toHaveLength(0)
  })

  test('D6: never emits a placeholder option from any malformed line', () => {
    const lines = [
      '¿Cuál es la capital de Francia?|¿Cuál es la capital de Francia?|París|Lisboa|Roma|París|Es París.',
      '¿Pregunta?|Única|Única|Única|Única|Única|Explicación.',
      'PREGUNTA 1|¿Cuál?|A|A|A|A|A|Explicación.',
    ].join('\n')
    for (const q of parseQuizLines(lines)) {
      for (const o of q.opciones) expect(o).not.toMatch(/^Opción [A-D]$/)
      expect(q.respuesta).not.toMatch(/^Opción [A-D]$/)
    }
  })

  test('a line with four distinct options is still accepted', () => {
    expect(parseQuizLines('¿Cuánto mide?|10°|20°|30°|40°|20°|Es 20.')).toHaveLength(1)
  })
})

describe('isExactScience', () => {
  test('detects exact-science subjects by name', () => {
    expect(isExactScience('Matemáticas')).toBe(true)
    expect(isExactScience('Física I')).toBe(true)
    expect(isExactScience('Química II')).toBe(true)
    expect(isExactScience('Probabilidad y Estadística')).toBe(true)
  })

  test('does not flag humanities subjects', () => {
    expect(isExactScience('Lenguajes')).toBe(false)
    expect(isExactScience('Historia de México')).toBe(false)
  })

  // EXTRA-05 D1 — these alternatives are tested against accent-stripped text,
  // so the accented literals in the pattern could never match.
  test('D1: detects accented math topics under a non-exact subject name', () => {
    const subject = 'Saberes y Pensamiento Científico'
    expect(isExactScience(subject, 'Área de triángulos')).toBe(true)
    expect(isExactScience(subject, 'Ángulos interiores')).toBe(true)
    expect(isExactScience(subject, 'Fórmula general')).toBe(true)
    expect(isExactScience(subject, 'Número primo')).toBe(true)
  })

  test('D1: unaccented spellings of the same topics also match', () => {
    const subject = 'Saberes y Pensamiento Científico'
    expect(isExactScience(subject, 'area de triangulos')).toBe(true)
    expect(isExactScience(subject, 'angulos')).toBe(true)
    expect(isExactScience(subject, 'formula general')).toBe(true)
  })

  test('a non-mathematical topic under a humanities subject stays false', () => {
    expect(isExactScience('Lenguajes', 'Comprensión lectora')).toBe(false)
  })
})

describe('looksLikeNumericalQuestion', () => {
  test('rejects definitional openings', () => {
    expect(looksLikeNumericalQuestion('¿Qué es un triángulo?', ['a', 'b'], 'es')).toBe(false)
    expect(looksLikeNumericalQuestion('Describe el proceso.', ['a', 'b'], 'es')).toBe(false)
    expect(looksLikeNumericalQuestion('What is energy?', ['a', 'b'], 'en')).toBe(false)
  })

  test('accepts operational questions with numeric data', () => {
    expect(
      looksLikeNumericalQuestion('Calcula el ángulo faltante si miden 47° y 83°', ['50°', '70°'], 'es'),
    ).toBe(true)
    expect(looksLikeNumericalQuestion('Solve for x when 3x + 7 = 22', ['5', '7'], 'en')).toBe(true)
  })

  test('accepts an operational verb even without digits', () => {
    expect(looksLikeNumericalQuestion('Simplifica la expresión algebraica', ['x', 'y'], 'es')).toBe(true)
  })
})

describe('isTooSimpleForSecondarySchool', () => {
  test('rejects single-digit arithmetic drills', () => {
    expect(isTooSimpleForSecondarySchool('¿Cuánto es 7+5?', ['12'])).toBe(true)
    expect(isTooSimpleForSecondarySchool('¿Cuánto es 9×6?', ['54'])).toBe(true)
  })

  test('allows fractions, units and two-digit operands', () => {
    expect(isTooSimpleForSecondarySchool('¿Cuánto es 3/4 + 5/6?', ['19/12'])).toBe(false)
    expect(isTooSimpleForSecondarySchool('Suma 47° + 83°', ['130°'])).toBe(false)
    expect(isTooSimpleForSecondarySchool('¿Cuánto es 12 + 15?', ['27'])).toBe(false)
  })
})

describe('fixCorrectAnswer', () => {
  test('recovers the answer from the explanation when it matches no option', () => {
    const fixed = fixCorrectAnswer({
      pregunta: '¿Cuánto mide?',
      opciones: ['cincuenta grados', 'setenta grados', 'noventa grados', 'treinta grados'],
      respuesta: 'ninguna',
      explicacion: 'El resultado es cincuenta grados según el libro.',
    })
    expect(fixed.respuesta).toBe('cincuenta grados')
  })

  test('leaves a valid answer untouched', () => {
    const q = {
      pregunta: '¿Cuánto?',
      opciones: ['10', '20'],
      respuesta: '20',
      explicacion: 'Es 20.',
    }
    expect(fixCorrectAnswer(q).respuesta).toBe('20')
  })
})

describe('isTopicAsQuestion / looksLikeRealQuestion', () => {
  test('rejects the topic echoed back as the question', () => {
    expect(isTopicAsQuestion('Fracciones', 'Fracciones')).toBe(true)
  })

  test('accepts a genuine interrogative sentence', () => {
    expect(looksLikeRealQuestion('¿Qué es la comprensión lectora según el texto?', 'es')).toBe(true)
    expect(looksLikeRealQuestion('corto', 'es')).toBe(false)
  })
})

describe('sanitizeQuizQuestions', () => {
  test('removes duplicate stems within one batch', () => {
    const dupe = {
      pregunta: '¿Cuál es la suma de los ángulos interiores de un triángulo?',
      opciones: ['90°', '180°', '270°', '360°'],
      respuesta: '180°',
      explicacion: 'Suman 180 grados.',
    }
    const out = sanitizeQuizQuestions([dupe, { ...dupe }], 'triángulos', 'es')
    expect(out).toHaveLength(1)
  })

  test('drops questions whose answer is not among the options', () => {
    const out = sanitizeQuizQuestions(
      [
        {
          pregunta: '¿Cuál es la suma de los ángulos interiores?',
          opciones: ['90°', '180°', '270°', '360°'],
          respuesta: '999°',
          explicacion: 'Sin relación.',
        },
      ],
      'triángulos',
      'es',
    )
    expect(out).toHaveLength(0)
  })

  test('for exact sciences, drops descriptive questions', () => {
    const out = sanitizeQuizQuestions(
      [
        {
          pregunta: '¿Qué es un triángulo isósceles y cuáles son sus propiedades?',
          opciones: ['Uno', 'Dos', 'Tres', 'Cuatro'],
          respuesta: 'Uno',
          explicacion: 'Definición.',
        },
      ],
      'triángulos',
      'es',
      'Matemáticas',
    )
    expect(out).toHaveLength(0)
  })
})

describe('dropDuplicateStems', () => {
  const q = {
    pregunta: '¿Cuánto mide el ángulo faltante?',
    opciones: ['50°', '60°', '70°', '80°'],
    respuesta: '50°',
    explicacion: '180 − 47 − 83 = 50.',
  }

  test('keeps everything when no stems are known', () => {
    expect(dropDuplicateStems([q], new Set())).toHaveLength(1)
  })

  test('drops a stem that was already published', () => {
    expect(dropDuplicateStems([q], new Set(['cuanto mide el angulo faltante']))).toHaveLength(0)
  })

  test('matches accent- and case-insensitively', () => {
    const variant = { ...q, pregunta: '¿CUÁNTO MIDE EL ÁNGULO FALTANTE?' }
    expect(dropDuplicateStems([variant], new Set(['cuanto mide el angulo faltante']))).toHaveLength(0)
  })
})

describe('filterOffTopicQuestions', () => {
  const triangleQ = {
    pregunta: '¿Cuánto mide el ángulo faltante de un triángulo?',
    opciones: ['50°', '60°', '70°', '80°'],
    respuesta: '50°',
    explicacion: 'Los ángulos interiores suman 180 grados.',
  }

  test('passes questions through when no chunks were retrieved', () => {
    expect(filterOffTopicQuestions([triangleQ], [])).toHaveLength(1)
  })

  test('rejects everything when no chunk mentions the topic', () => {
    const unrelated = chunk('Las fracciones representan partes de un entero completo.')
    expect(filterOffTopicQuestions([triangleQ], [unrelated], ['triangulo'])).toHaveLength(0)
  })

  test('keeps questions grounded in a matching chunk', () => {
    const relevant = chunk(
      'Los triangulos tienen tres angulos interiores cuya suma siempre es 180 grados. ' +
        'Para calcular el angulo faltante se restan los angulos conocidos de 180 grados. ' +
        'Un triangulo rectangulo tiene un angulo recto que mide 90 grados exactos.',
    )
    expect(filterOffTopicQuestions([triangleQ], [relevant], ['triangulo'])).toHaveLength(1)
  })
})
