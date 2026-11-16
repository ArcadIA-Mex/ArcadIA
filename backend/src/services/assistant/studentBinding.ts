import type { StudyKind } from '@shared/study/studyContract'
import type { LibraryTopic } from '../sourceLibrary'
import { log } from '../../utils/logger'
import { normalizeText } from '../queryExpander'
import type { AnswerStyle, StudentClarification, StudentIntent, StudentResolverOutput, StudyEditMode } from '@shared/assistant/studentContract'

/** A student action with real ids, built only from server-side lists. */
export interface StudentBoundAction {
  intent: StudentIntent
  subject: string | null
  /** The textbook section to use: the chat's section when the student named no other topic. */
  sectionId: string | null
  sectionTitle: string | null
  topic: string | null
  instructions: string | null
  style: AnswerStyle | null
  work: { kind: 'quiz' | 'assignment'; id: string; title: string } | null
  item: { kind: StudyKind; id: string; title: string } | null
  editMode: StudyEditMode | null
  count: number | null
  /**
   * Decided by the server before the model ran, never by the model: hints only, because the
   * message matched open work (or the scope check called it homework).
   */
  hint: boolean
  /** The open work the message matched, for the hint prompt. */
  workIds: string[]
  /** The scope check's call: a standalone school question that needs no textbook. */
  generalEducation: boolean
  /** The student's "Allow academic sources" switch. Absent on actions stored before it: allowed. */
  allowExternal?: boolean
  /** The source library topics the scope check named (one, at most two), kept for retries. Empty: general sites only. */
  libraryTopics?: LibraryTopic[]
  /** The student's attachments an answer reads. Bound actions stored before attachments have none. */
  fileIds?: string[]
  fileNames?: string[]
}

export type StudentBinding =
  | { kind: 'actions'; actions: StudentBoundAction[] }
  | { kind: 'clarify'; clarification: StudentClarification }

export interface StudentBindingContext {
  language: 'es' | 'en'
  subjects: Array<{ ref: string; subject: string }>
  selectedSubject: string | null
  section: { id: string; title: string; subject: string } | null
  work: Array<{ ref: string; kind: 'quiz' | 'assignment'; id: string; title: string }>
  /** The work the chat was opened from (`work:<id>`), if it is the student's. */
  contextWork: { kind: 'quiz' | 'assignment'; id: string; title: string } | null
  items: Array<{ ref: string; kind: StudyKind; id: string; title: string; fromThisChat: boolean }>
  hint: boolean
  workIds: string[]
  generalEducation: boolean
  /** False when the student turned "Allow academic sources" off. */
  allowExternal?: boolean
  /** The scope check's library topics for the question. */
  libraryTopics?: LibraryTopic[]
  /** Attachments of the message, already checked against the student. */
  files?: Array<{ id: string; filename: string }>
  /** The student's message, for `asksToOpen`. Absent: open actions are kept as the resolver gave them. */
  message?: string
}

const CREATE: Partial<Record<StudentIntent, StudyKind>> = {
  create_practice_quiz: 'practice_quiz',
  create_flashcards: 'flashcards',
  create_study_plan: 'study_plan',
}
export const studyKindFor = (intent: StudentIntent) => CREATE[intent] ?? null

export const OPEN_INTENTS: ReadonlySet<StudentIntent> = new Set<StudentIntent>(['open_work', 'open_section', 'open_study_item'])

/**
 * Wording that asks to open, see or find something, in Spanish or English, accents optional.
 * Matched as whole words, so "abre" counts but "abrelatas" doesn't.
 */
const OPEN_WORDS = [
  '[aá]br(?:e|ir|o|an|elo|ela|elos|elas|eme|emelo|emela|irlo|irla|irlos|irlas)', '(?<!que )ver(?:lo|la|los|las)?', 'mu[eé]str\\p{L}*', 'mostr\\p{L}*', 'll[eé]v\\p{L}*', 'ir a', 'd[oó]nde',
  'b[uú]sc\\p{L}*', 'encuentr\\p{L}*', 'encontr\\p{L}*', 'ens[eé][ñn]\\p{L}*',
  'open\\p{L}*', 'show\\p{L}*', 'see', 'view', 'take me', 'go to', 'find', 'where', 'pull up', 'bring up',
]
const ASKS_TO_OPEN = new RegExp(`(?<![\\p{L}\\p{N}])(?:${OPEN_WORDS.join('|')})(?![\\p{L}\\p{N}])`, 'iu')

/** Words too generic to identify one piece of work ("abre mi tarea"). */
const GENERIC_WORK_WORDS = new Set(['tarea', 'tareas', 'cuestionario', 'cuestionarios', 'ensayo', 'examen', 'trabajo', 'proyecto', 'tarjetas', 'plan', 'estudio', 'assignment', 'quiz', 'essay', 'exam', 'homework', 'project', 'flashcards'])

