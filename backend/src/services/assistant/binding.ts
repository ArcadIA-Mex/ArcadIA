import type { AssistantIntent, AssistantQuestionType, Clarification, EditMode, EditableRef, ResolverOutput } from '@shared/assistant/contract'

/** An action with real ids. Built only from server-side lists, never from ids the model wrote. */
export interface BoundAction {
  intent: AssistantIntent
  classId: string | null
  classLabel: string | null
  topic: string | null
  instructions: string | null
  questionCount: number | null
  questionTypes: AssistantQuestionType[]
  /** The teacher's own files to use as the source. Actions stored before files existed have none. */
  fileIds?: string[]
  fileNames?: string[]
  /** The existing draft or lesson plan an edit or an open is about. */
  resource?: EditableRef | null
  resourceTitle?: string | null
  editMode?: EditMode | null
  minutes?: number | null
  lessonDate?: string | null
}

export type Binding =
  | { kind: 'actions'; actions: BoundAction[] }
  | { kind: 'clarify'; clarification: Clarification }

/** A draft or lesson plan the resolver saw as R1, R2… */
export interface ResourceHandle {
  ref: string
  resource: EditableRef
  title: string
  fromThisChat: boolean
}

export interface BindingContext {
  language: 'es' | 'en'
  classes: Array<{ ref: string; id: string; label: string }>
  selectedClassId: string | null
  /** Files attached to the message, already checked against the teacher. */
  files?: Array<{ ref: string; id: string; filename: string }>
  resources?: ResourceHandle[]
}

/** Intents that build something for one class, so they can't run without knowing which. */
const NEEDS_CLASS = new Set<AssistantIntent>(['create_assignment', 'create_quiz', 'create_lesson_plan'])
/** Intents about an existing resource: its own class applies, not the one selected in chat. */
const OWN_CLASS = new Set<AssistantIntent>(['edit_resource', 'open_resource'])
/** Intents that read the attached files. */
const USES_FILES = new Set<AssistantIntent>(['answer', 'create_assignment', 'create_quiz', 'create_lesson_plan', 'edit_resource'])

const COPY = {
  es: {
    class: '¿Para qué clase?',
    topic: '¿Sobre qué tema?',
    editWhich: '¿Cuál quieres cambiar?',
    editWhat: '¿Qué cambio quieres hacer?',
    openWhich: '¿Qué quieres abrir?',
  },
  en: {
    class: 'Which class is it for?',
    topic: 'What topic should it cover?',
    editWhich: 'Which one do you want to change?',
    editWhat: 'What would you like to change?',
    openWhich: 'What would you like to open?',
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
  const files = ctx.files ?? []
  const fileByRef = new Map(files.map(file => [file.ref.toUpperCase(), file]))
  const resources = ctx.resources ?? []
  const resourceByRef = new Map(resources.map(resource => [resource.ref.toUpperCase(), resource]))
  const titles = (list: ResourceHandle[]) => list.slice(0, 4).map(r => r.title)
  const actions: BoundAction[] = []
  for (const action of output.actions) {
    const named = action.classRef ? byRef.get(action.classRef.toUpperCase()) ?? null : null
    const unknownHandle = !!action.classRef && !named
    const cls = unknownHandle || OWN_CLASS.has(action.intent) ? null : named ?? selected ?? (ctx.classes.length === 1 ? ctx.classes[0]! : null)

    // Files: the ones the model named, or every attached file when it named none it was offered.
    const picked = action.fileRefs.map(ref => fileByRef.get(ref.toUpperCase())).filter(file => !!file)
    const chosen = !USES_FILES.has(action.intent) ? [] : picked.length ? picked : files

    if (NEEDS_CLASS.has(action.intent)) {
      if (!cls) {
        return { kind: 'clarify', clarification: { code: 'class_required', question: copy.class, options: ctx.classes.slice(0, 4).map(c => c.label) } }
      }
      // A file is enough of a source: the topic can come from it.
      if (!action.topic && !action.instructions && chosen.length === 0) {
        return { kind: 'clarify', clarification: { code: 'topic_required', question: copy.topic, options: [] } }
      }
    }

    let resource: ResourceHandle | null = null
    if (action.intent === 'edit_resource' || action.intent === 'open_resource') {
      const which = action.intent === 'edit_resource' ? copy.editWhich : copy.openWhich
      if (action.resourceRef) {
        resource = resourceByRef.get(action.resourceRef.toUpperCase()) ?? null
        // A handle the server never offered: ask instead of guessing.
        if (!resource) return { kind: 'clarify', clarification: { code: 'resource_required', question: which, options: titles(resources) } }
      } else if (action.intent === 'edit_resource') {
        // "Agrégale cinco preguntas" right after creating one thing means that thing.
        const fromChat = resources.filter(r => r.fromThisChat)
        if (fromChat.length !== 1) return { kind: 'clarify', clarification: { code: 'resource_required', question: which, options: titles(fromChat.length ? fromChat : resources) } }
        resource = fromChat[0]!
      } else if (!action.topic) {
        return { kind: 'clarify', clarification: { code: 'resource_required', question: which, options: titles(resources) } }
      }
      if (action.intent === 'edit_resource' && !action.instructions && !action.topic && !action.questionCount && action.editMode !== 'add_questions' && chosen.length === 0) {
        return { kind: 'clarify', clarification: { code: 'change_required', question: copy.editWhat, options: [] } }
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
      fileIds: chosen.map(file => file.id),
      fileNames: chosen.map(file => file.filename),
      resource: resource?.resource ?? null,
      resourceTitle: resource?.title ?? null,
      editMode: action.intent === 'edit_resource' ? action.editMode ?? 'rewrite' : null,
      // An edit can change a lesson plan's length too.
      minutes: action.intent === 'create_lesson_plan' || action.intent === 'edit_resource' ? action.minutes : null,
      lessonDate: action.intent === 'create_lesson_plan' ? action.date : null,
    })
  }
  return { kind: 'actions', actions }
}
