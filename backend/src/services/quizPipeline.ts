/**
 * Quiz generation pipeline — parsing, validation and filtering.
 *
 * Extracted verbatim from the teacher quiz route (routes/teacher/quizzes.ts) so these functions can be unit
 * tested. They are pure: no DB, no network, no request context.
 */
import { normalizeText } from './queryExpander'
import type { RagChunk } from './rag'

/** Parse pipe-delimited MCQ lines from AI; fixes "PREGUNTA 1" shifted into opciones. */
export function parseQuizLines(raw: string) {
  const results: Array<{
    pregunta: string
    opciones: string[]
    respuesta: string
    explicacion: string
  }> = []

  for (const line of raw.split('\n')) {
    if (!line.includes('|')) continue
    const parts = line.split('|').map((p) => p.trim()).filter((p) => p.length > 0)
    if (parts.length < 6) continue

    const first = parts[0]
    const labelOnly = /^(pregunta|question)\s*\d*[.:)]*$/i.test(first) || /^\d+[.:)]?$/.test(first)

    let pregunta: string
    let opciones: string[]
    let respuesta: string
    let explicacion: string

    if (labelOnly && parts.length >= 7) {
      pregunta = parts[1]
      opciones = parts.slice(2, 6)
      respuesta = parts[6] ?? ''
      explicacion = parts.slice(7).join(' | ') || ''
    } else {
      pregunta = first.replace(/^(?:pregunta|question)\s*\d+[.:)\s]*/i, '').trim() || first
      opciones = parts.slice(1, 5)
      respuesta = parts[5] ?? ''
      explicacion = parts.slice(6).join(' | ') || ''
    }

    opciones = opciones
      .map((o) => o.replace(/^[A-Da-d][.)]\s*/, '').trim())
      .filter((o) => o.length > 0)

    // Drop options that repeat the question text
    const qNorm = pregunta.toLowerCase()
    opciones = opciones.filter((o) => {
      const oNorm = o.toLowerCase()
      if (oNorm === qNorm) return false
      if (oNorm.length > 10 && (qNorm.includes(oNorm) || oNorm.includes(qNorm))) return false
      return true
    })

    const letter = respuesta.replace(/^[A-Da-d][.)]\s*/, '').trim()
    if (/^[A-D]$/i.test(letter)) {
      const idx = letter.toUpperCase().charCodeAt(0) - 65
      if (opciones[idx]) respuesta = opciones[idx]
    } else if (/^[A-D]$/i.test(respuesta.trim())) {
      const idx = respuesta.trim().toUpperCase().charCodeAt(0) - 65
      if (opciones[idx]) respuesta = opciones[idx]
    }

    // A question with fewer than four real options is malformed — drop it.
    // Padding used to invent literal "Opción C"/"Opción D" strings that passed
    // every downstream check and reached students as answer choices. The caller
    // over-asks (askFor = numQ + 3) precisely so losses here are absorbed.
    if (opciones.length < 4) continue
    opciones = opciones.slice(0, 4)

    if (!respuesta && opciones[0]) respuesta = opciones[0]
    if (pregunta.length > 5 && opciones.every((o) => o.length > 0)) {
      results.push({ pregunta, opciones, respuesta, explicacion })
    }
  }
  return results
}

export function isTopicAsQuestion(pregunta: string, topic: string): boolean {
  const p = normalizeText(pregunta)
  const t = normalizeText(topic)
  if (!p || !t) return false
  if (p === t) return true
  if (p.length <= t.length + 3 && (p.includes(t) || t.includes(p))) return true
  const topicWords = t.split(' ').filter((w) => w.length > 3)
  if (topicWords.length > 0 && topicWords.every((w) => p.includes(w)) && !/[?]/.test(pregunta) && p.split(' ').length <= topicWords.length + 1) {
    return true
  }
  return false
}

export type QuizLang = 'es' | 'en'

