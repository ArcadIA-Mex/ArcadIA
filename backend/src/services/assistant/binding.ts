import { namesSubject, normalize, words } from '../subjectNames'
import { libraryTopicsFrom, type LibraryTopic } from '../sourceLibrary'
import type { AssistantIntent, AssistantQuestionType, Clarification, EditMode, EditableRef, ResolvedAction, ResolverOutput } from '@shared/assistant/contract'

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
  /** The teacher's "Allow academic sources" switch. Absent counts as on, the teacher default. */
  allowExternal?: boolean
  /** The source library topics the resolver named for an answer (one, at most two). */
  libraryTopics?: LibraryTopic[]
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
  /** Already published: an edit makes a new draft copy and leaves the published one as is. */
  published?: boolean
}

export interface BindingContext {
  language: 'es' | 'en'
  classes: Array<{ ref: string; id: string; label: string }>
  selectedClassId: string | null
  /** The teacher's message, to see which classes it names. */
  message?: string
  /** Files attached to the message, already checked against the teacher. */
  files?: Array<{ ref: string; id: string; filename: string }>
  resources?: ResourceHandle[]
  /** False when the teacher turned "Allow academic sources" off. */
  allowExternal?: boolean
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

/** "2° de secundaria · A · Lenguajes" → 2 and a. "8° B · Matemáticas" → 8 and b. */
function gradeAndGroup(label: string): { grade: string; group: string } | null {
  const parts = label.split('·').map(part => part.trim())
  const grade = /^(\d{1,2})°/.exec(parts[0] ?? '')?.[1]
  const group = parts.length >= 3 ? parts[1] : /\s([A-Z])$/.exec(parts[0] ?? '')?.[1]
  return grade && group && /^[A-Z]$/.test(group) ? { grade, group: group.toLowerCase() } : null
}

/**
 * The classes a message names, by subject (or a usual word for it) and by grade and group.
 * Only what the teacher wrote counts: the model's own pick of a class is not evidence.
 */
export function mentionedClasses<T extends { label: string }>(message: string, classes: T[]): T[] {
  const text = ` ${words(message)} `
  const bySubject = classes.filter(cls => namesSubject(message, cls.label.split('·').pop() ?? ''))
  const byGroup = classes.filter(cls => {
    const gg = gradeAndGroup(cls.label)
    return !!gg && new RegExp(` ${gg.grade} ?° ?(de [a-z]+ )?(grupo )?${gg.group} | ${gg.grade}${gg.group} `).test(text)
  })
  if (bySubject.length && byGroup.length) return bySubject.filter(cls => byGroup.includes(cls))
  return bySubject.length ? bySubject : byGroup
}

const OTHER_CLASS = /\b(otra clase|otro grupo|other class)\b/

/** "Hazlo de 45 minutos", "cámbialo a fracciones", "make it shorter": a change to something already made. */
const EDIT_PHRASE = /\b(hazlo|hazla|cambialo|cambiala|ponlo|ponla|dejalo|dejala|acortalo|acortala|alargalo|alargala|agregale|anadele|quitale|make it|change it)\b/
/** Which existing resource a create intent would duplicate. */
const SAME_KIND: Partial<Record<AssistantIntent, (r: EditableRef) => boolean>> = {
  create_lesson_plan: r => r.type === 'lesson_plan',
  create_quiz: r => r.type === 'assessment_draft' && (r.kind === 'cuestionario' || r.kind === 'examen'),
  create_assignment: r => r.type === 'assessment_draft' && (r.kind === 'tarea' || r.kind === 'asignacion'),
}

/**
 * The real model answered "Hazlo de 45 minutos", right after making a lesson plan, with a second
 * plan. When the message is an edit phrase and this chat made exactly one thing of that kind,
 * the create becomes an edit of that thing, keeping what the model read from the message.
 */
function asFollowUpEdit(action: ResolvedAction, ctx: BindingContext): ResolvedAction {
  const sameKind = SAME_KIND[action.intent]
  if (!sameKind || !EDIT_PHRASE.test(normalize(ctx.message ?? ''))) return action
  const made = (ctx.resources ?? []).filter(r => r.fromThisChat && sameKind(r.resource))
  if (made.length !== 1) return action
  return {
    ...action,
    intent: 'edit_resource',
    resourceRef: made[0]!.ref,
    editMode: /\b(agregale|anadele)\b/.test(normalize(ctx.message ?? '')) && action.questionCount ? 'add_questions' : 'rewrite',
    instructions: action.instructions ?? ctx.message ?? null,
  }
}

/**
 * Deterministic rules applied after the model: map handles to ids, fill in the selected
 * class, and ask one short question when something required is missing. The model can't
 * skip these, and a handle it invented counts as missing.
 *
 * Which class: one the message names, else the class selected in the chat, else the only
 * class. The model's own pick only counts for "mi otra clase", because it guesses: asked for
 * "ángulos de polígonos" with no class selected, it chose De lo Humano y lo Comunitario.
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
  const mentioned = mentionedClasses(ctx.message ?? '', ctx.classes)
  const otherClass = OTHER_CLASS.test(normalize(ctx.message ?? ''))
  const actions: BoundAction[] = []
  for (const resolved of output.actions) {
    const action = asFollowUpEdit(resolved, ctx)
    const named = action.classRef ? byRef.get(action.classRef.toUpperCase()) ?? null : null
    const unknownHandle = !!action.classRef && !named
    const fallback = selected ?? (ctx.classes.length === 1 ? ctx.classes[0]! : null)
    const cls = unknownHandle || OWN_CLASS.has(action.intent) ? null
      : mentioned.length === 1 ? mentioned[0]!
      // Several named classes: the selected one if it's among them, otherwise ask between them.
      : mentioned.length > 1 ? (selected && mentioned.includes(selected) ? selected : null)
      : otherClass && named && named.id !== selected?.id ? named
      : fallback

    // Files: the ones the model named, or every attached file when it named none it was offered.
    const picked = action.fileRefs.map(ref => fileByRef.get(ref.toUpperCase())).filter(file => !!file)
    const chosen = !USES_FILES.has(action.intent) ? [] : picked.length ? picked : files

    if (NEEDS_CLASS.has(action.intent)) {
      if (!cls) {
        const options = mentioned.length > 1 ? mentioned : ctx.classes
        return { kind: 'clarify', clarification: { code: 'class_required', question: copy.class, options: options.slice(0, 4).map(c => c.label) } }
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
      ...(action.intent === 'answer' ? { allowExternal: ctx.allowExternal !== false, libraryTopics: libraryTopicsFrom(action.topics) } : {}),
    })
  }
  return { kind: 'actions', actions }
}
