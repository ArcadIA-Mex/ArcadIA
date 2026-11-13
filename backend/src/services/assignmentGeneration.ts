import { db } from '../db/runtime'
import { log } from '../utils/logger'
import { callAI, generationModel } from './openai'
import { GenerationError } from './generationError'
import { avoidStemsBlock, dropSimilarStems, isExactScience, normalizeAvoidStems } from './quizPipeline'
import { buildFileGrounding, fileSource, loadSourceFiles, type FileGrounding, type GenerationSource } from './fileGrounding'
import { normalizeQuestionType, validateTypedQuestion, type QuestionType } from '@shared/assessments/questionTypes'

export interface AssignmentGenerationRequest {
  /** Grade and subject of the class the assignment is for. */
  grade: number
  subject: string
  /** The teacher's description of the assignment. */
  prompt: string
  /** Optional curriculum unit; it must belong to the same grade and subject. */
  tocItemId?: unknown
  questionCount?: unknown
  questionTypes?: unknown
  /** The SEP textbook by default, or the teacher's own files. */
  source?: GenerationSource
  /** Question stems the result must not repeat, even reworded (for example a student's open work). */
  avoidStems?: string[]
}

/**
 * Generates an assignment grounded in the SEP textbook, or in the teacher's files,
 * without saving it.
 * Throws GenerationError with the exact JSON body the HTTP route returns.
 */