/**
 * Everyday words of four or more letters (accents removed) that name nothing: "para" matched
 * "Ejercicios para el examen" and lifted the refusal of "¿Dónde puedo comprar alcohol para la fiesta?".
 * The open words themselves ("dónde", "muéstrame", "find") are here too, since every such message has one.
 */
const COMMON_WORDS = new Set([
  // Spanish
  'para', 'sobre', 'como', 'donde', 'cuando', 'cual', 'cuales', 'quien', 'quienes', 'porque', 'pero', 'aunque', 'entonces',
  'este', 'esta', 'esto', 'estos', 'estas', 'esos', 'esas', 'aquel', 'aquella', 'aquello', 'aqui', 'alli', 'ahora', 'luego',
  'ella', 'ellos', 'ellas', 'usted', 'ustedes', 'nosotros', 'nuestro', 'nuestra', 'tuyo', 'tuya', 'suyo', 'suya', 'mios', 'mias',
  'algun', 'alguna', 'alguno', 'algunos', 'algunas', 'ningun', 'ninguna', 'ninguno', 'cada', 'tanto', 'tanta', 'menos', 'hola', 'decir', 'saber', 'sabes',
  'todo', 'toda', 'todos', 'todas', 'otro', 'otra', 'otros', 'otras', 'mismo', 'misma', 'algo', 'nada', 'mucho', 'mucha', 'muchos', 'muchas', 'poco', 'poca',
  'entre', 'desde', 'hasta', 'hacia', 'contra', 'segun', 'durante', 'tambien', 'solo', 'bien', 'mejor', 'favor', 'porfa', 'gracias',
  'tiene', 'tengo', 'tienes', 'tener', 'hacer', 'hace', 'haces', 'puedo', 'puede', 'puedes', 'poder', 'quiero', 'quieres', 'necesito', 'debo', 'debe',
  'estar', 'estoy', 'estan', 'eres', 'somos', 'unos', 'unas', 'dame', 'dime', 'ayuda', 'ayudame', 'cosa', 'cosas', 'tema', 'temas', 'clase', 'libro',
  'primera', 'primer', 'primero', 'segunda', 'segundo', 'ultima', 'ultimo', 'nuevo', 'nueva',
  'abre', 'abrir', 'abreme', 'abrelo', 'abrela', 'muestra', 'muestrame', 'mostrar', 'busca', 'buscar', 'buscame', 'encuentra', 'encontrar', 'lleva', 'llevame', 'ensena', 'ensename',
  // English
  'with', 'from', 'about', 'what', 'this', 'that', 'these', 'those', 'there', 'their', 'then', 'than', 'them', 'they', 'have', 'would', 'could', 'should',
  'where', 'when', 'which', 'your', 'mine', 'into', 'onto', 'some', 'help', 'please', 'want', 'need', 'like', 'just', 'also', 'more', 'most', 'very', 'only',
  'does', 'will', 'been', 'were', 'show', 'open', 'find', 'view', 'pull', 'bring', 'take', 'first', 'last',
])

/**
 * True when the message names one of these titles: a distinctive word of four or more letters
 * (ignoring accents) that also appears in the title, like "Nash" in "abre mi ensayo de Nash".
 */
export function namesOneOf(message: string, titles: string[]): boolean {
  const words = (text: string) => normalizeText(text).split(' ').filter(w => w.length >= 4 && !GENERIC_WORK_WORDS.has(w) && !COMMON_WORDS.has(w))
  const asked = new Set(words(message))
  return asked.size > 0 && titles.some(title => words(title).some(w => asked.has(w)))
}

/** True when the message asks to open, see or find something, the only time an "open" action is wanted. */
export function asksToOpen(message: string): boolean {
  return ASKS_TO_OPEN.test(message)
}

/**
 * The resolver sometimes adds an "open" action nobody asked for. The real model answered
 * "tell me about community health risks…" with an answer plus open_work for the student's newest
 * assignment. Unless the message asks to open something, open actions are dropped, and when
 * nothing else is left the request becomes an answer.
 */
function withoutUnaskedOpens(actions: Extract<StudentResolverOutput, { kind: 'actions' }>['actions'], message: string | undefined) {
  if (message === undefined || asksToOpen(message) || !actions.some(a => OPEN_INTENTS.has(a.intent))) return actions
  const kept = actions.filter(a => !OPEN_INTENTS.has(a.intent))
  // Intents only, never the message.
  log.info('student_assistant.open_dropped', { intents: actions.filter(a => OPEN_INTENTS.has(a.intent)).map(a => a.intent), becameAnswer: kept.length === 0 })
  if (kept.length) return kept
  const first = actions[0]!
  return [{ ...first, intent: 'answer' as const, workRef: null, itemRef: null, editMode: null, count: null, style: first.style ?? 'explain' }]
}

const COPY = {
  es: { subject: '¿De qué materia?', topic: '¿Sobre qué tema?', item: '¿Cuál quieres?', work: '¿Qué tarea o cuestionario?', section: '¿Qué sección del libro?' },
  en: { subject: 'Which subject?', topic: 'What topic?', item: 'Which one?', work: 'Which assignment or quiz?', section: 'Which textbook section?' },
} as const

