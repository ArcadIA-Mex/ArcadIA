import { describe, expect, test } from 'bun:test'
import {
  parseStudyContent, parseStudyLink, scoreStudyAttempt, studyLinkPath, studySize,
  type FlashcardsContent, type PracticeQuizContent, type StudyPlanContent,
} from '@shared/study/studyContract'
import { openWorkGuard } from '../../src/services/studyItems'
import type { OpenWorkItem } from '../../src/services/assistant/openWork'

const quiz = (): PracticeQuizContent => ({
  version: 1,
  topic: 'Triángulos',
  questions: [{
    question: '¿Cuánto suman los ángulos interiores de un triángulo?',
    options: ['90°', '180°', '270°'],
    answer: '180°',
    explanation: 'Siempre suman 180°.',
    sources: [{ libro: 'Libro', pagina: 45 }],
  }],
})

const cards = (): FlashcardsContent => ({
  version: 1,
  topic: 'Fracciones',
  cards: [{ front: '¿Qué es una fracción propia?', back: 'Su numerador es menor que su denominador.', sources: [] }],
})

const plan = (): StudyPlanContent => ({
  version: 1,
  goal: 'Dominar triángulos',
  days: [
    { day: 1, date: '2026-11-09', tasks: [{ text: 'Lee la sección', done: false, link: { type: 'textbook_section', subject: 'Saberes', id: 'toc-1', title: 'Triángulos' } }] },
    { day: 2, date: null, tasks: [{ text: 'Prepara la tarea', done: true, link: { type: 'student_work', kind: 'assignment', id: 'a-1', title: 'Tarea 1', dueAt: 1_800_000_000 } }] },
  ],
})

describe('parseStudyContent', () => {
  test('accepts each kind and keeps only known fields', () => {
    expect(parseStudyContent('practice_quiz', { ...quiz(), extra: 1 })).toEqual(quiz())
    expect(parseStudyContent('flashcards', cards())).toEqual(cards())
    expect(parseStudyContent('study_plan', plan())).toEqual(plan())
    const withSecret = quiz() as any
    withSecret.questions[0].respuesta = 'filtrada'
    expect((parseStudyContent('practice_quiz', withSecret) as any).questions[0].respuesta).toBeUndefined()
  })

  test('rewrites the answer to the exact option text', () => {
    const content = quiz()
    content.questions[0]!.answer = '  180°  '
    expect(parseStudyContent('practice_quiz', content)?.questions[0]?.answer).toBe('180°')
  })

  test('rejects malformed practice quizzes', () => {
    const cases: Array<(q: any) => void> = [
      q => { q.questions[0].answer = '360°' },
      q => { q.questions[0].options = ['180°', '180° '] },
      q => { q.questions[0].options = ['180°'] },
      q => { q.questions[0].question = '   ' },
      q => { q.questions = [] },
      q => { q.questions = Array.from({ length: 16 }, () => quiz().questions[0]) },
      q => { q.questions[0].sources = [{ pagina: 'cuarenta' }] },
      q => { q.version = 2 },
    ]
    for (const mutate of cases) {
      const content = quiz()
      mutate(content)
      expect(parseStudyContent('practice_quiz', content)).toBeNull()
    }
  })

  test('rejects malformed flashcards', () => {
    expect(parseStudyContent('flashcards', { ...cards(), cards: [{ front: '', back: 'x', sources: [] }] })).toBeNull()
    expect(parseStudyContent('flashcards', { ...cards(), cards: [{ front: 'x', sources: [] }] })).toBeNull()
    expect(parseStudyContent('flashcards', { ...cards(), cards: Array.from({ length: 31 }, () => cards().cards[0]) })).toBeNull()
  })

  test('rejects malformed study plans', () => {
    const cases: Array<(p: any) => void> = [
      p => { p.days[1].day = 3 },
      p => { p.days[0].date = '2026-02-30' },
      p => { p.days[0].tasks[0].done = 'no' },
      p => { p.days[0].tasks = [] },
      p => { p.days[0].tasks[0].link = { type: 'url', id: 'x', title: 'x' } },
      p => { p.days[0].tasks[0].link.id = '../../admin' },
      p => { p.days[1].tasks[0].link.kind = 'exam' },
      p => { p.goal = '' },
    ]
    for (const mutate of cases) {
      const content = plan()
      mutate(content)
      expect(parseStudyContent('study_plan', content)).toBeNull()
    }
  })

  test('content is checked against the kind it claims', () => {
    expect(parseStudyContent('flashcards', quiz())).toBeNull()
    expect(parseStudyContent('study_plan', cards())).toBeNull()
    expect(parseStudyContent('bogus' as any, quiz())).toBeNull()
  })
})

