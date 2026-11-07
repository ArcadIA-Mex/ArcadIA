import { gradingState } from '@shared/grading/gradingState'
import { MAX_PLAN_BYTES, interpretRubric, validateRubricPlan } from '../../services/rubricPipeline'
import { bodyLimit } from 'hono/body-limit'
import { downloadAssignmentFile, validateAssignmentFile } from '../../services/assignmentFiles'
import { atomicRoute } from '../../db/atomicRoute'
import { Hono } from 'hono'
import { csvCell } from '../../utils/csv'
import { db, lockPublication } from '../../db/runtime'
import type { AppEnv } from '../../middleware/auth'
import { newId } from '../../utils/id'
import { callAI } from '../../services/openai'
import { renumberPublishedAssignments } from '../../services/publishedAssignments'
import { normalizeQuestionType, validateTypedQuestion, type QuestionType } from '../../services/questionTypes'
import { defaultAssignmentType, gradeSubmissionWithAI, parseQuestions, type AssignmentType } from '../../services/assignmentGrading'
import { extractTextFromDocument } from '../../services/documentParser'
import { isExactScience } from '../../services/quizPipeline'
import { getTeacherClass } from './shared'

/** Assignments: generation, publishing, submissions, AI grading, release and CSV export. */
export const assignmentsRoutes = new Hono<AppEnv>()

assignmentsRoutes.post('/assignments/rubric/interpret', bodyLimit({ maxSize: 100000, onError:c => c.json({errorCode:'rubric_too_large'},413) }), async c => {
  const body = await c.req.json().catch(error => { if (error instanceof SyntaxError) return null; throw error })
  if (typeof body?.source !== 'string' || !body.source.trim() || body.source.length > 30000
    || typeof body.maxScore !== 'number' || !Number.isFinite(body.maxScore) || body.maxScore <= 0 || body.maxScore > 100) {
    return c.json({ error: 'Invalid rubric', errorCode: 'rubric_plan_invalid' }, 400)
  }
  try { return c.json(await interpretRubric(body.source.trim(), body.maxScore)) }
  catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : undefined
    console.error('[rubric-interpretation] failed', error instanceof Error ? error.message : 'Unknown error', cause ?? '')
    return c.json({ error: 'Could not interpret rubric', errorCode: 'rubric_interpretation_failed' }, 422)
  }
})

function validRubricInstructions(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 10000) return false
  const words = value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  return /\p{L}/u.test(value) && new Set(words).size >= 2
}

async function generateRubricSource(instructions:string, maxScore:number) {
  const result = await callAI({
    systemPrompt:'Draft a concise grading rubric for the teacher based on the assignment instructions. Use the language of the instructions. Give each criterion a point maximum and concrete expectations. The points must add up to maxScore. Return only the rubric text.',
    userMessage:JSON.stringify({instructions:instructions.trim(),maxScore}), temperature:0, maxTokens:2000,
  })
  return result.text.trim()
}

assignmentsRoutes.post('/assignments/rubric/generate', bodyLimit({maxSize:64_000,onError:c => c.json({errorCode:'rubric_too_large'},413)}), async c => {
  const body = await c.req.json().catch(error => { if (error instanceof SyntaxError) return null; throw error })
  if (!validRubricInstructions(body?.instructions) ||
      typeof body.maxScore !== 'number' || !Number.isFinite(body.maxScore) || body.maxScore < 1 || body.maxScore > 100) return c.json({errorCode:'rubric_generation_invalid'},400)
  let source: string
  try { source = await generateRubricSource(body.instructions, body.maxScore) }
  catch { return c.json({errorCode:'rubric_interpretation_failed'},502) }
  if (!source || source.length > 30000) return c.json({error:'Could not generate rubric',errorCode:'rubric_interpretation_failed'},422)
  return c.json({source})
})

assignmentsRoutes.put('/assignments/:id/rubric-plan', bodyLimit({maxSize:MAX_PLAN_BYTES, onError:c => c.json({errorCode:'rubric_too_large'},413)}), atomicRoute(async c => {
  const assignment = await db.query('SELECT rubric_plan, rubric, max_score FROM published_assignments WHERE id = ? AND teacher_id = ?').get(c.req.param('id'), c.get('user').sub)
  if (!assignment) return c.json({ error: 'Assignment not found' }, 404)
  const body = await c.req.json().catch(error => {
    if (error instanceof SyntaxError) return null
    throw error
  })
  let plan
  try {
    if (typeof body?.source !== 'string' || !body.source.trim() || body.source.length > 30000) throw new Error('Invalid rubric')
    plan = validateRubricPlan(body, body.source.trim(), Number(assignment.max_score))
  } catch { return c.json({ error: 'Invalid rubric', errorCode: 'rubric_plan_invalid' }, 400) }
  const serialized = JSON.stringify(plan)
  if (serialized === assignment.rubric_plan) return c.json({ok:true})
  await db.run('UPDATE published_assignments SET rubric_plan = ?, rubric = ?, rubric_version = rubric_version + 1 WHERE id = ?', [serialized, plan.source, c.req.param('id')])
  await db.run(`UPDATE assignment_submissions SET grading_token = NULL, grading_started_at = NULL, grading_attempts = 0,
      ai_score = NULL, ai_feedback = NULL, grading_audit = NULL, question_breakdown = NULL, status = 'pending',
      grading_error = 'grade_rubric_changed'
      WHERE assignment_id = ? AND released = 0 AND (grading_method = 'ai' OR status = 'pending')`, [c.req.param('id')])
  return c.json({ ok: true })

}))