export function looksLikeRealQuestion(pregunta: string, lang: QuizLang): boolean {
  const t = pregunta.trim()
  if (t.length < 12) return false
  if (/^(pregunta|question)\s*\d/i.test(t)) return false
  if (/[¿?]/.test(t)) return true
  if (lang === 'en') {
    if (/^(what|which|who|whom|whose|how|why|when|where|according|does|do|did|is|are|was|were|can|could|should|would|true or false|in the textbook)/i.test(t)) {
      return true
    }
    return t.split(/\s+/).length >= 5
  }
  if (/^(qué|que|cuál|cual|cómo|como|por qué|por que|quién|quien|en qué|para qué|cuánto|cuanto|dónde|donde|cuándo|cuando|verdadero|falso|según|de acuerdo)/i.test(t)) {
    return true
  }
  return t.split(/\s+/).length >= 6
}

// Subjects requiring numerical/operational exercises rather than definitional questions.
// Tested on normalizeText() output so accents never block a match.
const EXACT_SCIENCE_SUBJECT_RE = /matem|fisic|quimic|estadist|probabilidad|calculo/
// Topics that are inherently mathematical/scientific (fractions, angles, geometry, etc.)
// catches these regardless of how the subject is named (e.g. "Saberes y Pensamiento Científico")
//
// Every alternative MUST be written unaccented: this is tested against
// normalizeText() output, which strips accents. The pattern previously carried
// `número|área|ángulo|fórmula`, none of which could ever match — so "Área de
// triángulos" under "Saberes y Pensamiento Científico" was not treated as exact
// science and skipped numeric-exercise enforcement entirely.
const EXACT_SCIENCE_TOPIC_RE = /fracci|numero|calculo|geometr|perimetro|area|angulo|ecuaci|formula|operaci|potenci|raiz|logaritm|trigon|integral|derivad/

/**
 * `unitFlag` is the ingested `toc_items.is_exact_science` value for whichever
 * unit(s) matched the teacher's topic — set at ingest time per book unit, so
 * it catches topics like "El teorema de Pitágoras" or "Congruencia de
 * triángulos" that are unambiguously math but share no keyword with either
 * regex below (a real gap: these produced only descriptive questions under
 * "Saberes y Pensamiento Científico" until this was wired in). Pass it
 * whenever the caller already resolved a matching TOC row; the regexes below
 * remain the fallback for callers that haven't (or the TOC has no flag set).
 */
export function isExactScience(subject: string, topic?: string, unitFlag?: boolean): boolean {
  if (unitFlag) return true
  const subjectMatch = EXACT_SCIENCE_SUBJECT_RE.test(normalizeText(subject))
  const topicMatch = topic ? EXACT_SCIENCE_TOPIC_RE.test(normalizeText(topic)) : false
  return subjectMatch || topicMatch
}

// Definitional openings that are never acceptable for exact-science MCQs
// Catches: "Qué es", "De qué manera", "Para qué", "Cómo se", "Qué se debe", etc.
const DESCRIPTIVE_OPEN_ES = /^(qué es |que es |qué son |que son |cuál es la definición|cual es la definicion|describe |explica |menciona |cuáles son las caract|cuales son las caract|en qué consiste|en que consiste|qué diferencia|que diferencia|de qué manera|para qué |cómo se |como se |qué se debe|que se debe)/i
const DESCRIPTIVE_OPEN_EN = /^(what is |what are |describe |explain |which of the following describes|mention |define |how is |how to |why is |why do )/i
const OPERATIONAL_VERB_ES = /\b(calcula|resuelve|encuentra|determina|halla|simplifica|evalúa|evalua|obtén|obten|expresa|convierte|factoriza|despeja)\b/i
const OPERATIONAL_VERB_EN = /\b(calculate|compute|solve|find|determine|simplify|evaluate|convert|factor|expand|derive)\b/i

