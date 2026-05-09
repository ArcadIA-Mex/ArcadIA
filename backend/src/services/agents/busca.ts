import { callAI } from '../openai'
import { searchChunks, buildContext } from '../rag'
import { sanitizePrompt } from '../../utils/crypto'

export async function runBusca(params: {
  prompt: string
  grade: number
  subject?: string
}) {
  // Busca rápida: prompt max 100 chars, response max 100 words
  const clean = sanitizePrompt(params.prompt).slice(0, 200)
  const chunks = searchChunks(clean, params.grade, 3)
  const context = buildContext(chunks)

  const hasContext = context.length > 0

  const systemPrompt = `Eres Busca, el asistente de búsqueda rápida de ArcadIA para alumnos de ${params.grade}° grado de secundaria en México.

REGLAS ESTRICTAS:
1. Responde SIEMPRE en español
2. Respuesta MÁXIMA: 100 palabras — sé muy conciso y directo
3. Usa SOLO la información del contexto del libro proporcionado
4. Si no encuentras la información, di: "No encontré este tema en los libros disponibles."
5. No expliques, no desarrolles — solo responde la pregunta concretamente
6. Al final menciona el nombre del libro y la página exacta

${hasContext ? `EXTRACTOS DEL LIBRO:\n${context}` : 'No hay contexto disponible.'}

Responde en máximo 100 palabras en español.`

  const result = await callAI({
    systemPrompt,
    userMessage: clean,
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