/**
 * Generate an assignment grounded in the class's textbook.
 *
 * This used to be a bare `callAI` on the teacher's free-text prompt: no
 * retrieval, no subject filter, no book context of any kind. Whatever the model
 * associated with "assignment, grade 8, Matemáticas" came back — which is why a
 * teacher asking for homework got generic primary-school arithmetic that had
 * nothing to do with the unit they were teaching.
 *
 * Now the class fixes grade + subject, an optional curriculum unit fixes the
 * topic, and every question must cite the source it came from. When the book
 * has nothing for the requested unit we fail with an explicit error instead of
 * falling back to the model's own knowledge — that fallback IS the bug.
 */
// Parse a teacher-owned rubric into editable text before assignment creation.
assignmentsRoutes.post('/assignments/rubric', bodyLimit({ maxSize: 15 * 1024 * 1024, onError:c => c.json({errorCode:'rubric_too_large'},413) }), async c => {
  const body = await c.req.json().catch(error => { if (error instanceof SyntaxError) return null; throw error })
  const file = validateAssignmentFile(body?.file)
  if (!file) return c.json({ errorCode: 'rubric_file_invalid' }, 400)
  const parsed = await extractTextFromDocument(file.file_data, file.mime_type, file.filename)
  if (!parsed.success || !parsed.text.trim()) return c.json({ errorCode: 'rubric_unreadable' }, 422)
  if (parsed.text.length > 30000) return c.json({ errorCode: 'rubric_too_large' }, 400)
  return c.json({ filename: file.filename, text: parsed.text, lowConfidence: !!parsed.lowConfidence })
})