/**
 * Deterministic rules after the model: map handles to ids, fill in the chat's subject and
 * section, and ask one short question when something required is missing. A handle the
 * model invented counts as missing. Hint mode is copied from the server's own decision.
 */
export function bindStudentActions(output: StudentResolverOutput, ctx: StudentBindingContext): StudentBinding {
  if (output.kind === 'clarify') return output
  const copy = COPY[ctx.language]
  const subjectByRef = new Map(ctx.subjects.map(s => [s.ref.toUpperCase(), s.subject]))
  const workByRef = new Map(ctx.work.map(w => [w.ref.toUpperCase(), w]))
  const itemByRef = new Map(ctx.items.map(i => [i.ref.toUpperCase(), i]))
  const clarify = (code: StudentClarification['code'], question: string, options: string[] = []): StudentBinding =>
    ({ kind: 'clarify', clarification: { code, question, options: options.slice(0, 4) } })

  const actions: StudentBoundAction[] = []
  for (const resolved of withoutUnaskedOpens(output.actions, ctx.message)) {
    // On the page of their own work, "¿Me ayudas con la primera pregunta?" is a request for help:
    // the real model sometimes calls it open_work, which would only link back to the page they're on.
    const sameWork = ctx.contextWork && resolved.intent === 'open_work' &&
      (!resolved.workRef || workByRef.get(resolved.workRef.toUpperCase())?.id === ctx.contextWork.id)
    const action = sameWork ? { ...resolved, intent: 'answer' as const, workRef: null, style: resolved.style ?? 'explain' } : resolved
    const named = action.subjectRef ? subjectByRef.get(action.subjectRef.toUpperCase()) ?? null : null
    if (action.subjectRef && !named) return clarify('subject_required', copy.subject, ctx.subjects.map(s => s.subject))
    const subject = named ?? ctx.selectedSubject ?? ctx.section?.subject ?? (ctx.subjects.length === 1 ? ctx.subjects[0]!.subject : null)
    // The chat's section applies when the student named no other topic and the subject agrees.
    const section = !action.topic && ctx.section && (!subject || ctx.section.subject === subject) ? ctx.section : null

    let work: StudentBoundAction['work'] = null
    let item: StudentBoundAction['item'] = null
    const kind = studyKindFor(action.intent)
    if (kind) {
      if (!subject) return clarify('subject_required', copy.subject, ctx.subjects.map(s => s.subject))
      if (!action.topic && !section) return clarify('topic_required', copy.topic)
    }
    if (action.intent === 'edit_study_item' || action.intent === 'open_study_item') {
      if (action.itemRef) {
        const found = itemByRef.get(action.itemRef.toUpperCase())
        if (!found) return clarify('item_required', copy.item, ctx.items.map(i => i.title))
        item = { kind: found.kind, id: found.id, title: found.title }
      } else if (action.intent === 'edit_study_item') {
        const fromChat = ctx.items.filter(i => i.fromThisChat)
        if (fromChat.length !== 1) return clarify('item_required', copy.item, (fromChat.length ? fromChat : ctx.items).map(i => i.title))
        item = { kind: fromChat[0]!.kind, id: fromChat[0]!.id, title: fromChat[0]!.title }
      } else if (!action.topic) {
        return clarify('item_required', copy.item, ctx.items.map(i => i.title))
      }
    }
    if (action.intent === 'open_work') {
      if (action.workRef) {
        const found = workByRef.get(action.workRef.toUpperCase())
        if (!found) return clarify('work_required', copy.work, ctx.work.map(w => w.title))
        work = { kind: found.kind, id: found.id, title: found.title }
      } else if (!action.topic) {
        if (!ctx.contextWork) return clarify('work_required', copy.work, ctx.work.map(w => w.title))
        work = ctx.contextWork
      }
    }
    if (action.intent === 'open_section' && !action.topic && !section) return clarify('section_required', copy.section)

    actions.push({
      intent: action.intent,
      subject,
      sectionId: section?.id ?? null,
      sectionTitle: section?.title ?? null,
      topic: action.topic,
      instructions: action.instructions,
      style: action.intent === 'answer' ? action.style ?? 'explain' : null,
      work,
      item,
      editMode: action.intent === 'edit_study_item' ? action.editMode ?? 'rewrite' : null,
      count: action.count,
      hint: ctx.hint,
      workIds: ctx.workIds,
      generalEducation: ctx.generalEducation,
      allowExternal: ctx.allowExternal !== false,
      libraryTopics: ctx.libraryTopics ?? [],
      // Only an answer reads the attachments; study tools are made from the textbook.
      fileIds: action.intent === 'answer' ? (ctx.files ?? []).map(f => f.id) : [],
      fileNames: action.intent === 'answer' ? (ctx.files ?? []).map(f => f.filename) : [],
    })
  }
  return { kind: 'actions', actions }
}
