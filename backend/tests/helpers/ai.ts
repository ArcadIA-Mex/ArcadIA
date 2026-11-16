/**
 * Canned AI responses.
 *
 * Installed through `setAIHandler`, which every `callAI` consults before the
 * network path — so tests never depend on a key and never make a request.
 */
import { CONFIDENCE_RULE, CONFIDENCE_RULE_EN } from '../../src/services/agents/shared'
import { WEB_ANSWER_MARKER } from '../../src/services/sourcedAnswer'
import { setAIHandler, type AICallOptions, type AIResult } from '../../src/services/openai'
import { HINT_PROMPT_MARKER } from '../../src/services/assistant/hints'
import { RESOLVER_MARKER } from '../../src/services/assistant/resolver'
import { STUDENT_RESOLVER_MARKER } from '../../src/services/assistant/studentResolver'
import { LESSON_PLAN_MARKER } from '../../src/services/lessonPlanGeneration'
import { FLASHCARDS_MARKER, STUDY_PLAN_MARKER } from '../../src/services/studyItems'

function ok(text: string): AIResult {
  return { text, tokensUsed: 42, fromCache: false }
}

/** Seven pipe-delimited MCQ lines about triangles — matches the seeded chunk. */
export const QUIZ_LINES = [
  '¿Cuánto mide el ángulo faltante si un triángulo tiene ángulos de 47° y 83°?|30°|50°|70°|90°|50°|La suma de los ángulos interiores es 180°. 180 − 47 − 83 = 50°.',
  '¿Cuánto mide el tercer ángulo de un triángulo con ángulos de 60° y 70°?|40°|50°|60°|70°|50°|180 − 60 − 70 = 50°.',
  '¿Cuál es la suma de los ángulos interiores de un triángulo?|90°|180°|270°|360°|180°|Los ángulos interiores de un triángulo suman 180°.',
  '¿Cuánto mide cada ángulo de un triángulo equilátero?|45°|60°|75°|90°|60°|180 ÷ 3 = 60°.',
  '¿Cuánto mide el ángulo faltante si un triángulo tiene ángulos de 25° y 115°?|30°|40°|50°|60°|40°|180 − 25 − 115 = 40°.',
  '¿Cuánto mide el segundo ángulo agudo de un triángulo rectángulo si uno mide 35°?|45°|55°|65°|75°|55°|90 − 35 = 55°.',
  '¿Cuánto mide el ángulo faltante de un triángulo con ángulos de 90° y 30°?|50°|60°|70°|80°|60°|180 − 90 − 30 = 60°.',
].join('\n')

/** Every question cites a real handle, as the grounded generator requires. */
export const ASSIGNMENT_JSON = JSON.stringify({
  assignmentType: 'qa',
  title: 'Tarea de triángulos',
  instructions: 'Resuelve los siguientes problemas mostrando tu procedimiento.',
  suggestedMaxScore: 20,
  questions: [
    { text: 'Calcula el ángulo faltante de un triángulo con ángulos de 47° y 83°.', points: 10, fuentes: ['F1'] },
    { text: 'Determina si un triángulo con lados 3, 4 y 8 puede existir.', points: 10, fuentes: ['F1'] },
  ],
})

/**
 * A "2 MCQ + 1 open" response — the exact mix a teacher asked for in the bug
 * report where every question came back as an open essay prompt regardless.
 */
export const ASSIGNMENT_JSON_MIXED_TYPES = JSON.stringify({
  assignmentType: 'qa',
  title: 'Tarea de triángulos',
  instructions: 'Responde las siguientes preguntas.',
  suggestedMaxScore: 30,
  questions: [
    {
      type: 'mcq',
      text: '¿Cuánto mide el ángulo faltante si un triángulo tiene ángulos de 47° y 83°?',
      options: ['30°', '50°', '70°', '90°'],
      answer: '50°',
      points: 10,
      fuentes: ['F1'],
    },
    {
      type: 'mcq',
      text: '¿Cuánto suman los ángulos interiores de cualquier triángulo?',
      options: ['90°', '180°', '270°', '360°'],
      answer: '180°',
      points: 10,
      fuentes: ['F1'],
    },
    {
      type: 'open',
      text: 'Explica por qué la desigualdad del triángulo determina si tres lados pueden formar un triángulo.',
      points: 10,
      fuentes: ['F1'],
    },
  ],
})

