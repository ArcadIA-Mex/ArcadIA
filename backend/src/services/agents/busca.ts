import { callAI } from '../openai'
import { quickSearchChunks, buildContext } from '../rag'
import { looksEnglish, translateToSpanish } from '../queryExpander'
import { sanitizePrompt } from '../../utils/crypto'

export async function runBusca(params: {
  prompt: string
  grade: number
  subject?: string
  topic?: string
}) {
  const clean = sanitizePrompt(params.prompt).slice(0, 200)
  // `params.subject` used to be accepted but never passed to search — every
  // query ran grade-wide unscoped. See rag.ts's quickSearchChunks/robustSubjectSearch.
  // `topic` (the specific unit page) further anchors retrieval — see explica.ts.
  const searchQuery = params.topic ? `${params.topic} ${clean}` : clean
  const chunks = await quickSearchChunks(searchQuery, params.grade, 4, params.subject)
  const context = buildContext(chunks)

  const hasContext = context.length > 0
  const isPrepa = params.grade >= 10

  const gradeLabel = isPrepa
    ? { 10: 'Cuarto semestre de preparatoria', 11: 'Quinto semestre de preparatoria', 12: 'Sexto semestre de preparatoria' }[params.grade] ?? 'preparatoria'
    : `${params.grade}° grado de secundaria`

  const nivelRef = isPrepa ? `${gradeLabel}` : `${params.grade}° de secundaria`

  const topicAnchor = params.topic
    ? `\nTEMA ACTUAL DE LA PÁGINA: "${params.topic}". El estudiante está viendo esta página específica — responde en ese contexto en lugar del sentido más genérico posible de la consulta.`
    : ''

  const systemPrompt = `Eres Busca, el asistente de búsqueda rápida de ArcadIA para alumnos de ${gradeLabel} en México.
${topicAnchor}
REGLAS ESTRICTAS:
1. Responde SIEMPRE en español
2. Respuesta MÁXIMA: 100 palabras — sé muy conciso y directo
3. Usa SOLO la información del contexto del libro proporcionado
4. Si no encuentras la información, di: "No encontré este tema en los libros disponibles."
5. No expliques, no desarrolles — solo responde la pregunta concretamente
6. Al final menciona el nombre del libro y la página exacta

MANEJO DE CONSULTAS CORTAS Y CON ERRORES:
- El alumno puede escribir 2-3 palabras con errores ortográficos o sin acentos
- Infiere el tema educativo que más probablemente buscan según el grado escolar
- Si la consulta es ambigua, responde sobre el tema más relevante para ${nivelRef}
- No menciones que hubo errores ortográficos en tu respuesta

${hasContext ? `EXTRACTOS DEL LIBRO:\n${context}` : 'No hay contexto disponible.'}

Responde en máximo 100 palabras en español.`

  // See explica.ts for why the message itself is translated rather than
  // relying on the system prompt's "always respond in Spanish" instruction.
  const userMessage = looksEnglish(clean) ? await translateToSpanish(clean) : clean

  const result = await callAI({
    systemPrompt,
    userMessage,
    maxTokens: 200,
    temperature: 0.2,
  })

  const source = chunks[0]

  return {
    respuesta: result.text,
    fuente: source ? { libro: source.bookTitle, materia: source.subject, pagina: source.pageApprox } : null,
    tokensUsed: result.tokensUsed,
  }
}
