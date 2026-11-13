import { callAI } from './openai'
import { normalizeSubject } from './subjects'
import { errorName, log } from '../utils/logger'

/** The AI pedagogy pipeline behind /teacher/pedagogy: label prompts with concepts, cluster them, explain misconceptions and suggest what to reteach. */

// ── Cluster severity derived from accurate reask rate + student count ─────────────────────────
export function computeSeverity(reaskRate: number, studentCount: number): 'high' | 'medium' | 'low' {
  if (reaskRate >= 50 || (studentCount >= 5 && reaskRate >= 30)) return 'high'
  if (reaskRate >= 25 || studentCount >= 4) return 'medium'
  return 'low'
}

// ── Step 1: AI assigns concept labels to prompts — cheap, structured, low tokens ─────────────
export async function labelConceptsBatch(
  promptItems: Array<{ shortId: string; subject: string | null; prompt: string }>
): Promise<Map<string, string>> {
  const lines = promptItems
    .map(p => `${p.shortId}|${p.subject ?? 'sin materia'}|${p.prompt.slice(0, 150)}`)
    .join('\n')

  const result = await callAI({
    systemPrompt: `Eres un clasificador de conceptos educativos para secundaria SEP México.
REGLA CLAVE: agrupa prompts sobre el MISMO TEMA bajo un concepto idéntico y breve (2-3 palabras máx).
- "explica X", "no entendí X", "cuáles son las causas de X", "quiénes participaron en X" → TODOS reciben el MISMO concepto: "X"
- Solo crea conceptos distintos si el tema central es diferente (ej: "fotosíntesis" vs "cadena alimenticia")
- NO incluyas verbos ni calificativos como prefijo: "causas de", "protagonistas de", "explicación de" NO son parte del concepto
- El concepto debe ser el SUSTANTIVO del tema, no la forma de la pregunta
- Devuelve SOLO un JSON array válido, sin texto adicional.`,
    userMessage: `Clasifica con el MISMO concepto corto todos los prompts que traten el mismo tema central.\nFormato de entrada: id|materia|consulta\n\n${lines}\n\nDevuelve: [{"id":"p0","concept":"nombre del tema"},...]`,
    maxTokens: 800,
    temperature: 0,
  })

  const map = new Map<string, string>()
  let parseFailure: string | undefined
  try {
    const jsonMatch = result.text.match(/\[[\s\S]*\]/)
    if (jsonMatch) {
      const labels = JSON.parse(jsonMatch[0]) as Array<{ id: string; concept: string }>
      for (const l of labels) {
        if (l.id && l.concept) map.set(l.id, l.concept.toLowerCase().trim().slice(0, 80))
      }
    }
  } catch (err) {
    parseFailure = errorName(err)
  }
  if (map.size === 0 && promptItems.length > 0) {
    // Without labels there are no clusters, so the teacher sees an empty analysis.
    log.warn('pedagogy.labels_empty', { prompts: promptItems.length, replyChars: result.text.length, reason: parseFailure ? 'unparseable_reply' : 'no_labels_in_reply', errorClass: parseFailure })
  }

  // Post-process: merge over-specific labels into their shorter root concept.
  // e.g., "causas revolución francesa" → "revolución francesa" (if that root also exists)
  const concepts = [...new Set(map.values())]
  const normStr = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, '').trim()
  const mergeMap = new Map<string, string>()
  const sorted = concepts.slice().sort((a, b) => a.length - b.length)
  for (let i = 0; i < sorted.length; i++) {
    const root = sorted[i]
    const rootWords = normStr(root).split(/\s+/).filter(w => w.length > 3)
    if (rootWords.length === 0) continue
    for (let j = i + 1; j < sorted.length; j++) {
      const specific = sorted[j]
      if (mergeMap.has(specific)) continue
      const specWords = normStr(specific).split(/\s+/).filter(w => w.length > 3)
      if (rootWords.every(rw => specWords.includes(rw))) {
        mergeMap.set(specific, root)
      }
    }
  }
  for (const [id, concept] of map) {
    const merged = mergeMap.get(concept)
    if (merged) map.set(id, merged)
  }

  return map
}