/**
 * A "Comprensión lectora" response — no discrete questions, the student
 * answers in one free-text box. Reproduces the bug where this used to come
 * back as assignmentType 'qa' with mcq questions instead.
 */
export const ASSIGNMENT_JSON_COMPREHENSION = JSON.stringify({
  assignmentType: 'comprehension',
  title: 'Comprensión lectora: Construcción de triángulos',
  instructions:
    'Lee el fragmento del libro sobre la construcción de triángulos y escribe, en tus propias palabras, ' +
    'un resumen de las condiciones necesarias para construir un triángulo. Justifica tu respuesta citando el texto.',
  suggestedMaxScore: 100,
  questions: [],
})

/**
 * The correct response to "4 preguntas MCQ, comprensión lectora" — an
 * explicit question count/type always wins over the word "comprensión",
 * so this is "qa" with 4 mcq questions, not "comprehension" with zero.
 */
export const ASSIGNMENT_JSON_MCQ_PRIORITY = JSON.stringify({
  assignmentType: 'qa',
  title: 'Comprensión lectora: triángulos',
  instructions: 'Selecciona la respuesta correcta para cada pregunta.',
  suggestedMaxScore: 40,
  questions: [1, 2, 3, 4].map((n) => ({
    type: 'mcq',
    text: `Pregunta de comprensión ${n} sobre triángulos.`,
    options: ['30°', '50°', '70°', '90°'],
    answer: '50°',
    points: 10,
    fuentes: ['F1'],
  })),
})

/** One question cites a handle that was never offered — must be dropped. */
export const ASSIGNMENT_JSON_BAD_SOURCE = JSON.stringify({
  assignmentType: 'qa',
  title: 'Tarea',
  instructions: 'Resuelve.',
  suggestedMaxScore: 20,
  questions: [
    { text: 'Calcula el ángulo faltante si los otros miden 47° y 83°.', points: 10, fuentes: ['F1'] },
    { text: 'Pregunta inventada sin respaldo del libro.', points: 10, fuentes: ['F99'] },
    { text: 'Otra pregunta sin fuente alguna.', points: 10 },
  ],
})

/** A 50 minute lesson plan in which every section cites the seeded triangles chunk. */
export const LESSON_PLAN_JSON = JSON.stringify({
  titulo: 'Ángulos interiores del triángulo',
  objetivo: 'Calcular el ángulo faltante de un triángulo usando que sus ángulos interiores suman 180 grados.',
  inicio: { minutos: 10, actividades: ['Pregunta al grupo qué saben de los ángulos de un triángulo.'], fuentes: ['F1'] },
  desarrollo: {
    minutos: 30,
    actividades: ['Explica con el libro por qué los ángulos interiores suman 180 grados.', 'En parejas, calculan el ángulo faltante en tres triángulos.'],
    fuentes: ['F1'],
  },
  cierre: { minutos: 10, actividades: ['Cada alumno resuelve un triángulo en su cuaderno y lo comparte.'], fuentes: ['F1'] },
  materiales: ['Libro de texto', 'Transportador'],
  evaluacion: 'Pregunta de salida: un triángulo tiene ángulos de 47 y 83 grados, ¿cuánto mide el tercero?',
})

/** Four flashcards citing the seeded chunk, for Mi estudio. */
export const FLASHCARDS_JSON = JSON.stringify({
  titulo: 'Ángulos del triángulo',
  tarjetas: [
    { frente: '¿Qué es un triángulo rectángulo?', reverso: 'El que tiene un ángulo de 90 grados.', fuentes: ['F1'] },
    { frente: '¿Qué dice la desigualdad del triángulo?', reverso: 'La suma de dos lados es mayor que el tercero.', fuentes: ['F1'] },
    { frente: '¿Cómo se calcula el ángulo faltante?', reverso: 'Se restan los ángulos conocidos de 180 grados.', fuentes: ['F1'] },
    { frente: '¿Cuántos ángulos interiores tiene un triángulo?', reverso: 'Tres.', fuentes: ['F1'] },
  ],
})

/** A two-day plan that links the first section handle. */
export const STUDY_PLAN_JSON = JSON.stringify({
  titulo: 'Repaso de triángulos',
  meta: 'Resolver problemas de ángulos',
  dias: [{ dia: 1, tareas: [{ texto: 'Lee la sección', ref: 'S1' }] }, { dia: 2, tareas: [{ texto: 'Repasa con tarjetas', ref: null }] }],
})

