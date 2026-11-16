import { describe, expect, test } from 'bun:test'
import { parseResolverOutput, resourcePath } from '@shared/assistant/contract'
import { bindActions, type ResourceHandle } from '../../src/services/assistant/binding'

const action = (extra: Record<string, unknown> = {}) => ({ intent: 'create_quiz', classRef: 'C1', topic: 'Fracciones', instructions: null, questionCount: 5, questionTypes: [], ...extra })
const classes = [{ ref: 'C1', id: 'class-a', label: '7° A · Matemáticas' }, { ref: 'C2', id: 'class-b', label: '8° B · Matemáticas' }]

describe('parseResolverOutput', () => {
  test('accepts actions and normalizes optional fields', () => {
    expect(parseResolverOutput({ kind: 'actions', actions: [action({ topic: '  Fracciones ', instructions: '' })] })).toEqual({
      kind: 'actions', actions: [{
        intent: 'create_quiz', classRef: 'C1', topic: 'Fracciones', instructions: null, questionCount: 5, questionTypes: [],
        // Fields a reply from before files and edits doesn't have get their empty values.
        resourceRef: null, fileRefs: [], editMode: null, minutes: null, date: null, topics: [],
      }],
    })
  })

  test('rejects anything outside the contract', () => {
    for (const output of [
      null, 'texto', { kind: 'publish' },
      { kind: 'actions', actions: [] },
      { kind: 'actions', actions: [action({ intent: 'publish' })] },
      { kind: 'actions', actions: [action({ intent: 'delete_assignment' })] },
      { kind: 'actions', actions: [action({ questionTypes: ['essay'] })] },
      { kind: 'actions', actions: [action({ questionCount: 2.5 })] },
      { kind: 'actions', actions: [action(), action(), action(), action()] },
      { kind: 'clarify', clarification: { question: '', options: [] } },
      { kind: 'clarify', clarification: { question: '¿?', options: ['a', 'b', 'c', 'd', 'e'] } },
    ]) expect(parseResolverOutput(output)).toBeNull()
  })

  test('caps the question count', () => {
    const parsed = parseResolverOutput({ kind: 'actions', actions: [action({ questionCount: 500 })] })
    expect(parsed?.kind === 'actions' && parsed.actions[0]!.questionCount).toBe(20)
  })
})