describe('links and sizes', () => {
  test('links become student routes, never stored URLs', () => {
    expect(studyLinkPath({ type: 'textbook_section', subject: 'Saberes y Pensamiento Científico', id: 'toc-1', title: 'x' }))
      .toBe('/estudiante/materias/Saberes%20y%20Pensamiento%20Cient%C3%ADfico/seccion/toc-1')
    expect(studyLinkPath({ type: 'student_work', kind: 'quiz', id: 'q-1', title: 'x', dueAt: null })).toBe('/estudiante/trabajo/quiz/q-1')
    expect(studyLinkPath({ type: 'student_work', kind: 'assignment', id: 'a-1', title: 'x', dueAt: null })).toBe('/estudiante/trabajo/tarea/a-1')
    expect(parseStudyLink({ type: 'student_work', kind: 'quiz', id: 'q-1', title: 'x', dueAt: -5 })).toBeNull()
  })

  test('size counts questions, cards or days', () => {
    expect(studySize('practice_quiz', quiz())).toBe(1)
    expect(studySize('flashcards', cards())).toBe(1)
    expect(studySize('study_plan', plan())).toBe(2)
  })
})

describe('scoreStudyAttempt', () => {
  test('scores practice answers like quizzes and keeps them', () => {
    const item = { kind: 'practice_quiz' as const, content: quiz() }
    expect(scoreStudyAttempt(item, { answers: [' 180° '] })).toEqual({ score: 1, total: 1, answers: [' 180° '] })
    expect(scoreStudyAttempt(item, { answers: [null] })).toEqual({ score: 0, total: 1, answers: [null] })
    expect(scoreStudyAttempt(item, { answers: [] })).toBeNull()
    expect(scoreStudyAttempt(item, { answers: [5] })).toBeNull()
  })

  test('counts known flashcards and rejects bad indexes', () => {
    const item = { kind: 'flashcards' as const, content: cards() }
    expect(scoreStudyAttempt(item, { known: [0] })).toEqual({ score: 1, total: 1, known: [0] })
    expect(scoreStudyAttempt(item, { known: [1] })).toBeNull()
    expect(scoreStudyAttempt(item, { known: [0, 0] })).toBeNull()
  })

  test('study plans have no attempts', () => {
    expect(scoreStudyAttempt({ kind: 'study_plan', content: plan() }, {})).toBeNull()
  })
})

describe('openWorkGuard', () => {
  const open: OpenWorkItem[] = [{
    kind: 'quiz', id: 'q', title: 'Cuestionario', subject: 'Saberes', instructions: '',
    questions: [
      { position: 0, text: '¿Cuál es la suma de los ángulos interiores de un triángulo?', options: [] },
      { position: 1, text: 'Un triángulo tiene ángulos de 47° y 83°. ¿Cuánto mide el tercero?', options: [] },
    ],
  }]
  const guard = openWorkGuard(open)

  test('catches the same question and the same exercise with its numbers', () => {
    expect(guard.reproduces('¿Cuál es la suma de los ángulos interiores de un triángulo?')).toBe(true)
    expect(guard.reproduces('¿Cuánto suman los ángulos interiores de cualquier triángulo?')).toBe(true)
    expect(guard.reproduces('¿Cuánto mide el ángulo faltante si un triángulo tiene ángulos de 47° y 83°?')).toBe(true)
  })

  test('lets through practice on the same topic that is not the same question', () => {
    expect(guard.reproduces('¿Cuánto mide cada ángulo de un triángulo equilátero?')).toBe(false)
    expect(guard.reproduces('¿Cuánto mide el ángulo faltante si un triángulo tiene ángulos de 25° y 115°?')).toBe(false)
    expect(openWorkGuard([]).reproduces('¿Cuál es la suma de los ángulos interiores de un triángulo?')).toBe(false)
  })
})