/**
 * For exact-science subjects, validates that a generated question is operational
 * (contains real numeric data and asks for a computation) rather than descriptive
 * (asks for a definition, explanation, or conceptual comparison).
 *
 * Stage 1: reject definitional openings.
 * Stage 2: accept if any digit appears in question + options (numeric exercise).
 * Stage 3: accept if the stem contains an operational verb (Calcula, Solve, …).
 * Stage 4: reject — no numbers, no operational verb, not a computation exercise.
 */
export function looksLikeNumericalQuestion(pregunta: string, opciones: string[], lang: QuizLang): boolean {
  const pLower = pregunta.toLowerCase()
  if (lang === 'es' && DESCRIPTIVE_OPEN_ES.test(pLower)) return false
  if (lang === 'en' && DESCRIPTIVE_OPEN_EN.test(pLower)) return false
  if (/\d/.test([pregunta, ...opciones].join(' '))) return true
  if (lang === 'es' && OPERATIONAL_VERB_ES.test(pLower)) return true
  if (lang === 'en' && OPERATIONAL_VERB_EN.test(pLower)) return true
  return false
}

// Single-digit direct arithmetic (addition/multiplication tables) that is primary-school content.
// Pattern: digit op digit with no secondary-school indicator anywhere in the question.
const TRIVIAL_ARITHMETIC_RE = /\b[1-9]\s*[+\-×xX*÷]\s*[1-9]\b/

/**
 * Returns true when a question is nothing more than an elementary arithmetic drill
 * (e.g. "7+5", "9×6") with no secondary-school complexity.
 *
 * Passes (not trivial) when any of these are present:
 * - A two-digit number in the question (implies ≥10, beyond multiplication tables)
 * - Fraction notation (a/b) — fraction arithmetic is secondary-school content
 * - Measurement units (°, cm, km, kg) — geometry/physics context
 *
 * The check is intentionally narrow: it only blocks the specific reported pattern
 * of single-digit operands with one arithmetic operator and nothing else.
 */
export function isTooSimpleForSecondarySchool(pregunta: string, opciones: string[]): boolean {
  if (!TRIVIAL_ARITHMETIC_RE.test(pregunta)) return false
  if (/\b\d{2,}\b/.test(pregunta)) return false          // two-digit numbers → not trivial
  if (/\d\s*\/\s*\d/.test(pregunta)) return false         // fraction → not trivial
  if (/°|cm\b|km\b|mm\b|kg\b|\bml\b/i.test(pregunta)) return false  // units → not trivial
  return true
}