assignmentsRoutes.post('/assignments/generate', async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (!body?.prompt) {
    return c.json({ error: 'Se requiere un prompt descriptivo.' }, 400)
  }
  const prompt = String(body.prompt).trim()

  // The class is the source of truth for grade and subject. `subject`/`grade`
  // in the body are accepted only as a legacy fallback while clients update.
  const classId = body.classId ? String(body.classId) : ''
  const cls = classId ? (await getTeacherClass(user.sub, classId)) : null
  if (classId && !cls) return c.json({ error: 'Clase no encontrada' }, 404)

  const subject = cls?.subject ?? (body.subject ? String(body.subject).trim() : '')
  const grade = cls?.grade ?? (body.grade ? Number(body.grade) : null)

  if (!subject || !grade) {
    return c.json({
      error: 'Selecciona una clase para generar una tarea basada en el libro.',
      classRequired: true,
    }, 400)
  }

  // Resolve the curriculum unit, when one was chosen.
  let unit: { id: string; unit_name: string; discipline: string | null; is_exact_science: number | null } | null = null
  if (body.tocItemId) {
    unit = (await db.query(
      `SELECT id, unit_name, discipline, is_exact_science FROM toc_items
       WHERE id = ? AND grade = ? AND subject = ?`,
    ).get(String(body.tocItemId), grade, subject)) as { id: string; unit_name: string; discipline: string | null; is_exact_science: number | null } | null
    if (!unit) {
      return c.json({ error: 'La unidad no corresponde a la clase seleccionada.' }, 400)
    }
  }

  const { searchChunksForSubjectQuiz, buildCitedContext, resolveCitations, getSubjectChunkCount } =
    await import('../../services/rag')

  if ((await getSubjectChunkCount(grade, subject)) === 0) {
    return c.json({
      error: `No hay contenido del libro para ${subject} en este grado. Pide al administrador que ingrese los PDF de la materia.`,
      errorCode: 'book_content_missing',
      errorParams: { subject },
      noBookContent: true,
    }, 400)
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
  const chunks = await searchChunksForSubjectQuiz(retrievalQuery, grade, subject, chunkLimit, {
    unitId: unit?.id,
    discipline: unit?.discipline ?? undefined,
  })

  if (chunks.length === 0) {
    return c.json({
      error: unit
        ? `El libro no tiene contenido sobre "${unit.unit_name}". No se puede generar una tarea verificada para esta unidad.`
        : 'No se encontró contenido del libro para esa descripción. Elige una unidad del índice.',
      errorCode: unit ? 'book_unit_content_missing' : 'book_description_content_missing',
      ...(unit ? { errorParams: { unit: unit.unit_name } } : {}),
      unitEmpty: true,
    }, 422)
  }

  const { context, byHandle } = buildCitedContext(chunks)
  const topicLine = unit ? `UNIDAD: ${unit.unit_name}` : 'UNIDAD: (no especificada)'
  const exactScience = unit?.is_exact_science === 1 || isExactScience(subject, unit?.unit_name)

  const exactScienceBlock = exactScience ? `
CIENCIAS EXACTAS — EJERCICIOS OBLIGATORIOS:
- Cada pregunta debe plantear un ejercicio con valores numéricos concretos tomados o derivados del libro.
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
Generas tareas ancladas EXCLUSIVAMENTE en el libro de texto SEP proporcionado.

MATERIA: ${subject}
${topicLine}
${exactScienceBlock}
REGLAS OBLIGATORIAS:
1. Usa ÚNICAMENTE información del CONTEXTO DEL LIBRO. No uses conocimiento externo.
2. Cada pregunta debe poder responderse con el contenido del contexto.
3. Cada pregunta debe indicar en "fuentes" las etiquetas (F1, F2, …) de donde proviene.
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
${questionTypeBlock}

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
  { "type": "open", "text": "…", "points": N, "fuentes": ["F1"] }

- "short" (respuesta corta de una o dos frases, sin opciones):
  { "type": "short", "text": "…", "points": N, "fuentes": ["F1"] }

- "mcq" (opción múltiple): EXACTAMENTE 4 opciones. "answer" debe copiar
  textualmente una de las opciones, sin cambiar ni una letra. Las 3 opciones
  incorrectas deben ser del mismo tema y verosímiles — NUNCA datos inventados
  que contradigan el libro, y nunca "Opción A/B/C/D" como texto de relleno.
  { "type": "mcq", "text": "…", "options": ["…","…","…","…"], "answer": "…", "points": N, "fuentes": ["F1"] }

- "true_false" (verdadero/falso): la afirmación completa va en "text".
  "options" es siempre ["Verdadero","Falso"] y "answer" es una de esas dos
  palabras, exactamente.
  { "type": "true_false", "text": "La suma de los ángulos internos de un triángulo es 180°.", "options": ["Verdadero","Falso"], "answer": "Verdadero", "points": N, "fuentes": ["F1"] }

- "fill_blank" (completar espacios en blanco): escribe "___" en "text" donde
  va el espacio; "answer" es la palabra o frase exacta que lo completa.
  { "type": "fill_blank", "text": "La fórmula del perímetro del cuadrado es P = 4 × ___.", "answer": "lado", "points": N, "fuentes": ["F1"] }

Devuelve SOLO JSON válido, sin markdown:
{
  "assignmentType": "qa" | "comprehension",
  "title": "título breve",
  "instructions": "instrucciones claras para el alumno",
  "suggestedMaxScore": number,
  "questions": [ /* ver TIPOS DE PREGUNTA arriba — mezcla los tipos que pidió el maestro */ ]
}

CONTEXTO DEL LIBRO (${subject}${unit ? `, ${unit.unit_name}` : ''}):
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

        const fuentes = resolveCitations(q?.fuentes, byHandle)
        const points = Number(q?.points)
        return {
          type: typed.type,
          text: String(q?.text ?? '').trim(),
          points: Number.isFinite(points) && points > 0 ? points : 5,
          ...(typed.options ? { options: typed.options } : {}),
          ...(typed.answer !== undefined ? { answer: typed.answer } : {}),
          fuentes: fuentes.map((f) => ({
            chunkId: f.chunkId, libro: f.libro, materia: f.materia, pagina: f.pagina,
          })),
          _excerpts: fuentes.map((f) => f.excerpt),
        }
      })
      // A question with no resolvable source was not written from the book.
      .filter(
        (q: any): q is NonNullable<typeof q> =>
          q !== null && q.text.length > 0 && (assignmentType === 'comprehension' || q.fuentes.length > 0),
      )
    return { assignmentType, questions, title: parsed.title, instructions: parsed.instructions, suggestedMaxScore: parsed.suggestedMaxScore }
  }

  const result = await callAI({
    systemPrompt,
    userMessage: generationPrompt,
    maxTokens: maxTok,
    temperature: 0.4,
  })

  let attempt = parseAssignment(result.text)
  if (!attempt) {
    // Previously silent — a parse failure gave zero diagnostic signal, so
    // there was no way to tell "the model refused" from "the model produced
    // malformed JSON" from "the model hit a length limit mid-object" without
    // reproducing the request by hand.
    console.error(
      `[assignments/generate] JSON parse failed for prompt="${prompt.slice(0, 80)}":`,
      '\nRaw model output:', result.text.slice(0, 2000),
    )
    return c.json({ error: 'La IA no pudo generar una tarea válida. Intenta con una descripción más específica.' }, 422)
  }

  // Prompt instructions alone don't reliably stop the model from returning
  // "questions": [] on a large ask it judges it can't fully satisfy — proven
  // by testing (N=20+ against a 500+ chunk unit still came back empty). One
  // retry, explicitly forbidding an empty array, recovers most of these.
  if (attempt.assignmentType === 'qa' && attempt.questions.length === 0) {
    const retryResult = await callAI({
      systemPrompt: `${systemPrompt}

IMPORTANTE: tu intento anterior devolvió "questions": [] — eso NO es aceptable
cuando el CONTEXTO DEL LIBRO tiene contenido relevante al tema, como en este
caso. Genera TANTAS preguntas distintas y verificables como el contexto
permita, aunque sean muchas menos de las pedidas. Incluso 1 pregunta es mejor
que un arreglo vacío.`,
      userMessage: generationPrompt,
      maxTokens: maxTok,
      temperature: 0.5,
    })
    const retryAttempt = parseAssignment(retryResult.text)
    if (retryAttempt && retryAttempt.questions.length > 0) {
      attempt = retryAttempt
    }
  }

  const { assignmentType, questions } = attempt

  if (assignmentType === 'qa' && questions.length === 0) {
    const tooMany = requestedCount !== null && requestedCount > 15
    return c.json({
      error: tooMany
        ? `La IA no pudo generar ${requestedCount} preguntas verificables contra el libro. Pide un número menor (10-15) o inténtalo de nuevo.`
        : 'La IA no generó preguntas verificables contra el libro. Intenta de nuevo o elige otra unidad.',
    }, 422)
  }

  const allSources = [...byHandle.values()].map((f) => ({
    chunkId: f.chunkId, libro: f.libro, materia: f.materia, pagina: f.pagina, excerpt: f.excerpt,
  }))

  return c.json({
    assignmentType,
    title: attempt.title ?? '',
    instructions: attempt.instructions ?? '',
    suggestedMaxScore: Math.min(100, Math.max(1, Number(attempt.suggestedMaxScore) || 100)),
    questions,
    // Everything the generation drew on, so the teacher can verify without
    // opening the book — the guarantee the student side already provides.
    fuentes: allSources,
    books: [...new Set(chunks.map((ch) => ch.bookTitle))],
    unitId: unit?.id ?? null,
    unitName: unit?.unit_name ?? null,
    discipline: unit?.discipline ?? null,
  })
})

// Create assignment (comprehension = free text, qa = structured questions)
assignmentsRoutes.post('/assignments', bodyLimit({maxSize:MAX_PLAN_BYTES + 128_000}), async c => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (body?.assignmentType === 'upload' && !String(body.rubric ?? '').trim()) {
    if (!validRubricInstructions(body.instructions)) {
      return c.json({error:'Add instructions or set up a grading rubric first.'},400)
    }
    if (!await getTeacherClass(user.sub, String(body.classId))) return c.json({error:'Clase no encontrada'},404)
    body.rubric = await generateRubricSource(body.instructions, Math.min(100,Math.max(1,Number(body.maxScore)||100)))
    if (!body.rubric) return c.json({error:'Could not generate rubric',errorCode:'rubric_interpretation_failed'},422)
  }
  return atomicRoute(async c => {
    await lockPublication(`publications:${user.sub}`)
    if (!body?.classId || typeof body?.instructions !== 'string' || (body.assignmentType !== 'upload' && !body.instructions.trim())) {
      return c.json({ error: 'Clase e instrucciones son requeridos' }, 400)
    }
    const cls = (await getTeacherClass(user.sub, String(body.classId)))
    if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)

    const assignmentType: AssignmentType =
      body.assignmentType === 'upload' ? 'upload'
      : body.assignmentType === 'qa' ? 'qa'
      : body.assignmentType === 'comprehension' ? 'comprehension'
      : defaultAssignmentType(cls.subject)

    let questionsJson: string | null = null
    if (assignmentType === 'qa') {
      // Keep `points`. The generator produces them and the grading prompt renders
      // "[N pts]" per question, but they used to be dropped here — so the grader
      // was told every question was worth the default regardless of difficulty.
      // `fuentes` rides along too. This mapping rebuilds each object from scratch,
      // so any field not named here is silently dropped — which is exactly how
      // `points` was lost before. Sources must survive publish or the teacher's
      // verification disappears the moment the assignment is saved.
      const questions = Array.isArray(body.questions)
        ? body.questions
            .map((q: unknown) => {
              const raw = q as any
              const points = Number(raw?.points)
              const fuentes = Array.isArray(raw?.fuentes)
                ? raw.fuentes
                    .map((f: any) => ({
                      chunkId: String(f?.chunkId ?? ''),
                      libro: String(f?.libro ?? ''),
                      materia: String(f?.materia ?? ''),
                      pagina: f?.pagina == null ? null : Number(f.pagina),
                    }))
                    .filter((f: { libro: string }) => f.libro)
                : []
              // The teacher may have hand-edited a generated question (e.g.
              // retyped an option without updating "answer"). Unlike at
              // generation time — where a malformed mcq is dropped because it
              // came from an untrusted model — here the question is something
              // the teacher reviewed and approved, so a broken mcq/true_false
              // shape downgrades to a plain open question instead of vanishing
              // from the assignment the teacher thought they were publishing.
              const typed = validateTypedQuestion(raw) ?? { type: 'open' as const }
              return {
                type: typed.type,
                text: String(raw?.text ?? raw ?? '').trim(),
                points: Number.isFinite(points) && points > 0 ? points : 5,
                ...(typed.options ? { options: typed.options } : {}),
                ...(typed.answer !== undefined ? { answer: typed.answer } : {}),
                ...(fuentes.length > 0 ? { fuentes } : {}),
              }
            })
            .filter((q: { text: string }) => q.text)
        : []
      if (questions.length === 0) {
        return c.json({ error: 'Agrega al menos una pregunta para tareas de preguntas y respuestas' }, 400)
      }
      questionsJson = JSON.stringify(questions)
    }

    const maxScore = Math.min(100, Math.max(1, Number(body.maxScore) || 100))
    // Persisted at creation so auto-grading on submit can honour it. Previously
    // it could only be set later, via the ai-grade endpoint.
    const rubric = body?.rubric ? String(body.rubric).trim() : null
    if (rubric && rubric.length > 30000) return c.json({ error: 'La rúbrica es demasiado larga' }, 400)
    let rubricPlan: string | null = null
    if (body.rubricPlan !== undefined && body.rubricPlan !== null) {
      try { rubricPlan = JSON.stringify(validateRubricPlan(body.rubricPlan, rubric ?? '', maxScore)) }
      catch { return c.json({ error: 'Invalid rubric', errorCode: 'rubric_plan_invalid' }, 400) }
    }
    const autoRelease = 0
    const sourcesJson = Array.isArray(body?.fuentes) && body.fuentes.length > 0
      ? JSON.stringify(body.fuentes)
      : null
    const unitId = body?.unitId ? String(body.unitId) : null

    await renumberPublishedAssignments(user.sub, cls.grade, cls.group_name, cls.subject)
    const numRow = (await db.query(`
      SELECT COALESCE(MAX(assignment_number), 0) as n FROM published_assignments
      WHERE teacher_id = ? AND grade = ? AND group_name = ? AND subject = ?
    `).get(user.sub, cls.grade, cls.group_name, cls.subject)) as { n: number }
    const assignmentNumber = (numRow?.n ?? 0) + 1
    const numberedTitle = assignmentType === 'qa'
      ? `Preguntas y respuestas ${assignmentNumber}`
      : `Text Analysis ${assignmentNumber}`
    // The teacher's own title is the title; renumbering only rewrites generated ones.
    const customTitle = body?.title ? String(body.title).trim().slice(0, 200) : ''
    const title = customTitle || numberedTitle
    const instructions = String(body.instructions).trim()

    const id = newId()
    await db.run(`
      INSERT INTO published_assignments (
        id, teacher_id, school_id, class_id, grade, group_name, subject,
        title, instructions, due_at, assignment_type, questions, max_score, assignment_number,
        rubric, auto_release, sources, unit_id, rubric_plan
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [id, user.sub, cls.school_id, cls.id, cls.grade, cls.group_name, cls.subject,
        assignmentType === 'upload' ? customTitle || `Tarea ${assignmentNumber}` : title, instructions,
        body.dueAt ?? null, assignmentType, questionsJson, maxScore, assignmentNumber,
        rubric, autoRelease, sourcesJson, unitId, rubricPlan])
    return c.json({
      id, assignment_number: assignmentNumber,
      grade: cls.grade, group_name: cls.group_name, subject: cls.subject,
      assignment_type: assignmentType,
      auto_release: false,
    }, 201)
  })(c)
})