export async function generateAssignment({ grade, subject, prompt, source = { kind: 'textbook' }, avoidStems, ...body }: AssignmentGenerationRequest) {
  // File ownership comes first, so an unknown or foreign file fails before anything else.
  const sourceFiles = source.kind === 'files' ? await loadSourceFiles(source.owner, source.fileIds) : null
  const avoid = normalizeAvoidStems(avoidStems)

  // Resolve the curriculum unit, when one was chosen.
  let unit: { id: string; unit_name: string; discipline: string | null; is_exact_science: number | null } | null = null
  if (body.tocItemId) {
    unit = (await db.query(
      `SELECT id, unit_name, discipline, is_exact_science FROM toc_items
       WHERE id = ? AND grade = ? AND subject = ?`,
    ).get(String(body.tocItemId), grade, subject)) as { id: string; unit_name: string; discipline: string | null; is_exact_science: number | null } | null
    if (!unit) {
      throw new GenerationError(400, { error: 'La unidad no corresponde a la clase seleccionada.' })
    }
  }

  const { searchChunksForSubjectQuiz, buildCitedContext, resolveCitations, getSubjectChunkCount } =
    await import('./rag')

  // The book checks only apply to the book. A teacher's files stand on their own.
  if (!sourceFiles && (await getSubjectChunkCount(grade, subject)) === 0) {
    throw new GenerationError(400, {
      error: `No hay contenido del libro para ${subject} en este grado. Pide al administrador que ingrese los PDF de la materia.`,
      errorCode: 'book_content_missing',
      errorParams: { subject },
      noBookContent: true,
    })
  }

  // Prefer the form's explicit count, while retaining prompt parsing for older
  // clients. The count controls retrieval and output budget so a request for
  // many distinct questions is not silently capped by the default limits.
  const countMatch = prompt.match(/(\d+)\s*(pregunta|question)/i)
  const requestedCount = Number.isFinite(Number(body.questionCount))
    ? Math.min(Math.max(Number(body.questionCount), 1), 40)
    : countMatch ? Math.min(Math.max(Number(countMatch[1]), 1), 40) : null
  const requestedQuestionTypes: QuestionType[] = Array.isArray(body.questionTypes)
    ? [...new Set<QuestionType>(body.questionTypes.map((type: unknown) => normalizeQuestionType(type)))]
    : []

  // The unit name carries the topic; the teacher's prompt describes the format.
  const retrievalQuery = [unit?.unit_name, prompt].filter(Boolean).join(' ')
  const chunkLimit = requestedCount ? Math.min(Math.max(requestedCount + 5, 10), 40) : 10
  const grounding: FileGrounding | null = sourceFiles ? buildFileGrounding(sourceFiles, retrievalQuery) : null
  const chunks = grounding ? [] : await searchChunksForSubjectQuiz(retrievalQuery, grade, subject, chunkLimit, {
    unitId: unit?.id,
    discipline: unit?.discipline ?? undefined,
  })

  if (!grounding && chunks.length === 0) {
    throw new GenerationError(422, {
      error: unit
        ? `El libro no tiene contenido sobre "${unit.unit_name}". No se puede generar una tarea verificada para esta unidad.`
        : 'No se encontró contenido del libro para esa descripción. Elige una unidad del índice.',
      errorCode: unit ? 'book_unit_content_missing' : 'book_description_content_missing',
      ...(unit ? { errorParams: { unit: unit.unit_name } } : {}),
      unitEmpty: true,
    })
  }

  const cited = grounding ? null : buildCitedContext(chunks)
  const context = grounding ? grounding.context : cited!.context
  // How the prompt names its source. The textbook values are the original wording.
  const h = grounding ? 'M' : 'F'
  const contextName = grounding ? 'MATERIAL DEL DOCENTE' : 'CONTEXTO DEL LIBRO'
  const topicLine = unit ? `UNIDAD: ${unit.unit_name}` : 'UNIDAD: (no especificada)'
  const exactScience = unit?.is_exact_science === 1 || isExactScience(subject, unit?.unit_name)

  const exactScienceBlock = exactScience ? `
CIENCIAS EXACTAS — EJERCICIOS OBLIGATORIOS:
- Cada pregunta debe plantear un ejercicio con valores numéricos concretos tomados o derivados ${grounding ? 'del material' : 'del libro'}.
- PROHIBIDO: "¿Qué es…?", "Describe…", "Explica…". Usa: Calcula, Resuelve, Encuentra, Determina.
- NIVEL SECUNDARIA: nunca aritmética elemental (7+5, 9×6). Usa fracciones, álgebra, geometría o varios pasos.
` : ''

  const questionTypePlan = requestedQuestionTypes.length > 0
    ? requestedCount
      ? (() => {
          const base = Math.floor(requestedCount / requestedQuestionTypes.length)
          const remainder = requestedCount % requestedQuestionTypes.length
          return requestedQuestionTypes
            .map((type, index) => `${base + (index < remainder ? 1 : 0)} ${type}`)
            .join(', ')
        })()
      : requestedQuestionTypes.join(', ')
    : ''
  const questionTypeBlock = questionTypePlan
    ? `
FORMATO SOLICITADO POR EL DOCENTE:
- Usa exclusivamente estos tipos: ${requestedQuestionTypes.join(', ')}.
- Distribuye las ${requestedCount ?? 'preguntas'} entre ellos como sigue: ${questionTypePlan}.
- No sustituyas un tipo por otro. En particular, "short" es una respuesta breve de una o dos frases sin opciones; "open" es una respuesta desarrollada.
`
    : ''

  const systemPrompt = `Eres un asistente para maestros de secundaria en México.
Generas tareas ancladas EXCLUSIVAMENTE en ${grounding ? 'el material del docente proporcionado' : 'el libro de texto SEP proporcionado'}.

MATERIA: ${subject}
${topicLine}
${exactScienceBlock}
REGLAS OBLIGATORIAS:
1. Usa ÚNICAMENTE información del ${contextName}. No uses conocimiento externo.
2. Cada pregunta debe poder responderse con el contenido del contexto.
3. Cada pregunta debe indicar en "fuentes" las etiquetas (${h}1, ${h}2, …) de donde proviene.
4. Si el contexto no alcanza para el número pedido, genera MENOS preguntas —
   NUNCA inventes contenido, pero TAMPOCO devuelvas "questions": [] cuando el
   contexto SÍ tiene contenido aprovechable. Menos preguntas siempre es mejor
   que ninguna: si el maestro pidió 20 y el contexto solo sostiene 8
   preguntas distintas y verificables, genera esas 8. Un arreglo vacío solo
   es válido cuando el contexto no tiene NINGÚN contenido relevante al tema.
5. Escribe todo en español, salvo que la materia sea Inglés.
6. Sigue EXACTAMENTE el formato que pidió el maestro. Si dijo "opción múltiple",
   usa mcq; si dijo "verdadero/falso", usa true_false; si dijo "completar
   espacios", usa fill_blank; si dijo "abiertas" o "de análisis", usa open. NO
   sustituyas el formato pedido por otro — en particular, no conviertas una
   solicitud de preguntas abiertas, de completar espacios o de comprensión
   lectora en preguntas de opción múltiple.
${questionTypeBlock}${avoidStemsBlock(avoid, 'es')}

TIPO DE TAREA — elige "assignmentType" ANTES de escribir las preguntas:

- "comprehension": el maestro pidió comprensión lectora, un ensayo, o una
  respuesta de formato libre y extenso, SIN mencionar un número o tipo de
  preguntas. En este caso "questions" debe ser exactamente [] (arreglo
  vacío); el alumno responderá en un solo cuadro de texto libre, no pregunta
  por pregunta.

- "qa": el maestro pidió una LISTA de preguntas — de cualquier tipo
  individual (opción múltiple, verdadero/falso, respuesta corta, completar espacios, o
  preguntas abiertas numeradas). Usa "qa" incluso si TODAS las preguntas son
  de tipo "open"; "qa" describe la estructura (una lista numerada), no el
  tipo de cada pregunta.

REGLA DE PRIORIDAD cuando el prompt menciona AMBAS cosas — por ejemplo
"4 preguntas MCQ, comprensión lectora" o "comprensión lectora con 3 preguntas
de opción múltiple": un número o tipo de pregunta explícito SIEMPRE gana sobre
la palabra "comprensión lectora". En ese caso "comprensión lectora" describe
el TEMA o la HABILIDAD a evaluar (comprensión de un texto del libro), no la
estructura del documento — usa "qa" con esa cantidad y tipo de preguntas,
basadas en la lectura del texto. NUNCA descartes en silencio la parte de la
petición que pedía preguntas — si el maestro pidió preguntas, siempre debe
recibir preguntas.

Ejemplos:
- "Comprensión lectora" (sola, sin número ni tipo) → { "assignmentType": "comprehension", "questions": [] }
- "5 preguntas abiertas" → { "assignmentType": "qa", "questions": [ 5× tipo "open" ] }
- "3 preguntas de análisis" → { "assignmentType": "qa", "questions": [ 3× tipo "open" ] }
- "Completa los espacios" → { "assignmentType": "qa", "questions": [ tipo "fill_blank" ] }
- "4 preguntas MCQ" → { "assignmentType": "qa", "questions": [ 4× tipo "mcq" ] }
- "4 preguntas MCQ, comprensión lectora" → { "assignmentType": "qa", "questions": [ 4× tipo "mcq", sobre la comprensión del texto ] }
  (NO "comprehension" — el maestro pidió preguntas explícitas, así que las recibe.)

TIPOS DE PREGUNTA (solo aplica cuando assignmentType es "qa") — lee la
descripción del maestro y asigna "type" según lo que pidió. Si no especifica
un tipo, usa "open" — NUNCA "mcq" por defecto. Una misma tarea puede mezclar
tipos: por ejemplo "2 de opción múltiple y 1 abierta" produce dos preguntas
"mcq" y una "open".

- "open" (abierta / de análisis / ensayo / "completa los espacios" narrativo):
  { "type": "open", "text": "…", "points": N, "fuentes": ["${h}1"] }

- "short" (respuesta corta de una o dos frases, sin opciones):
  { "type": "short", "text": "…", "points": N, "fuentes": ["${h}1"] }

- "mcq" (opción múltiple): EXACTAMENTE 4 opciones. "answer" debe copiar
  textualmente una de las opciones, sin cambiar ni una letra. Las 3 opciones
  incorrectas deben ser del mismo tema y verosímiles — NUNCA datos inventados
  que contradigan el libro, y nunca "Opción A/B/C/D" como texto de relleno.
  { "type": "mcq", "text": "…", "options": ["…","…","…","…"], "answer": "…", "points": N, "fuentes": ["${h}1"] }

- "true_false" (verdadero/falso): la afirmación completa va en "text".
  "options" es siempre ["Verdadero","Falso"] y "answer" es una de esas dos
  palabras, exactamente.
  { "type": "true_false", "text": "La suma de los ángulos internos de un triángulo es 180°.", "options": ["Verdadero","Falso"], "answer": "Verdadero", "points": N, "fuentes": ["${h}1"] }

- "fill_blank" (completar espacios en blanco): escribe "___" en "text" donde
  va el espacio; "answer" es la palabra o frase exacta que lo completa.
  { "type": "fill_blank", "text": "La fórmula del perímetro del cuadrado es P = 4 × ___.", "answer": "lado", "points": N, "fuentes": ["${h}1"] }

Devuelve SOLO JSON válido, sin markdown:
{
  "assignmentType": "qa" | "comprehension",
  "title": "título breve",
  "instructions": "instrucciones claras para el alumno",
  "suggestedMaxScore": number,
  "questions": [ /* ver TIPOS DE PREGUNTA arriba — mezcla los tipos que pidió el maestro */ ]
}

${contextName} (${subject}${unit ? `, ${unit.unit_name}` : ''}):
${context}`

  const maxTok = Math.max(1800, (requestedCount ?? 8) * 220)
  const generationPrompt = requestedCount
    ? `${prompt}\n\nREQUISITO DEL FORMULARIO: genera ${requestedCount} preguntas distintas, si el contenido verificable lo permite.`
    : prompt

  // Parses one AI response into typed, cited questions — shared by the first
  // attempt and the retry below so both go through identical validation.
  const parseAssignment = (
    text: string,
  ): { assignmentType: 'qa' | 'comprehension'; questions: any[]; title: string; instructions: string; suggestedMaxScore: number } | null => {
    let parsed: any
    try {
      const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
      parsed = JSON.parse(cleaned)
    } catch {
      return null
    }
    const assignmentType = parsed.assignmentType === 'comprehension' ? 'comprehension' : 'qa'
    const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : []
    const questions = rawQuestions
      .map((q: any) => {
        // A malformed mcq/true_false/fill_blank (wrong option count, an answer
        // that matches no option) is dropped here rather than shown broken —
        // same rule the quiz pipeline applies to its own parser.
        const typed = validateTypedQuestion(q)
        if (!typed) return null

        const fuentes = grounding
          ? resolveCitations(q?.fuentes, grounding.byHandle).map((f) => ({ source: fileSource(f, subject), excerpt: f.excerpt }))
          : resolveCitations(q?.fuentes, cited!.byHandle).map((f) => ({
              source: { chunkId: f.chunkId, libro: f.libro, materia: f.materia, pagina: f.pagina }, excerpt: f.excerpt,
            }))
        const points = Number(q?.points)
        return {
          type: typed.type,
          text: String(q?.text ?? '').trim(),
          points: Number.isFinite(points) && points > 0 ? points : 5,
          ...(typed.options ? { options: typed.options } : {}),
          ...(typed.answer !== undefined ? { answer: typed.answer } : {}),
          fuentes: fuentes.map((f) => f.source),
          _excerpts: fuentes.map((f) => f.excerpt),
        }
      })
      // A question with no resolvable source was not written from the book.
      .filter(
        (q: any): q is NonNullable<typeof q> =>
          q !== null && q.text.length > 0 && (assignmentType === 'comprehension' || q.fuentes.length > 0),
      )
    // Never repeat a question the caller must avoid, even reworded.
    const kept = dropSimilarStems(questions, avoid, (q: { text: string }) => q.text)
    return { assignmentType, questions: kept, title: parsed.title, instructions: parsed.instructions, suggestedMaxScore: parsed.suggestedMaxScore }
  }

  const result = await callAI({
    systemPrompt,
    userMessage: generationPrompt,
    maxTokens: maxTok,
    temperature: 0.4,
    model: generationModel(),
  })

  let attempt = parseAssignment(result.text)
  if (!attempt) {
    // Previously silent — a parse failure gave zero diagnostic signal, so
    // there was no way to tell "the model refused" from "the model produced
    // malformed JSON" from "the model hit a length limit mid-object" without
    // reproducing the request by hand.
    // Shape, not content: enough to tell a refusal (no JSON at all) from a
    // reply cut off at the token limit from malformed JSON.
    const reply = result.text.trim()
    log.warn('assignments.generate_unparsed', {
      source: grounding ? 'files' : 'book',
      promptChars: prompt.length,
      replyChars: reply.length,
      maxTokens: maxTok,
      looksLikeJson: /^(```(json)?\s*)?\{/.test(reply),
      looksTruncated: !/[}`]$/.test(reply),
    })
    throw new GenerationError(422, { error: 'La IA no pudo generar una tarea válida. Intenta con una descripción más específica.' })
  }

  // Prompt instructions alone don't reliably stop the model from returning
  // "questions": [] on a large ask it judges it can't fully satisfy — proven
  // by testing (N=20+ against a 500+ chunk unit still came back empty). One
  // retry, explicitly forbidding an empty array, recovers most of these.
  if (attempt.assignmentType === 'qa' && attempt.questions.length === 0) {
    const retryResult = await callAI({
      systemPrompt: `${systemPrompt}

IMPORTANTE: tu intento anterior devolvió "questions": [] — eso NO es aceptable
cuando el ${contextName} tiene contenido relevante al tema, como en este
caso. Genera TANTAS preguntas distintas y verificables como el contexto
permita, aunque sean muchas menos de las pedidas. Incluso 1 pregunta es mejor
que un arreglo vacío.`,
      userMessage: generationPrompt,
      maxTokens: maxTok,
      temperature: 0.5,
      model: generationModel(),
    })
    const retryAttempt = parseAssignment(retryResult.text)
    if (retryAttempt && retryAttempt.questions.length > 0) {
      attempt = retryAttempt
    }
  }

  const { assignmentType, questions } = attempt

  if (assignmentType === 'qa' && questions.length === 0) {
    const tooMany = requestedCount !== null && requestedCount > 15
    throw new GenerationError(422, {
      error: tooMany
        ? `La IA no pudo generar ${requestedCount} preguntas verificables contra el libro. Pide un número menor (10-15) o inténtalo de nuevo.`
        : grounding
          ? 'La IA no generó preguntas verificables contra los archivos. Intenta de nuevo o elige otros archivos.'
          : 'La IA no generó preguntas verificables contra el libro. Intenta de nuevo o elige otra unidad.',
    })
  }

  const allSources = grounding
    ? [...grounding.byHandle.values()].map((f) => ({ ...fileSource(f, subject), excerpt: f.excerpt }))
    : [...cited!.byHandle.values()].map((f) => ({
        chunkId: f.chunkId, libro: f.libro, materia: f.materia, pagina: f.pagina, excerpt: f.excerpt,
      }))

  return {
    assignmentType,
    title: attempt.title ?? '',
    instructions: attempt.instructions ?? '',
    suggestedMaxScore: Math.min(100, Math.max(1, Number(attempt.suggestedMaxScore) || 100)),
    questions,
    // Everything the generation drew on, so the teacher can verify without
    // opening the book — the guarantee the student side already provides.
    fuentes: allSources,
    books: grounding ? [...new Set(grounding.files.map((f) => f.filename))] : [...new Set(chunks.map((ch) => ch.bookTitle))],
    unitId: unit?.id ?? null,
    unitName: unit?.unit_name ?? null,
    discipline: unit?.discipline ?? null,
    ...(grounding ? { files: grounding.files, truncated: grounding.truncated } : {}),
  }
}

export type GeneratedAssignment = Awaited<ReturnType<typeof generateAssignment>>
