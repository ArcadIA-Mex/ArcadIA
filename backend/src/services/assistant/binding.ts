import type { AssistantIntent, AssistantQuestionType, Clarification, ResolverOutput } from '@shared/assistant/contract'

/** An action with real ids. Built only from server-side lists, never from ids the model wrote. */
export interface BoundAction {
  intent: AssistantIntent
  classId: string | null
  classLabel: string | null
  topic: string | null
  instructions: string | null
  questionCount: number | null
  questionTypes: AssistantQuestionType[]
}

export type Binding =
  | { kind: 'actions'; actions: BoundAction[] }
  | { kind: 'clarify'; clarification: Clarification }

export interface BindingContext {
  language: 'es' | 'en'
  classes: Array<{ ref: string; id: string; label: string }>
  selectedClassId: string | null
}

/** Intents that build something for one class, so they can't run without knowing which. */
const NEEDS_CLASS = new Set<AssistantIntent>(['create_assignment', 'create_quiz'])

const COPY = {
  es: {
    class: '¿Para qué clase?',
    topic: '¿Sobre qué tema?',
  },
  en: {
    class: 'Which class is it for?',
    topic: 'What topic should it cover?',
  },
} as const

/**
 * Deterministic rules applied after the model: map handles to ids, fill in the selected
 * class, and ask one short question when something required is missing. The model can't
 * skip these, and a handle it invented counts as missing.
 */
export function bindActions(output: ResolverOutput, ctx: BindingContext): Binding {
  if (output.kind === 'clarify') return output
  const copy = COPY[ctx.language]
  const byRef = new Map(ctx.classes.map(cls => [cls.ref.toUpperCase(), cls]))
  const selected = ctx.classes.find(cls => cls.id === ctx.selectedClassId) ?? null
  const actions: BoundAction[] = []
  for (const action of output.actions) {
    const named = action.classRef ? byRef.get(action.classRef.toUpperCase()) ?? null : null
    const unknownHandle = !!action.classRef && !named
    const cls = unknownHandle ? null : named ?? selected ?? (ctx.classes.length === 1 ? ctx.classes[0]! : null)
    if (NEEDS_CLASS.has(action.intent)) {
      if (!cls) {
        return { kind: 'clarify', clarification: { code: 'class_required', question: copy.class, options: ctx.classes.slice(0, 4).map(c => c.label) } }
      }
      if (!action.topic && !action.instructions) {
        return { kind: 'clarify', clarification: { code: 'topic_required', question: copy.topic, options: [] } }
      }
    }
    actions.push({
      intent: action.intent,
      classId: cls?.id ?? null,
      classLabel: cls?.label ?? null,
      topic: action.topic,
      instructions: action.instructions,
      questionCount: action.questionCount,
      questionTypes: action.questionTypes,
    })
  }
  return { kind: 'actions', actions }
}