export const GRADING_JSON = JSON.stringify({
  score: 17,
  feedback: 'Buen procedimiento. Revisa la justificación de la desigualdad del triángulo.',
})

/**
 * A stand-in for the assistant's resolver: a lesson plan for "plan de clase", a quiz for
 * "cuestionario", a tarea for "tarea", otherwise an answer, always for the selected class.
 * Enough for end-to-end flows.
 */
export function defaultResolverReply(userMessage: string): string {
  const { message, selectedClass } = JSON.parse(userMessage) as { message: string; selectedClass: string | null }
  const text = message.toLowerCase()
  const intent = /plan de clase|planeaci|lesson plan/.test(text) ? 'create_lesson_plan'
    : /cuestionario|quiz/.test(text) ? 'create_quiz' : /tarea|assignment/.test(text) ? 'create_assignment' : 'answer'
  const topic = /tri[aá]ngulo/.test(text) ? 'Triángulos y ángulos' : message.slice(0, 100)
  return JSON.stringify({ kind: 'actions', actions: [{ intent, classRef: selectedClass, topic, instructions: null, questionCount: intent === 'create_quiz' ? 3 : null, questionTypes: [] }] })
}

/** A stand-in for the student resolver: study tools by keyword, otherwise an explanation. */
export function defaultStudentResolverReply(userMessage: string): string {
  const { message } = JSON.parse(userMessage) as { message: string }
  const text = message.toLowerCase()
  const intent = /tarjetas|flashcards/.test(text) ? 'create_flashcards'
    : /cuestionario de pr[aá]ctica|practicar/.test(text) ? 'create_practice_quiz'
      : /plan de estudio/.test(text) ? 'create_study_plan' : 'answer'
  const topic = /tri[aá]ngulo/.test(text) ? 'Triángulos y ángulos' : /fracci/.test(text) ? 'Fracciones' : null
  return JSON.stringify({ kind: 'actions', clarification: null, actions: [{
    intent, subjectRef: null, topic, instructions: null, style: intent === 'answer' ? 'explain' : null, workRef: null, itemRef: null, editMode: null, count: null,
  }] })
}

/** The default reply for a prompt, by its shape, so tests can override one kind of call and keep the rest. */
export function defaultReply(opts: AICallOptions): string {
  const p = opts.systemPrompt
  if (p.includes(RESOLVER_MARKER)) return defaultResolverReply(opts.userMessage)
  if (p.includes(STUDENT_RESOLVER_MARKER)) return defaultStudentResolverReply(opts.userMessage)
  if (p.includes('curriculum scope classifier')) return JSON.stringify({allowed: !opts.userMessage.includes('blockchain'),subject:'Saberes y Pensamiento Científico'})
  if (p.includes('tareas ancladas') || p.includes('structured school assignments')) return ASSIGNMENT_JSON
  if (p.includes(LESSON_PLAN_MARKER)) return LESSON_PLAN_JSON
  if (p.includes(FLASHCARDS_MARKER)) return FLASHCARDS_JSON
  if (p.includes(STUDY_PLAN_MARKER)) return STUDY_PLAN_JSON
  if (p.includes('rúbrica') || p.includes('califica')) return GRADING_JSON
  if (p.includes('generador de exámenes') || p.includes('multiple-choice quizzes')) return QUIZ_LINES
  return withConfidence(opts, 'Respuesta de prueba.')
}

/**
 * A textbook answer asked for a confidence line (the student answer flow) gets a grounded one,
 * as a real answer from passages would, so the flow stops at the textbook unless a test says otherwise.
 */
export function withConfidence(opts: AICallOptions, text: string, confidence = 90): string {
  const english = opts.systemPrompt.includes(CONFIDENCE_RULE_EN)
  if (!english && !opts.systemPrompt.includes(CONFIDENCE_RULE)) return text
  // Student agents put the passages in the system prompt, the teacher answer in the message.
  const quote = passageQuote(`${opts.systemPrompt}\n${opts.userMessage}`)
  const [quoteLabel, confidenceLabel] = english ? ['QUOTE', 'CONFIDENCE'] : ['CITA', 'CONFIANZA']
  return `${text}${quote ? `\n${quoteLabel}: ${quote}` : ''}\n${confidenceLabel}: ${confidence}`
}

