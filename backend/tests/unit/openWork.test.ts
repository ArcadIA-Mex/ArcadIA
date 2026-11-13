import { describe, expect, test } from 'bun:test'
import { matchOpenWork, terms, workIdFromContext, type OpenWorkItem } from '../../src/services/assistant/openWork'
import { leaksAnswer, type AnswerKey } from '../../src/services/assistant/hintGuard'

function quiz(id: string, questions: string[], extra: Partial<OpenWorkItem> = {}): OpenWorkItem {
  return {
    kind: 'quiz', id, title: 'Cuestionario 1', subject: 'Matemáticas', instructions: '',
    questions: questions.map((text, position) => ({ position, text, options: [] })),
    ...extra,
  }
}

const EQUATION = '¿Cuánto vale x si 3x + 5 = 20?'
const ANGLES = 'Calcula el ángulo faltante de un triángulo con ángulos de 47° y 83°.'
const items = [quiz('q1', [EQUATION, ANGLES])]
const matched = (prompt: string, extra: { history?: Array<{ role: string; text: string }>; workId?: string | null } = {}) =>
  matchOpenWork({ prompt, ...extra }, items).flatMap((m) => m.questionIndexes)

describe('terms', () => {
  test('keeps numbers and stems words, drops request words and accents', () => {
    expect([...terms(EQUATION)].sort()).toEqual(['20', '3', '5'])
    expect(terms('Los triángulos')).toEqual(terms('el triángulo'))
    expect(terms('¿Cómo resuelvo esta tarea?').size).toBe(0)
  })
})

describe('matchOpenWork', () => {
  test('matches a question asked verbatim or with different spacing', () => {
    expect(matched(EQUATION)).toEqual([0])
    expect(matched('¿cómo resuelvo 3x+5=20?')).toEqual([0])
  })

  test('matches a paraphrase that repeats every number of the question', () => {
    expect(matched('¿cuánto mide el ángulo que falta si los otros miden 47 y 83?')).toEqual([1])
  })

  test('does not match general questions about the same topic', () => {
    expect(matched('¿Qué es una ecuación lineal?')).toEqual([])
    expect(matched('Dame un ejemplo como 2x + 3 = 7')).toEqual([])
    expect(matched('¿Qué es un triángulo?')).toEqual([])
    expect(matched('¿Cuánto es 3 + 5?')).toEqual([])
  })

  test('an earlier student message keeps the match, an assistant message does not', () => {
    expect(matched('¿y el resultado?', { history: [{ role: 'user', text: EQUATION }] })).toEqual([0])
    expect(matched('¿y el resultado?', { history: [{ role: 'assistant', text: EQUATION }] })).toEqual([])
  })

  test('a work context matches every question of that item only', () => {
    expect(matched('ayúdame', { workId: 'q1' })).toEqual([0, 1])
    expect(matched('ayúdame', { workId: 'other' })).toEqual([])
  })

  test('pasted instructions match the whole item', () => {
    const essay: OpenWorkItem = {
      kind: 'assignment', id: 'a1', title: 'Comprensión lectora', subject: 'Lenguajes', questions: [],
      instructions: 'Lee el fragmento sobre la construcción de triángulos y escribe un resumen de las condiciones necesarias.',
    }
    const result = matchOpenWork({ prompt: 'Lee el fragmento sobre la construcción de triángulos y escribe un resumen' }, [essay])
    expect(result.map((m) => [m.item.id, m.reason])).toEqual([['a1', 'item']])
  })

  test('only reads work:<id> contexts', () => {
    expect(workIdFromContext('work:abc_123')).toBe('abc_123')
    expect(workIdFromContext('textbook:abc')).toBeNull()
    expect(workIdFromContext('work:../x')).toBeNull()
    expect(workIdFromContext(42)).toBeNull()
  })
})

describe('leaksAnswer', () => {
  const equation: AnswerKey[] = [{ answer: '5', question: EQUATION, options: ['3', '5', '7', '15'] }]

  test('flags replies that state a numeric answer', () => {
    for (const reply of ['x = 5', 'Entonces $x=5$.', '**x = 5**', 'x vale 5', 'El resultado es 5.', '15 ÷ 3 = 5', 'x es cinco', 'La respuesta: 5']) {
      expect(leaksAnswer(reply, equation)).toBe(true)
    }
  })

  test('allows numbers from the question, worked examples and option lists', () => {
    for (const reply of [
      'Resta 5 en ambos lados de 3x + 5 = 20. ¿Qué te queda?',
      'Ejemplo distinto: 2x + 3 = 11, entonces 2x = 8 y x = 4.',
      '¿Será 3, 5, 7 o 15? Prueba cada una.',
      'Paso 1: 20 − 5 = 15. Paso 2: ¿entre qué número divides?',
      'Si x = 50 no se cumple.',
    ]) {
      expect(leaksAnswer(reply, equation)).toBe(false)
    }
  })

  test('listing equation options is fine, singling one out is not', () => {
    const keys: AnswerKey[] = [{ answer: 'x = 5', question: EQUATION, options: ['x = 3', 'x = 5', 'x = 7', 'x = 15'] }]
    expect(leaksAnswer('Prueba cada opción: x = 3, x = 5, x = 7 o x = 15.', keys)).toBe(false)
    expect(leaksAnswer('Prueba cada opción: x = 3, x = 5, x = 7 o x = 15. La correcta es x = 5.', keys)).toBe(true)
  })

  test('text answers leak when named, not when every option is listed', () => {
    const keys: AnswerKey[] = [{
      answer: 'Fotosíntesis',
      question: '¿Qué proceso usan las plantas para producir su alimento?',
      options: ['Respiración', 'Fotosíntesis', 'Digestión', 'Fermentación'],
    }]
    expect(leaksAnswer('Piensa en la fotosíntesis.', keys)).toBe(true)
    expect(leaksAnswer('¿Será respiración, fotosíntesis, digestión o fermentación?', keys)).toBe(false)
    expect(leaksAnswer('Piensa en lo que necesitan las plantas: luz, agua y dióxido de carbono.', keys)).toBe(false)
  })

  test('a numeric answer that is not in the question leaks on any mention', () => {
    const keys: AnswerKey[] = [{ answer: '180°', question: '¿Cuánto suman los ángulos interiores de un triángulo?', options: ['90°', '180°', '270°', '360°'] }]
    expect(leaksAnswer('Siempre suman 180°.', keys)).toBe(true)
    expect(leaksAnswer('¿90°, 180°, 270° o 360°? Dibuja un triángulo y mide.', keys)).toBe(false)
  })

  test('a letter answer leaks by letter or by its option', () => {
    const keys: AnswerKey[] = [{ answer: 'B', question: ANGLES, options: ['30°', '50°', '70°', '90°'] }]
    expect(leaksAnswer('La opción correcta es la b.', keys)).toBe(true)
    expect(leaksAnswer('El ángulo mide 50°.', keys)).toBe(true)
    expect(leaksAnswer('Recuerda que los tres ángulos suman 180°.', keys)).toBe(false)
  })

  test('no keys, no leak', () => {
    expect(leaksAnswer('x = 5', [])).toBe(false)
  })
})