// ── Step 2: In-memory clustering with accurate counts — AI never counts ────────────────────────
export interface ClusterItem {
  student_id: string; nombre: string; apellido: string
  grade: number; group_name: string; prompt: string; response_preview: string
}

export interface ConceptCluster {
  concept: string; subject_normalized: string | null
  student_count: number; prompt_count: number; reask_count: number; reask_rate: number
  severity: 'high' | 'medium' | 'low'
  example_pairs: Array<{ q: string; a: string }>
}

export function buildConceptClusters(
  prompts: any[],
  conceptLabels: Map<string, string>,
  teacherSubjectNames: string[]
): { clusters: ConceptCluster[]; itemsMap: Map<string, ClusterItem[]> } {
  const clusterMap = new Map<string, { subjectNormalized: string | null; items: ClusterItem[] }>()

  for (const p of prompts) {
    const concept = conceptLabels.get(p.shortId)
    if (!concept) continue
    if (!clusterMap.has(concept)) {
      clusterMap.set(concept, {
        subjectNormalized: normalizeSubject(p.subject ?? null, teacherSubjectNames),
        items: [],
      })
    }
    clusterMap.get(concept)!.items.push({
      student_id: p.student_id, nombre: p.nombre, apellido: p.apellido,
      grade: p.grade, group_name: p.group_name,
      prompt: p.prompt, response_preview: p.response_preview ?? '',
    })
  }

  const clusters: ConceptCluster[] = []
  const itemsMap = new Map<string, ClusterItem[]>()

  for (const [concept, data] of clusterMap) {
    const promptCount = data.items.length
    const perStudent = new Map<string, number>()
    for (const item of data.items) {
      perStudent.set(item.student_id, (perStudent.get(item.student_id) ?? 0) + 1)
    }
    const studentCount = perStudent.size
    // Re-ask count: for each student, every prompt after their first is a re-ask
    const reaskCount = Array.from(perStudent.values()).reduce((sum, n) => sum + Math.max(0, n - 1), 0)
    const reaskRate = promptCount > 0 ? Math.round((reaskCount / promptCount) * 100) : 0

    clusters.push({
      concept,
      subject_normalized: data.subjectNormalized,
      student_count: studentCount,
      prompt_count: promptCount,
      reask_count: reaskCount,
      reask_rate: reaskRate,
      severity: computeSeverity(reaskRate, studentCount),
      example_pairs: data.items.slice(0, 2).map(i => ({
        q: i.prompt.slice(0, 120),
        a: i.response_preview.slice(0, 100),
      })),
    })
    itemsMap.set(concept, data.items)
  }

  return { clusters, itemsMap }
}