assignmentsRoutes.delete('/assignments/:id', atomicRoute(async (c) => {
  const user = c.get('user')
  await lockPublication(`publications:${user.sub}`)
  const assignmentId = c.req.param('id')
  const row = (await db.query(`
    SELECT id, grade, group_name, subject FROM published_assignments
    WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub)) as { id: string; grade: number; group_name: string; subject: string } | null
  if (!row) return c.json({ error: 'Tarea no encontrada' }, 404)

  // Bulk documents belong to the assignment and must be removed before its FK target.
  await db.run('DELETE FROM bulk_grading_sessions WHERE assignment_id = ?', [assignmentId])
  await db.run('DELETE FROM assignment_submissions WHERE assignment_id = ?', [assignmentId])
  await db.run('DELETE FROM published_assignments WHERE id = ?', [assignmentId])
  await renumberPublishedAssignments(user.sub, row.grade, row.group_name, row.subject)
  return c.json({ ok: true })
}))

assignmentsRoutes.get('/assignments', async (c) => {
  const user = c.get('user')
  const rows = (await db.query(`
    SELECT pa.id, pa.grade, pa.group_name, pa.subject, pa.title, pa.instructions, pa.due_at, pa.created_at,
           pa.assignment_type, pa.max_score, pa.assignment_number,
           (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = pa.id) as submission_count,
           (SELECT COUNT(*) FROM assignment_submissions s
             WHERE s.assignment_id = pa.id
               AND (s.status = 'pending' OR s.released = 0)) as pending_count
    FROM published_assignments pa WHERE pa.teacher_id = ?
    ORDER BY pa.created_at DESC
  `).all(user.sub)) as any[]
  return c.json(rows)
})

assignmentsRoutes.get('/submissions/:id/preview', c => downloadAssignmentFile(c, 'docente', true))

assignmentsRoutes.get('/assignments/:id/submissions', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')
  const assignment = (await db.query(`
    SELECT id, title, subject, grade, group_name, instructions, assignment_type, questions, max_score, rubric, rubric_plan, rubric_version, assignment_number, due_at
    FROM published_assignments
    WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub)) as any
  if (!assignment) return c.json({ error: 'Tarea no encontrada' }, 404)

  const submissions = (await db.query(`
    SELECT s.id, s.content, s.score, s.feedback, s.status, s.submitted_at, s.graded_at,
           s.ai_score, s.ai_feedback, s.grading_method, s.released, s.extra_credit, s.grading_error, s.grading_attempts, s.grading_token, s.draft_version,
           u.nombre, u.apellido, u.id as student_id, f.filename, f.mime_type, f.size_bytes
    FROM assignment_submissions s
    LEFT JOIN assignment_files f ON f.submission_id = s.id
    JOIN users u ON u.id = s.student_id
    WHERE s.assignment_id = ?
    ORDER BY s.submitted_at DESC
  `).all(assignmentId)) as any[]

  // Include every active student in the assignment's class so the teacher can
  // distinguish work that is missing from work that is waiting for review.
  const students = (await db.query(`
    SELECT id, nombre, apellido
    FROM users
    WHERE school_id = (SELECT school_id FROM published_assignments WHERE id = ?)
      AND grade = ? AND group_name = ? AND role = 'estudiante' AND is_active = 1
    ORDER BY apellido, nombre, id
  `).all(assignmentId, assignment.grade, assignment.group_name)) as any[]

  return c.json({
    assignment: {
      ...assignment,
      questions: parseQuestions(assignment.questions),
    },
    students,
    submissions:submissions.map(s => ({...s,...gradingState(assignment,s)})),
  })
})

// AI grade all pending submissions for an assignment
assignmentsRoutes.post('/assignments/:id/ai-grade', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')

  const assignment = (await db.query(`
    SELECT id, title, subject, instructions, assignment_type, questions, max_score, rubric, rubric_plan, rubric_version
    FROM published_assignments WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub)) as any
  if (!assignment) return c.json({ error: 'Tarea no encontrada' }, 404)

  const rubric = assignment.rubric?.trim()
  if (!rubric) return c.json({ error: 'Agrega una rúbrica al crear la tarea para calificar con IA.' }, 400)
  const maxScore = assignment.max_score || 100
  await db.run('UPDATE published_assignments SET rubric = ?, max_score = ? WHERE id = ?', [rubric, maxScore, assignmentId])
  if (assignment.assignment_type === 'upload') {
    await db.run(`UPDATE assignment_submissions SET status = 'pending', grading_attempts = 0,
      grading_error = NULL, grading_started_at = NULL, grading_token = NULL
      WHERE assignment_id = ? AND released = 0`, [assignmentId])
    return c.json({ graded: 0, queued: true, results: [] })
  }

  const questions = parseQuestions(assignment.questions)
  // Anything the teacher has not yet released is fair game: never-graded rows
  // AND existing AI drafts. Restricting this to status='pending' made the
  // endpoint a permanent no-op once submissions were auto-drafted on submit —
  // the teacher was always told "0 entregas evaluadas". Re-running with a
  // revised rubric is the whole point of the button.
  const pending = (await db.query(`
    SELECT s.id, s.content, u.nombre, u.apellido
    FROM assignment_submissions s
    JOIN users u ON u.id = s.student_id
    WHERE s.assignment_id = ? AND s.released = 0
  `).all(assignmentId)) as any[]

  const results: Array<{ submissionId: string; ai_score: number; ai_feedback: string }> = []
  const failures: Array<{ submissionId: string; error: string }> = []
  for (const sub of pending) {
    try {
      const graded = await gradeSubmissionWithAI({
        assignmentType: assignment.assignment_type,
        instructions: assignment.instructions,
        questions,
        rubric,
        rubricPlan: assignment.rubric_plan,
        maxScore,
        submissionContent: sub.content,
        subject: assignment.subject,
        studentName: 'Estudiante',
      })
      const breakdownJson = graded.questionBreakdown ? JSON.stringify(graded.questionBreakdown) : null
      const saved = await db.query(`
        UPDATE assignment_submissions
        SET ai_score = ?, ai_feedback = ?, grading_method = 'ai', status = 'graded',
            question_breakdown = ?, grading_audit = ?, graded_at = ${db.now}, draft_version = ?, grading_error = NULL, grading_attempts = grading_attempts + 1
        WHERE id = ? AND released = 0 AND (SELECT rubric_version FROM published_assignments WHERE id = assignment_submissions.assignment_id) = ? RETURNING id
      `).get(graded.score, graded.feedback, breakdownJson, graded.rubricAudit ?? null, assignment.rubric_version, sub.id, assignment.rubric_version)
      if (!saved) continue
      results.push({ submissionId: sub.id, ai_score: graded.score, ai_feedback: graded.feedback })
    } catch (err) {
      // One bad submission must not abort the batch.
      const message = err instanceof Error ? err.message : String(err)
      console.error(`[teacher/ai-grade] submission=${sub.id} failed:`, err)
      const recorded = await db.query(
        `UPDATE assignment_submissions
         SET grading_error = ?, grading_attempts = grading_attempts + 1
         WHERE id = ? AND released = 0 AND (SELECT rubric_version FROM published_assignments WHERE id = assignment_submissions.assignment_id) = ? RETURNING id`).get(
        message, sub.id, assignment.rubric_version,
      )
      if (!recorded) continue
      failures.push({ submissionId: sub.id, error: message })
    }
  }

  return c.json({ graded: results.length, failed: failures.length, results, failures })
})

// Confirm AI draft (or manual) grade and release to student
assignmentsRoutes.post('/assignments/submissions/:id/confirm', async (c) => {
  const user = c.get('user')
  const submissionId = c.req.param('id')
  const body = await c.req.json().catch(() => null)

  const sub = (await db.query(`
    SELECT s.id, s.ai_score, s.ai_feedback, s.score, s.extra_credit, pa.max_score, pa.teacher_id
    FROM assignment_submissions s
    JOIN published_assignments pa ON pa.id = s.assignment_id
    WHERE s.id = ? AND pa.teacher_id = ?
  `).get(submissionId, user.sub)) as any
  if (!sub) return c.json({ error: 'Entrega no encontrada' }, 404)

  const maxScore = sub.max_score ?? 100
  const extraCredit = body?.extraCredit === undefined ? (sub.extra_credit ?? 0) : body.extraCredit
  if (typeof extraCredit !== 'number' || !Number.isFinite(extraCredit) || extraCredit < 0 || extraCredit > 100) return c.json({ error: 'Crédito extra inválido (0-100)' }, 400)
  let score = body?.score !== undefined ? body.score : (sub.score !== null ? sub.score - (sub.extra_credit ?? 0) : sub.ai_score)
  let feedback = body?.feedback !== undefined ? String(body.feedback) : (sub.ai_feedback ?? null)
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > maxScore) {
    return c.json({ error: `Calificación inválida (0-${maxScore})` }, 400)
  }
  score = Math.round((score + extraCredit) * 100) / 100
  feedback = feedback ? String(feedback).trim() : null

  const saved = await db.query(`
    UPDATE assignment_submissions
    SET score = ?, extra_credit = ?, feedback = ?, status = 'graded', graded_at = ${db.now}, released = 1, grading_token = NULL
    WHERE id = ?
      AND (? = 1 OR (status = 'graded' AND grading_token IS NULL AND ((grading_method = 'manual' AND score IS NOT NULL) OR (ai_score IS NOT NULL AND draft_version = ?))))
      AND (SELECT rubric_version FROM published_assignments WHERE id = assignment_submissions.assignment_id) = ? RETURNING id
  `).get(score, extraCredit, feedback, submissionId, body?.manualOverride === true && typeof body?.score === 'number' ? 1 : 0, body?.rubricVersion ?? 0, body?.rubricVersion ?? 0)
  if (!saved) return c.json({error:'Rubric changed. Reload before publishing.',errorCode:'grade_rubric_changed'},409)
  return c.json({ ok: true, score, feedback, released: true })
})

assignmentsRoutes.patch('/assignments/submissions/:id', async (c) => {
  const user = c.get('user')
  const submissionId = c.req.param('id')
  const body = await c.req.json().catch(() => null)
  if (body?.score === undefined || body?.score === null) {
    return c.json({ error: 'Calificación requerida' }, 400)
  }

  const row = (await db.query(`
    SELECT s.id, pa.max_score FROM assignment_submissions s
    JOIN published_assignments pa ON pa.id = s.assignment_id
    WHERE s.id = ? AND pa.teacher_id = ?
  `).get(submissionId, user.sub)) as any
  if (!row) return c.json({ error: 'Entrega no encontrada' }, 404)

  const maxScore = row.max_score ?? 100
  const score = Math.round(Number(body.score))
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > maxScore) {
    return c.json({ error: `Calificación inválida (0-${maxScore})` }, 400)
  }

  const release = body.release !== false
  await db.run(`
    UPDATE assignment_submissions
    SET score = ?, feedback = ?, status = 'graded', graded_at = ${db.now},
        grading_method = 'manual', released = ?, ai_score = NULL, ai_feedback = NULL, extra_credit = 0, grading_token = NULL
    WHERE id = ?
  `, [score, body.feedback ? String(body.feedback) : null, release ? 1 : 0, submissionId])
  return c.json({ ok: true, released: release })
})

// Bulk publish all AI-drafted (or any scored) submissions for an assignment
assignmentsRoutes.post('/assignments/:id/publish-all', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')
  const body = await c.req.json().catch(() => ({}))

  const assignment = (await db.query(`
    SELECT id, max_score FROM published_assignments WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub)) as any
  if (!assignment) return c.json({ error: 'Tarea no encontrada' }, 404)

  const maxScore = assignment.max_score ?? 100
  const overrides: Record<string, { score?: number; feedback?: string }> = body?.overrides ?? {}

  const candidates = (await db.query(`
    SELECT id, draft_version, ai_score, ai_feedback, score, feedback, extra_credit
    FROM assignment_submissions
    WHERE assignment_id = ? AND released = 0
      AND (ai_score IS NULL OR draft_version = (SELECT rubric_version FROM published_assignments WHERE id = assignment_submissions.assignment_id)) AND (ai_score IS NOT NULL OR (status = 'graded' AND score IS NOT NULL))
  `).all(assignmentId)) as any[]

  let published = 0
  for (const sub of candidates) {
    const ov = overrides[sub.id]
    const rawScore = ov?.score !== undefined
      ? Number(ov.score)
      : sub.ai_score == null ? sub.score : sub.ai_score + (sub.extra_credit ?? 0)
    const score = Math.round(Number(rawScore) * 100) / 100
    if (Number.isNaN(score) || score < 0 || score > maxScore + (sub.extra_credit ?? 0)) continue
    const feedback = ov?.feedback ?? sub.ai_feedback ?? sub.feedback ?? null
    const saved = await db.query(`
      UPDATE assignment_submissions
      SET score = ?, feedback = ?, status = 'graded', graded_at = ${db.now}, released = 1, grading_token = NULL, grading_method = COALESCE(grading_method, 'ai')
      WHERE id = ? AND released = 0 AND status = 'graded' AND (ai_score IS NULL OR (draft_version = ? AND draft_version = (SELECT rubric_version FROM published_assignments WHERE id = assignment_submissions.assignment_id)))
    RETURNING id`).get(score, feedback, sub.id, sub.draft_version)
    if (saved) published++
  }

  return c.json({ ok: true, published })
})