export function buildQuizSystemPrompt(
  numQ: number,
  topic: string,
  subject: string,
  grade: number,
  context: string,
  lang: QuizLang,
  unitIsExactScience?: boolean,
  /** The context is the teacher's own files (fenced as <material>), not the textbook. */
  material = false,
): string {
  const exactScience = isExactScience(subject, topic, unitIsExactScience)

  if (lang === 'en') {
    const exactScienceBlock = exactScience ? `
EXACT SCIENCES — OPERATIONAL EXERCISES REQUIRED:
- FORBIDDEN question types: "What is…?", "Describe…", "Explain…", "What is the difference between…?"
- REQUIRED: every question must contain specific numeric values and ask the student to calculate or solve.
- SECONDARY SCHOOL LEVEL REQUIRED: NEVER generate elementary arithmetic drills (e.g. 7+5, 9×6, 3×4). All exercises must require secondary-school knowledge: algebra, fractions, geometry, ratios, multi-step reasoning, or numbers greater than 20.
- Use verbs: Calculate, Solve, Find, Determine, Compute, Simplify.
- All four options must be NUMBERS or MATHEMATICAL EXPRESSIONS — never text definitions.
- Every question must present a DIFFERENT exercise with distinct numeric data (no repeated arithmetic).
- For expressions beyond plain numbers (fractions, powers, roots), wrap them in single dollar signs: $3^4 \times 3^2$ — NEVER use \( \) or \[ \], which the app cannot render.
- Valid example: If a triangle has angles of 47° and 83°, what is the missing angle?|30°|50°|70°|90°|50°|Interior angles sum to 180°. 180 − 47 − 83 = 50°.
` : ''

    return `You create multiple-choice quizzes for Mexican secondary school (grades 6-8).
SUBJECT LOCK: ${subject} — every question MUST be about this subject only. Do NOT generate questions about any other subject, even if other topics appear in the source text.
${exactScienceBlock}
${material ? `The SOURCE below is the teacher's own material.` : 'The SOURCE below is in Spanish from the official textbook.'} Generate exactly ${numQ} questions in ENGLISH only.

RULES:
- Use ONLY facts from the ${material ? 'SOURCE (translate faithfully if needed' : 'Spanish SOURCE (translate faithfully'}; do not invent).
- Every question must be directly about ${subject}. Reject any question that belongs to a different subject area.
- The topic "${topic}" is a hint only — NEVER use the topic alone as the question text.
- Each question must be a complete English interrogative sentence ending with ?
- One line per question, fields separated by |
- Column 1: question text in English
- Columns 2-5: four distinct English options
- Column 6: exact text of the correct option (copied from columns 2-5)
- Column 7: brief explanation citing the ${material ? 'material' : 'book'}${exactScience ? ' (include the calculation steps)' : ''}

${exactScience
  ? 'Valid example line:\nIf a triangle has angles of 47° and 83°, what is the third angle?|30°|50°|70°|90°|50°|Interior angles sum to 180°. 180 − 47 − 83 = 50°.'
  : 'Valid example line:\nWhat is reading comprehension according to the textbook?|Only reading aloud|Memorizing without understanding|Interpreting ideas using prior knowledge|Ignoring context|Interpreting ideas using prior knowledge|The textbook defines it as interpreting the text using ideas from the text and the reader.'}

Format: question|optionA|optionB|optionC|optionD|correct_answer|explanation

${material ? 'TEACHER MATERIAL' : 'SPANISH TEXTBOOK SOURCE'} (${subject}, grade ${grade}):
${context}`
  }

  const exactScienceBlockEs = exactScience ? `
CIENCIAS EXACTAS — EJERCICIOS OPERACIONALES OBLIGATORIOS:
- PROHIBIDO: "¿Qué es…?", "Describe…", "Explica…", "¿Cuál es la diferencia entre…?"
- OBLIGATORIO: cada pregunta debe contener valores numéricos concretos y pedir un cálculo o resolución.
- NIVEL SECUNDARIA OBLIGATORIO: NUNCA generes ejercicios de aritmética elemental de primaria (ej. 7+5, 9×6, 3×4). Todos los problemas deben requerir conocimiento de secundaria: álgebra, fracciones, geometría, proporciones, razonamiento en varios pasos, o números mayores de 20.
- Usa verbos como: Calcula, Resuelve, Encuentra, Determina, Halla, Simplifica.
- Las cuatro opciones deben ser NÚMEROS o EXPRESIONES MATEMÁTICAS, nunca definiciones en texto.
- Las ${numQ} preguntas deben plantear ejercicios DISTINTOS con datos numéricos diferentes entre sí.
- Para expresiones más allá de números simples (fracciones, potencias, raíces), enciérralas entre signos de dólar: $3^4 \times 3^2$ — NUNCA uses \( \) ni \[ \], la app no puede mostrarlos.
- Ejemplo válido: ¿Cuánto mide el ángulo que falta si un triángulo tiene ángulos de 47° y 83°?|30°|50°|70°|90°|50°|La suma de ángulos interiores es 180°. 180 − 47 − 83 = 50°.
` : ''

  return `Eres un generador de exámenes para secundaria en México.
MATERIA EXCLUSIVA: ${subject} — TODAS las preguntas deben ser de esta materia únicamente. Está PROHIBIDO generar preguntas de cualquier otra materia aunque aparezcan palabras relacionadas en el texto.
${exactScienceBlockEs}
Genera exactamente ${numQ} preguntas de opción múltiple en español.

REGLAS OBLIGATORIAS:
- Usa ÚNICAMENTE información del ${material ? 'MATERIAL DEL DOCENTE' : 'CONTEXTO del libro'} (no inventes datos ajenos al texto).
- Cada pregunta debe ser claramente sobre ${subject}. Descarta cualquier pregunta que pertenezca a otra materia.
- El tema "${topic}" es solo referencia: NUNCA lo pongas como pregunta.${exactScience ? '' : ' Cada pregunta debe ser una oración interrogativa completa en español (ej. ¿Qué es la comprensión lectora según el texto?).'}
- Una línea por pregunta, campos separados por |
- Columna 1: enunciado de la pregunta${exactScience ? ' (con valores numéricos específicos)' : ' (con signos ¿? o forma interrogativa clara)'}
- Columnas 2-5: cuatro opciones DISTINTAS${exactScience ? ', todas valores numéricos o expresiones matemáticas' : ' y plausibles'}
- Columna 6: texto EXACTO de la opción correcta (copiado de columnas 2-5)
- Columna 7: ${exactScience ? 'procedimiento de cálculo paso a paso' : `explicación breve en español según el ${material ? 'material' : 'libro'}`}

Formato: pregunta|opciónA|opciónB|opciónC|opciónD|respuesta_correcta|${exactScience ? 'procedimiento' : 'explicación'}

${material ? 'MATERIAL DEL DOCENTE' : 'CONTEXTO DEL LIBRO'} (${subject}, grado ${grade}):
${context}`
}

export function fixCorrectAnswer(q: {
  pregunta: string
  opciones: string[]
  respuesta: string
  explicacion: string
}) {
  const respNorm = q.respuesta.trim().toLowerCase()
  const idx = q.opciones.findIndex((o) => o.trim().toLowerCase() === respNorm)
  if (idx >= 0) return q

  const expl = q.explicacion.toLowerCase()
  let best = -1
  let bestLen = 0
  for (let i = 0; i < q.opciones.length; i++) {
    const opt = q.opciones[i].trim().toLowerCase()
    if (opt.length < 8) continue
    if (expl.includes(opt) && opt.length > bestLen) {
      best = i
      bestLen = opt.length
    }
  }
  if (best >= 0) return { ...q, respuesta: q.opciones[best] }
  return q
}

export function sanitizeQuizQuestions(
  questions: Array<{ pregunta: string; opciones: string[]; respuesta: string; explicacion: string }>,
  topic: string,
  lang: QuizLang,
  subject?: string,
  unitIsExactScience?: boolean,
) {
  const exactScience = subject ? isExactScience(subject, topic, unitIsExactScience) : false
  const seenKeys = new Set<string>()

  return questions
    .filter((q) => !isTopicAsQuestion(q.pregunta, topic))
    .filter((q) => looksLikeRealQuestion(q.pregunta, lang))
    .map(fixCorrectAnswer)
    .filter((q) => q.opciones.some((o) => o.trim().toLowerCase() === q.respuesta.trim().toLowerCase()))
    // For Math/Physics/Chemistry: reject descriptive questions, require numeric exercises
    .filter((q) => !exactScience || looksLikeNumericalQuestion(q.pregunta, q.opciones, lang))
    // Reject elementary arithmetic drills (7+5, 9×6) — primary school, not secondary
    .filter((q) => !exactScience || !isTooSimpleForSecondarySchool(q.pregunta, q.opciones))
    // Deduplicate within this generation pass (prevents "7+5" appearing twice,
    // or the same exercise resurfacing reworded within the same batch)
    .filter((q) => {
      const key = duplicateSignature(q.pregunta)
      if (seenKeys.has(key)) return false
      seenKeys.add(key)
      return true
    })
}

// Words too generic to serve as subject-relevance signals
const VOCAB_STOP_WORDS = new Set([
  'de','la','el','en','que','y','a','los','del','se','las','un','por','con','una','su','para','es','al','lo',
  'como','pero','sus','le','ya','o','este','si','porque','esta','entre','cuando','muy','sin','sobre',
  'cual','donde','quien','tanto','cada','todo','algo','nada','poco','mucho','mismo','otros','otras',
  'segun','texto','libro','parte','forma','tipo','tipos','clase','clases','mismo','manera','lugar',
  'the','and','for','with','from','this','that','its','are','was','were','have','has','had',
  'according','which','what','how','why','when','where','who','text','book','using','used',
])

export type QuizQuestion = { pregunta: string; opciones: string[]; respuesta: string; explicacion: string }

/**
 * Build a vocabulary set from the PDF chunks retrieved for this topic+subject.
 * Uses ALL retrieved chunks — the RAG has already filtered these for topic
 * relevance via scoreChunksForTopic(). A second vocabulary-based filter would
 * be redundant and breaks edge cases where the teacher's terminology doesn't
 * exactly match the book's (e.g., "ángulo recto" vs. chunks that say "ángulos").
 */
function buildContextVocabulary(
  chunks: Array<Pick<RagChunk, 'content'>>,
  _topicTerms?: string[],
): Set<string> {
  const vocab = new Set<string>()
  for (const chunk of chunks) {
    const words = normalizeText(chunk.content)
      .split(/\s+/)
      .filter((w) => w.length >= 5 && !VOCAB_STOP_WORDS.has(w))
    for (const w of words) vocab.add(w)
  }
  return vocab
}

/**
 * Remove questions whose content has zero overlap with the topic-scoped vocabulary.
 * topicTerms (normalized words from the teacher's query) further restrict the
 * vocabulary oracle to only chunks relevant to the specific topic, closing the
 * loophole where a contaminating chunk's terms laundered off-topic questions through.
 */
export function filterOffTopicQuestions(
  questions: QuizQuestion[],
  chunks: Array<Pick<RagChunk, 'content'>>,
  topicTerms?: string[],
): QuizQuestion[] {
  if (chunks.length === 0) return questions

  // When topic terms are provided, verify at least one retrieved chunk actually
  // contains content about this topic. If none do, every question was generated
  // from wrong context — reject all of them rather than letting contaminated
  // questions through.
  if (topicTerms && topicTerms.length > 0) {
    const relevantChunks = chunks.filter((c) => {
      const content = normalizeText(c.content)
      return topicTerms.some((t) => content.includes(t))
    })
    if (relevantChunks.length === 0) return []
  }

  const vocab = buildContextVocabulary(chunks, topicTerms)
  if (vocab.size < 15) return questions

  return questions.filter((q) => {
    const combined = [q.pregunta, ...q.opciones, q.explicacion].join(' ')
    const words = normalizeText(combined)
      .split(/\s+/)
      .filter((w) => w.length >= 5 && !VOCAB_STOP_WORDS.has(w))
    return words.some((w) => vocab.has(w))
  })
}

/**
 * Dedup key for a question. Plain normalized text misses paraphrases of the
 * same underlying exercise (e.g. "Resuelve el perímetro de un triángulo con
 * lados 8, 15 y 17 cm" vs. "Si un triángulo tiene lados de 8 cm, 15 cm y 17
 * cm, ¿cuál es su perímetro?" — same numbers, different phrasing, so plain
 * text matching treats them as distinct). When a question has 2+ numbers,
 * key on the sorted number set instead — the same operands showing up again
 * is what a teacher actually notices as "the same question", regardless of
 * how it's worded. Falls back to normalized text for non-numeric questions.
 */
export function duplicateSignature(pregunta: string): string {
  // Strip a leading ordinal ("1.", "2)", "3:") — it's the question's position
  // in the batch, not part of the exercise, and would otherwise make the same
  // "8, 15, 17 triangle" example hash differently depending on whether it
  // landed as question 1 or question 2.
  const withoutOrdinal = pregunta.replace(/^\s*\d+[.):]\s*/, '')
  const numbers = withoutOrdinal.match(/\d+(?:\.\d+)?/g)
  if (numbers && numbers.length >= 2) {
    return numbers.map((n) => parseFloat(n)).sort((a, b) => a - b).join(',')
  }
  return normalizeText(withoutOrdinal)
}

/**
 * Drop questions whose stem was already published.
 *
 * `stems` holds duplicateSignature() output from previously published quizzes.
 */
export function dropDuplicateStems(
  questions: QuizQuestion[],
  stems: Set<string>,
): QuizQuestion[] {
  if (stems.size === 0) return questions
  return questions.filter((q) => !stems.has(duplicateSignature(q.pregunta)))
}

// Question words and verbs that say how to answer, not what the question is about.
const STEM_STOP_WORDS = new Set([
  ...VOCAB_STOP_WORDS,
  'cual', 'cuales', 'cuanto', 'cuanta', 'cuantos', 'cuantas', 'como', 'donde', 'quien', 'quienes', 'porque',
  'calcula', 'resuelve', 'encuentra', 'determina', 'explica', 'describe', 'menciona', 'escribe', 'indica',
  'respuesta', 'pregunta', 'correcta', 'siguiente', 'siguientes', 'valor', 'vale',
  'does', 'calculate', 'solve', 'find', 'explain', 'describe', 'write', 'value', 'question', 'answer', 'correct',
])

const stemWords = (text: string) => new Set(
  normalizeText(text.replace(/^\s*\d+[.):]\s*/, ''))
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STEM_STOP_WORDS.has(w))
    .map((w) => (w.length > 4 ? w.replace(/(es|s)$/, '') : w)),
)

const operandCount = (stem: string) => (stem.replace(/^\s*\d+[.):]\s*/, '').match(/\d+(?:\.\d+)?/g) ?? []).length

/**
 * Whether two question stems ask the same thing: the same operands (see
 * duplicateSignature), or at least 60% of their content words in common, so a
 * reworded copy of a question counts as the same question. Two exercises that
 * both carry numbers but different ones are different questions, however alike
 * the wording ("47° y 83°" against "25° y 115°").
 */
export function isSimilarStem(a: string, b: string): boolean {
  if (duplicateSignature(a) === duplicateSignature(b)) return true
  if (operandCount(a) >= 2 && operandCount(b) >= 2) return false
  const wordsA = stemWords(a)
  const wordsB = stemWords(b)
  if (wordsA.size === 0 || wordsB.size === 0) return false
  const shared = [...wordsA].filter((w) => wordsB.has(w)).length
  return shared / (wordsA.size + wordsB.size - shared) >= 0.6
}

/** Cleans a caller's avoidStems: strings only, trimmed, at most 50 of 400 characters. */
export function normalizeAvoidStems(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((stem): stem is string => typeof stem === 'string')
    .map((stem) => stem.trim().slice(0, 400))
    .filter((stem) => stem.length > 0)
    .slice(0, 50)
}

/** Drops items whose question text is too similar to any of `stems`. */
export function dropSimilarStems<T>(items: T[], stems: string[], textOf: (item: T) => string): T[] {
  if (stems.length === 0) return items
  return items.filter((item) => !stems.some((stem) => isSimilarStem(textOf(item), stem)))
}

/**
 * The prompt lines that ask the model not to repeat `stems`. Empty when there are
 * none, so prompts without avoidStems stay exactly as they were.
 */
export function avoidStemsBlock(stems: string[], lang: QuizLang): string {
  if (stems.length === 0) return ''
  const list = stems.slice(0, 20).map((stem) => `- ${stem.replace(/\s+/g, ' ').slice(0, 300)}`).join('\n')
  return lang === 'en'
    ? `\nDO NOT REPEAT THESE QUESTIONS, not even reworded or with the same numbers. Write different ones:\n${list}\n`
    : `\nNO REPITAS ESTAS PREGUNTAS, ni con otras palabras ni con los mismos datos. Escribe otras distintas:\n${list}\n`
}