/**
 * The first words of the first passage in an answer prompt, as a well-behaved model quotes them.
 * Null when the prompt has no passage text (nothing to quote).
 */
export function passageQuote(systemPrompt: string): string | null {
  const start = ['EXTRACTOS DEL LIBRO:', '\nTEXT:\n', 'CONTEXTO DEL LIBRO:', 'TEXTBOOK CONTEXT:'].map(m => systemPrompt.indexOf(m)).find(i => i >= 0)
  if (start === undefined) return null
  const line = systemPrompt.slice(start).split('\n').slice(1)
    .find(l => l.trim() && !l.startsWith('[') && !l.startsWith('---') && l.trim().split(/\s+/).length >= 5)
  return line ? line.trim().split(/\s+/).slice(0, 10).join(' ') : null
}

/** A page in the source library (khanacademy.org is listed under math, science and technology). */
export const LIBRARY_PAGE = 'https://es.khanacademy.org/math/algebra/ecuaciones'
/** A page outside the source library. */
export const OPEN_WEB_PAGE = 'https://example.org/apuntes/ecuaciones'

/**
 * A web search answer (the student answer flow's library and open-web tiers): the JSON the
 * prompt asks for, plus the cited page, which real responses carry as `url_citation` annotations.
 * Null for any other prompt.
 */
export function webReply(opts: AICallOptions, answer: string, cite: { url?: string | null; confidence?: number } = {}): AIResult | null {
  if (!opts.systemPrompt.includes(WEB_ANSWER_MARKER)) return null
  const url = cite.url === undefined ? LIBRARY_PAGE : cite.url
  return {
    text: JSON.stringify({ answer, confidence: cite.confidence ?? 80 }),
    tokensUsed: 3,
    fromCache: false,
    citations: url ? [{ url, title: 'Página de prueba' }] : [],
  }
}

/** Route by prompt shape so one handler serves every endpoint under test. */
export function installDefaultAI(): void {
  setAIHandler(async (opts: AICallOptions) => webReply(opts, 'Respuesta de prueba.') ?? ok(defaultReply(opts)))
}

/** Always fails — exercises the grading-failure path. */
export function installFailingAI(message = 'upstream unavailable'): void {
  setAIHandler(async () => {
    throw new Error(message)
  })
}

/** Returns a fixed string regardless of prompt. */
export function installFixedAI(text: string): void {
  setAIHandler(async () => ok(text))
}

/** Records every call so tests can assert on the prompt that was sent. */
export function installRecordingAI(text: string): AICallOptions[] {
  const calls: AICallOptions[] = []
  setAIHandler(async (opts) => {
    calls.push(opts)
    return ok(text)
  })
  return calls
}

/**
 * Returns `texts[0]` on the first call, `texts[1]` on the second, etc. —
 * repeats the last entry once exhausted. Exercises retry paths where the
 * first AI response must differ from a later one (e.g. an empty first pass
 * that a retry recovers).
 */
export function installSequencedAI(texts: string[]): AICallOptions[] {
  const calls: AICallOptions[] = []
  setAIHandler(async (opts) => {
    const text = texts[Math.min(calls.length, texts.length - 1)]
    calls.push(opts)
    return ok(text)
  })
  return calls
}

/**
 * The student chat in three parts: the scope classifier gets `scope` as JSON,
 * the hint prompt gets `hints` in order (repeating the last), and any other
 * prompt gets `answer`. Records every call, so tests can check what the model saw.
 */
export function installStudentChatAI(opts: { scope: Record<string, unknown>; hints?: string[]; answer?: string }): AICallOptions[] {
  const calls: AICallOptions[] = []
  const hints = opts.hints ?? ['Pista de prueba.']
  let hintCalls = 0
  setAIHandler(async (call) => {
    calls.push(call)
    if (call.systemPrompt.includes('curriculum scope classifier')) return ok(JSON.stringify(opts.scope))
    if (call.systemPrompt.includes(HINT_PROMPT_MARKER)) return ok(hints[Math.min(hintCalls++, hints.length - 1)])
    const answer = opts.answer ?? 'Respuesta de prueba.'
    return webReply(call, answer) ?? ok(withConfidence(call, answer))
  })
  return calls
}