// ── Step 3a: AI articulates misconceptions — given pre-counted data, never counts ────────────
export async function articulateMisconceptions(
  clusters: ConceptCluster[], contextStr: string
): Promise<{ misconceptions: Map<string, { misconception: string; suggestion: string }>; mondayOpener: string }> {
  const clusterLines = clusters.map((c, i) => {
    const pairs = c.example_pairs.map(p => `   P: "${p.q}" → R: "${p.a}"`).join('\n')
    return `${i + 1}. Concepto: "${c.concept}" | ${c.subject_normalized ?? 'sin materia'} | ${c.student_count} alumnos | ${c.prompt_count} consultas | ${c.reask_rate}% re-preguntas | severidad: ${c.severity}\n${pairs}`
  }).join('\n\n')

  const result = await callAI({
    systemPrompt: `Eres un analista pedagógico para docentes de secundaria (SEP México, reforma 2022). Los conteos de alumnos y consultas son datos verificados — NO los inventes ni los modifiques. Tu único rol es describir el malentendido específico y sugerir una acción concreta. Devuelve SOLO JSON válido.`,
    userMessage: `Contexto del docente: ${contextStr}

CLUSTERS VERIFICADOS (datos exactos):
${clusterLines}

Devuelve:
{
  "misconceptions": [
    {
      "concept": "nombre exacto del concepto",
      "misconception": "descripción específica del malentendido en 1-2 oraciones",
      "suggestion": "acción concreta para el docente, máx 20 palabras"
    }
  ],
  "monday_opener": "1-2 oraciones para abrir la clase del lunes basadas en estas dudas"
}`,
    maxTokens: 900,
    temperature: 0.2,
  })

  const map = new Map<string, { misconception: string; suggestion: string }>()
  let mondayOpener = ''
  try {
    const jsonMatch = result.text.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0])
      for (const m of (parsed.misconceptions ?? [])) {
        if (m.concept && m.misconception) map.set(m.concept, { misconception: m.misconception, suggestion: m.suggestion ?? '' })
      }
      mondayOpener = parsed.monday_opener ?? ''
    }
  } catch (err) {
    log.warn('pedagogy.misconceptions_unparsed', { clusters: clusters.length, replyChars: result.text.length, errorClass: errorName(err) })
  }
  return { misconceptions: map, mondayOpener }
}

// ── Step 3b: RAG-grounded prescriptions for high/medium clusters ──────────────────────────────
export async function generatePrescriptions(clusters: ConceptCluster[], grade: number): Promise<Map<string, string>> {
  const { searchChunks, buildContext } = await import('./rag')
  const result = new Map<string, string>()
  const targets = clusters.filter(c => c.severity !== 'low').slice(0, 3)

  for (const cluster of targets) {
    try {
      const chunks = (await searchChunks(cluster.concept, grade, 3))
      const context = buildContext(chunks)
      const r = await callAI({
        systemPrompt: `Eres un diseñador de actividades pedagógicas para secundaria SEP México. Genera un plan de intervención breve, específico y accionable. Responde en español, máx 120 palabras.`,
        userMessage: `Concepto: "${cluster.concept}" | Materia: ${cluster.subject_normalized ?? 'General'} | Alumnos: ${cluster.student_count}
${context ? `\nContenido del libro de texto:\n${context.slice(0, 700)}\n` : ''}
Genera:
1. Pregunta diagnóstica de apertura
2. Actividad de 8-10 min para corregir la confusión
3. Pregunta de cierre para verificar comprensión`,
        maxTokens: 280,
        temperature: 0.3,
      })
      result.set(cluster.concept, r.text.trim())
    } catch (err) {
      // An AI failure was already logged as ai.failed; this records which step lost its output.
      log.warn('pedagogy.prescription_failed', { grade, severity: cluster.severity, errorClass: errorName(err) })
    }
  }
  return result
}

// ── Compute concept-level rephrasers from clusters ────────────────────────────────────────────
export function computeConceptRephrasers(clusters: ConceptCluster[], itemsMap: Map<string, ClusterItem[]>): any[] {
  const rephrasers: any[] = []
  const seen = new Set<string>()

  for (const cluster of clusters) {
    const items = itemsMap.get(cluster.concept) ?? []
    const perStudent = new Map<string, { count: number; nombre: string; apellido: string; grade: number; group_name: string }>()
    for (const item of items) {
      if (!perStudent.has(item.student_id)) {
        perStudent.set(item.student_id, { count: 0, nombre: item.nombre, apellido: item.apellido, grade: item.grade, group_name: item.group_name })
      }
      perStudent.get(item.student_id)!.count++
    }
    for (const [studentId, info] of perStudent) {
      const key = `${studentId}|${cluster.concept}`
      if (info.count >= 3 && !seen.has(key)) {
        seen.add(key)
        rephrasers.push({
          id: studentId, nombre: info.nombre, apellido: info.apellido,
          grade: info.grade, group_name: info.group_name,
          concept: cluster.concept, subject: cluster.subject_normalized, rephrase_count: info.count,
        })
      }
    }
  }
  return rephrasers
}
