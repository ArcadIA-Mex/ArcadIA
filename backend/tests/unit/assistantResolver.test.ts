import { describe, expect, test } from 'bun:test'
import { parseResolverOutput, resourcePath } from '@shared/assistant/contract'
import { bindActions } from '../../src/services/assistant/binding'

const action = (extra: Record<string, unknown> = {}) => ({ intent: 'create_quiz', classRef: 'C1', topic: 'Fracciones', instructions: null, questionCount: 5, questionTypes: [], ...extra })
const classes = [{ ref: 'C1', id: 'class-a', label: '7° A · Matemáticas' }, { ref: 'C2', id: 'class-b', label: '8° B · Matemáticas' }]

describe('parseResolverOutput', () => {
  test('accepts actions and normalizes optional fields', () => {
    expect(parseResolverOutput({ kind: 'actions', actions: [action({ topic: '  Fracciones ', instructions: '' })] })).toEqual({
      kind: 'actions', actions: [{
        intent: 'create_quiz', classRef: 'C1', topic: 'Fracciones', instructions: null, questionCount: 5, questionTypes: [],
        // Fields a reply from before files and edits doesn't have get their empty values.
        resourceRef: null, fileRefs: [], editMode: null, minutes: null, date: null,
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
    expect(bindActions(parsed({ classRef: 'c2' }), { language: 'es', classes, selectedClassId: 'class-a' })).toMatchObject({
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
    expect(bindActions(parsed({ topic: null }), { language: 'es', classes, selectedClassId: null })).toMatchObject({ clarification: { code: 'topic_required' } })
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