describe('bindActions', () => {
  const parsed = (extra: Record<string, unknown> = {}) => parseResolverOutput({ kind: 'actions', actions: [action(extra)] })!

  test('maps handles to ids from the server list', () => {
    expect(bindActions(parsed({ classRef: 'c2' }), { language: 'es', classes, selectedClassId: 'class-a', message: 'Hazlo para mi otra clase' })).toMatchObject({
      kind: 'actions', actions: [{ classId: 'class-b', classLabel: '8° B · Matemáticas' }],
    })
  })

  test('uses the selected class, or the only class, when none is named', () => {
    expect(bindActions(parsed({ classRef: null }), { language: 'es', classes, selectedClassId: 'class-b' })).toMatchObject({ actions: [{ classId: 'class-b' }] })
    expect(bindActions(parsed({ classRef: null }), { language: 'es', classes: classes.slice(0, 1), selectedClassId: null })).toMatchObject({ actions: [{ classId: 'class-a' }] })
  })

  test('asks for the class or the topic when they are missing', () => {
    expect(bindActions(parsed({ classRef: null }), { language: 'en', classes, selectedClassId: null })).toEqual({
      kind: 'clarify', clarification: { code: 'class_required', question: 'Which class is it for?', options: ['7° A · Matemáticas', '8° B · Matemáticas'] },
    })
    expect(bindActions(parsed({ classRef: 'C7' }), { language: 'es', classes, selectedClassId: 'class-a' })).toMatchObject({ clarification: { code: 'class_required' } })
    expect(bindActions(parsed({ topic: null }), { language: 'es', classes, selectedClassId: 'class-a' })).toMatchObject({ clarification: { code: 'topic_required' } })
  })

  describe('follow-up edits', () => {
    const plan = { ref: 'R1', resource: { type: 'lesson_plan' as const, id: 'plan-1' }, title: 'Efecto invernadero', fromThisChat: true }
    const quiz = { ref: 'R2', resource: { type: 'assessment_draft' as const, kind: 'cuestionario' as const, id: 'quiz-1' }, title: 'Ecuaciones', fromThisChat: true }
    const bind = (message: string, extra: Record<string, unknown>, resources: ResourceHandle[] = [plan]) =>
      bindActions(parsed(extra), { language: 'es', classes, selectedClassId: 'class-a', message, resources })

    test('"Hazlo de 45 minutos" right after a lesson plan edits it instead of making another', () => {
      // The real model answered it with create_lesson_plan.
      expect(bind('Hazlo de 45 minutos', { intent: 'create_lesson_plan', minutes: 45, topic: 'efecto invernadero' })).toMatchObject({
        kind: 'actions', actions: [{ intent: 'edit_resource', resource: plan.resource, editMode: 'rewrite', minutes: 45 }],
      })
    })

    test('"Agrégale 3 preguntas" right after a quiz adds questions to it', () => {
      expect(bind('Agrégale 3 preguntas más difíciles', { intent: 'create_quiz', questionCount: 3 }, [quiz])).toMatchObject({
        actions: [{ intent: 'edit_resource', resource: quiz.resource, editMode: 'add_questions', questionCount: 3 }],
      })
    })

    test('a new request, or more than one candidate, still creates', () => {
      expect(bind('Haz otro plan de clase sobre energía térmica', { intent: 'create_lesson_plan', topic: 'energía térmica' })).toMatchObject({ actions: [{ intent: 'create_lesson_plan' }] })
      const second = { ...plan, ref: 'R3', resource: { type: 'lesson_plan' as const, id: 'plan-2' } }
      expect(bind('Hazlo de 45 minutos', { intent: 'create_lesson_plan', minutes: 45 }, [plan, second])).toMatchObject({ actions: [{ intent: 'create_lesson_plan' }] })
      // A quiz in the chat doesn't make a lesson plan request an edit.
      expect(bind('Hazlo de 45 minutos', { intent: 'create_lesson_plan', minutes: 45 }, [quiz])).toMatchObject({ actions: [{ intent: 'create_lesson_plan' }] })
    })
  })

  describe('which class', () => {
    const secundaria = [
      { ref: 'C1', id: 'saberes', label: '2° de secundaria · A · Saberes y Pensamiento Científico' },
      { ref: 'C2', id: 'lenguajes', label: '2° de secundaria · A · Lenguajes' },
      { ref: 'C3', id: 'etica', label: '2° de secundaria · A · Ética, Naturaleza y Sociedades' },
      { ref: 'C4', id: 'humano', label: '2° de secundaria · A · De lo Humano y lo Comunitario' },
      { ref: 'C5', id: 'saberes-3b', label: '3° de secundaria · B · Saberes y Pensamiento Científico' },
    ]
    const bind = (message: string, classRef: string | null, selectedClassId: string | null = null) =>
      bindActions(parsed({ classRef }), { language: 'es', classes: secundaria, selectedClassId, message })

    test('does not trust the model to pick a class the message never names', () => {
      // The staging bug: no class selected, and the model sent a geometry quiz to De lo Humano.
      expect(bind('Haz un cuestionario de 5 preguntas sobre los ángulos interiores de los polígonos', 'C4')).toEqual({
        kind: 'clarify', clarification: { code: 'class_required', question: '¿Para qué clase?', options: secundaria.slice(0, 4).map(c => c.label) },
      })
      // With a class selected, the selection wins over the model's pick.
      expect(bind('Haz un cuestionario sobre ecuaciones', 'C4', 'saberes')).toMatchObject({ actions: [{ classId: 'saberes' }] })
    })

    test('uses a class the message names, by subject, usual word or grade and group', () => {
      expect(bind('Una tarea para Lenguajes sobre el cuento', 'C1', 'saberes')).toMatchObject({ actions: [{ classId: 'lenguajes' }] })
      expect(bind('cuestionario de física sobre fuerzas para 3° B', null)).toMatchObject({ actions: [{ classId: 'saberes-3b' }] })
      expect(bind('quiz de historia de México', null)).toMatchObject({ actions: [{ classId: 'etica' }] })
      expect(bind('una actividad de educación física', null)).toMatchObject({ actions: [{ classId: 'humano' }] })
      expect(bind('Plan de clase para ciencias sociales', null)).toMatchObject({ actions: [{ classId: 'etica' }] })
    })

    test('topic words that are also in a subject name do not pick that class', () => {
      expect(bind('Cuestionario sobre la naturaleza de la luz', 'C3')).toMatchObject({ clarification: { code: 'class_required' } })
      expect(bind('Tarea sobre el cuerpo humano', 'C4', 'saberes')).toMatchObject({ actions: [{ classId: 'saberes' }] })
    })

    test('asks between the classes the message names when it names several', () => {
      expect(bind('Haz un cuestionario de matemáticas', 'C1')).toEqual({
        kind: 'clarify', clarification: { code: 'class_required', question: '¿Para qué clase?', options: [secundaria[0]!.label, secundaria[4]!.label] },
      })
      expect(bind('Un cuestionario para 2° A', 'C1', 'lenguajes')).toMatchObject({ actions: [{ classId: 'lenguajes' }] })
    })
  })

  test('answers do not need a class', () => {
    expect(bindActions(parsed({ intent: 'answer', classRef: null, topic: null }), { language: 'es', classes, selectedClassId: null })).toMatchObject({
      kind: 'actions', actions: [{ intent: 'answer', classId: null }],
    })
  })
})

test('resourcePath opens drafts in the right wizard at review', () => {
  expect(resourcePath({ type: 'assessment_draft', kind: 'tarea', id: 'd 1' })).toBe('/docente/tareas/nueva?draft=d%201&from=assistant')
  expect(resourcePath({ type: 'assessment_draft', kind: 'examen', id: 'd2' })).toBe('/docente/quizzes/nuevo?draft=d2&from=assistant')
  expect(resourcePath({ type: 'wizard', kind: 'asignacion' })).toBe('/docente/tareas/nueva?type=upload&from=assistant')
})

describe('topics in the resolver reply', () => {
  test('are kept as strings, at most four, and a reply without them gets none', () => {
    const parsed = parseResolverOutput({ kind: 'actions', actions: [action({ intent: 'answer', topics: ['science', 7, 'health', 'a', 'b', 'c'] })] })
    expect(parsed?.kind === 'actions' && parsed.actions[0]!.topics).toEqual(['science', 'health', 'a', 'b'])
    const without = parseResolverOutput({ kind: 'actions', actions: [action({ intent: 'answer' })] })
    expect(without?.kind === 'actions' && without.actions[0]!.topics).toEqual([])
  })
})