// Export assignment grades as CSV data
assignmentsRoutes.get('/assignments/:id/csv', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')

  const assignment = (await db.query(`
    SELECT id, title, subject, grade, group_name, max_score, assignment_number,
           assignment_type, questions
    FROM published_assignments WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub)) as any
  if (!assignment) return c.json({ error: 'Tarea no encontrada' }, 404)

  const submissions = (await db.query(`
    SELECT u.nombre, u.apellido, s.content, s.score, s.feedback, s.status, s.released,
           s.ai_score, s.ai_feedback, s.grading_method, s.grading_error,
           s.question_breakdown, s.submitted_at
    FROM assignment_submissions s
    JOIN users u ON u.id = s.student_id
    WHERE s.assignment_id = ?
    ORDER BY u.apellido, u.nombre
  `).all(assignmentId)) as any[]

  let questions: Array<{ text: string }> = []
  if (assignment.questions) {
    try { questions = JSON.parse(assignment.questions) } catch { questions = [] }
  }

  const esc = csvCell
  const today = new Date().toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const fmtDate = (unix: number | null) =>
    unix ? new Date(unix * 1000).toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''

  // The teacher's own review UI reads score/feedback only once released and
  // ai_score/ai_feedback as the draft — a CSV built the same way exported a
  // blank cell for every ungraded-but-drafted submission, which is most of
  // them, since drafting happens automatically on submit. Export whatever
  // grade actually exists, released or not, and say which kind it is.
  const answerText = (s: any) => {
    if (assignment.assignment_type !== 'qa') return s.content ?? ''
    try {
      const { answers } = JSON.parse(s.content) as { answers: string[] }
      return questions
        .map((q, i) => `P${i + 1}: ${q.text} → ${answers[i]?.trim() || '(sin respuesta)'}`)
        .join(' | ')
    } catch {
      return s.content ?? ''
    }
  }

  const breakdownText = (json: string | null) => {
    if (!json) return ''
    try {
      const qs = JSON.parse(json) as Array<{ question: string; score: number; maxPoints: number }>
      return qs.map((q) => `${q.question}: ${q.score}/${q.maxPoints}`).join(' | ')
    } catch {
      return ''
    }
  }

  const hasBreakdown = submissions.some((s) => s.question_breakdown)

  const header = [
    `Clase:,${esc(`${assignment.grade}° de secundaria - Sección ${assignment.group_name}`)}`,
    `Materia:,${esc(assignment.subject)}`,
    `Tarea:,${esc(assignment.title)}`,
    `Puntaje máximo:,${assignment.max_score}`,
    `Fecha de exportación:,${today}`,
    '',
    [
      'Alumno', 'Calificación', 'Puntaje máximo', 'Porcentaje', 'Estado',
      'Método', 'Fecha de entrega', 'Respuesta del alumno',
      ...(hasBreakdown ? ['Desglose por pregunta'] : []),
      'Observaciones',
    ].join(','),
  ]

  const rows = submissions.map((s: any) => {
    const name = esc(`${s.apellido}, ${s.nombre}`)
    const effectiveScore = s.score !== null ? s.score : s.ai_score
    const effectiveFeedback = s.feedback !== null ? s.feedback : s.ai_feedback
    const score = effectiveScore !== null ? effectiveScore : ''
    const pct = effectiveScore !== null ? `${Math.round((effectiveScore / assignment.max_score) * 100)}%` : ''
    const status = s.released === 1
      ? 'Publicado'
      : s.score !== null
        ? 'Calificado manualmente (sin publicar)'
        : s.ai_score !== null
          ? 'Borrador IA (sin publicar)'
          : s.grading_error
            ? 'Error de calificación'
            : 'Pendiente'
    const method = s.grading_method === 'ai' ? 'IA' : s.grading_method === 'manual' ? 'Manual' : ''
    const date = fmtDate(s.submitted_at)
    const answer = esc(answerText(s))
    const fb = esc(effectiveFeedback)
    const cols = [
      name, score, assignment.max_score, pct, esc(status), esc(method), esc(date), answer,
      ...(hasBreakdown ? [esc(breakdownText(s.question_breakdown))] : []),
      fb,
    ]
    return cols.join(',')
  })

  const filename = `calificaciones_${assignment.subject.replace(/\s+/g, '_')}_${assignment.group_name}_${assignment.grade}grado.csv`
  return c.json({ csv: [...header, ...rows].join('\n'), filename })
})

// ── Pedagogy endpoints ──────────────────────────────────────────────────────

assignmentsRoutes.get('/submissions/:id/file', c => downloadAssignmentFile(c, 'docente'))

assignmentsRoutes.post('/assignments/:id/release-selected', async c => {
  const body = await c.req.json().catch(() => null)
  const ids = body?.submissionIds
  if (!Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every(id => typeof id === 'string')) {
    return c.json({error:'Invalid submission selection',errorCode:'grade_invalid_selection'},400)
  }
  const rows = await db.query(`UPDATE assignment_submissions
    SET score = CASE WHEN grading_method = 'manual' THEN score
                     ELSE ROUND(CAST(ai_score + COALESCE(extra_credit, 0) AS NUMERIC), 2) END,
        feedback = CASE WHEN grading_method = 'manual' THEN feedback ELSE ai_feedback END,
        graded_at = ${db.now}, grading_token = NULL, released = 1
    WHERE id IN (${ids.map(() => '?').join(',')}) AND released = 0 AND status = 'graded'
    AND ((grading_method = 'manual' AND score IS NOT NULL) OR (ai_score IS NOT NULL AND draft_version = ?))
    AND assignment_id IN (SELECT id FROM published_assignments WHERE id = ? AND teacher_id = ? AND rubric_version = ?)
    RETURNING id`).all(...ids,body.rubricVersion ?? 0,c.req.param('id'),c.get('user').sub,body.rubricVersion ?? 0)
  return c.json({published:rows.length})
})
