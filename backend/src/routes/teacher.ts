import { Hono } from 'hono'
import { db } from '../db/client'
import { authMiddleware, requireRole, type AppEnv } from '../middleware/auth'
import { newId } from '../utils/id'
import { callAI } from '../services/openai'
import { normalizeText } from '../services/queryExpander'
import { renumberPublishedQuizzes } from '../services/publishedQuizzes'
import { renumberPublishedAssignments } from '../services/publishedAssignments'
import {
  defaultAssignmentType,
  gradeSubmissionWithAI,
  gradeDocumentWithAI,
  parseQuestions,
  type AssignmentType,
  type AssignmentQuestion,
} from '../services/assignmentGrading'
import {
  extractTextFromDocument,
  truncateForAI,
} from '../services/documentParser'

export const teacherRoutes = new Hono<AppEnv>()
teacherRoutes.use('*', authMiddleware)
teacherRoutes.use('*', requireRole('docente', 'admin'))

// Classes
teacherRoutes.get('/classes', async (c) => {
  const user = c.get('user')
  const weekAgo = Math.floor(Date.now() / 1000) - 7 * 86400

  const rows = db.query(`
    SELECT c.id, c.grade, c.group_name, c.subject, c.is_active, c.created_at,
           c.day_of_week, c.start_time, c.end_time,
           COUNT(DISTINCT u.id) as student_count
    FROM classes c
    LEFT JOIN users u ON u.school_id = c.school_id AND u.grade = c.grade
      AND u.group_name = c.group_name AND u.role = 'estudiante' AND u.is_active = 1
    WHERE c.teacher_id = ? AND c.is_active = 1
    GROUP BY c.id
    ORDER BY c.day_of_week, c.start_time
  `).all(user.sub) as any[]

  // Attach weekly usage stats per class, scoped to the class subject
  const enriched = rows.map((cls: any) => {
    const weeklyRows = db.query(`
      SELECT COUNT(*) as prompts_week, COUNT(DISTINCT p.user_id) as active_week
      FROM prompt_logs p JOIN users u ON p.user_id = u.id
      WHERE p.school_id = ? AND u.grade = ? AND u.group_name = ?
        AND u.role = 'estudiante' AND p.created_at >= ?
        AND p.subject IS NOT NULL AND LOWER(p.subject) LIKE ?
    `).get(user.schoolId, cls.grade, cls.group_name, weekAgo, `%${cls.subject.toLowerCase().slice(0, 6)}%`) as any
    return {
      ...cls,
      prompts_week: weeklyRows?.prompts_week ?? 0,
      active_week: weeklyRows?.active_week ?? 0,
    }
  })

  return c.json(enriched)
})

teacherRoutes.post('/classes', async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (!body?.grade || !body?.group_name || !body?.subject) {
    return c.json({ error: 'Grado, grupo y materia son requeridos' }, 400)
  }
  if (![6, 7, 8, 10, 11, 12].includes(Number(body.grade))) {
    return c.json({ error: 'Grado inválido' }, 400)
  }
  const id = newId()
  db.run(`
    INSERT INTO classes (id, teacher_id, school_id, grade, group_name, subject)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [id, user.sub, user.schoolId, Number(body.grade), String(body.group_name).trim(), String(body.subject).trim()])
  return c.json({ id }, 201)
})

// Monitor — live feed of student prompts (restricted to teacher's assigned classes + subjects)
teacherRoutes.get('/monitor', async (c) => {
  const user = c.get('user')
  const grade = c.req.query('grade')
  const group = c.req.query('group')
  const agent = c.req.query('agent')
  const limit = Math.min(Number(c.req.query('limit') ?? 50), 100)

  // Build per-class subject map for post-filtering
  const teacherClasses = db.query(
    `SELECT grade, group_name, subject FROM classes WHERE teacher_id = ? AND is_active = 1`
  ).all(user.sub) as any[]
  const classSubjectMap = new Map<string, string[]>()
  for (const cls of teacherClasses) {
    const key = `${cls.grade}-${cls.group_name}`
    if (!classSubjectMap.has(key)) classSubjectMap.set(key, [])
    classSubjectMap.get(key)!.push(cls.subject as string)
  }

  let query = `
    SELECT p.id, p.agent, p.subject, p.prompt, p.response_preview, p.created_at,
           u.nombre, u.apellido, u.grade, u.group_name
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE p.school_id = ? AND u.role = 'estudiante'
    AND EXISTS (
      SELECT 1 FROM classes c
      WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
    )
  `
  const params: any[] = [user.schoolId, user.sub]

  if (grade) { query += ' AND u.grade = ?'; params.push(Number(grade)) }
  if (group) { query += ' AND u.group_name = ?'; params.push(group) }
  if (agent) { query += ' AND p.agent = ?'; params.push(agent) }
  // Fetch extra rows to account for subject filtering
  query += ' ORDER BY p.created_at DESC LIMIT ?'
  params.push(limit * 4)

  const rows = db.query(query).all(...params) as any[]

  // Keep only prompts whose subject maps to this teacher's subject for that class
  const filtered = rows.filter(row => {
    const subjects = classSubjectMap.get(`${row.grade}-${row.group_name}`) ?? []
    if (subjects.length === 0 || !row.subject) return false
    return normalizeSubject(row.subject, subjects) !== null
  }).slice(0, limit)

  return c.json(filtered)
})

// Trends — keyword extraction and usage analytics
teacherRoutes.get('/trends', async (c) => {
  const user = c.get('user')
  const grade = c.req.query('grade')
  const now = Math.floor(Date.now() / 1000)
  const fromParam = c.req.query('from')
  const toParam = c.req.query('to')
  const days = Math.min(Number(c.req.query('days') ?? 7), 90)
  const since = fromParam ? Number(fromParam) : now - days * 86400
  const until = toParam ? Number(toParam) : now

  const group = c.req.query('group')

  const classFilter = `EXISTS (
    SELECT 1 FROM classes c
    WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
  )`

  let gradeFilter = ''
  const params: any[] = [user.schoolId, user.sub, since, until]
  if (grade) { gradeFilter = 'AND u.grade = ?'; params.push(Number(grade)) }
  if (group) { gradeFilter += ' AND u.group_name = ?'; params.push(group) }

  const timeFilter = `p.school_id = ? AND ${classFilter} AND p.created_at >= ? AND p.created_at <= ?`

  const agentStats = db.query(`
    SELECT p.agent, COUNT(*) as count
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} ${gradeFilter}
    GROUP BY p.agent ORDER BY count DESC
  `).all(...params) as any[]

  const subjectStats = db.query(`
    SELECT p.subject, COUNT(*) as count
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} AND p.subject IS NOT NULL ${gradeFilter}
    GROUP BY p.subject ORDER BY count DESC LIMIT 10
  `).all(...params) as any[]

  const hourlyUsage = db.query(`
    SELECT strftime('%H', datetime(p.created_at, 'unixepoch', 'localtime')) as hour, COUNT(*) as count
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} ${gradeFilter}
    GROUP BY hour ORDER BY hour
  `).all(...params) as any[]

  const dailyUsage = db.query(`
    SELECT strftime('%Y-%m-%d', datetime(p.created_at, 'unixepoch', 'localtime')) as day, COUNT(*) as count
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} ${gradeFilter}
    GROUP BY day ORDER BY day
  `).all(...params) as any[]

  // All prompts for keyword extraction (all subjects — for general view)
  const allPromptTexts = db.query(`
    SELECT p.prompt FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} ${gradeFilter}
    ORDER BY p.created_at DESC LIMIT 200
  `).all(...params) as any[]

  let teacherClassesSQL = `SELECT DISTINCT grade, group_name, subject FROM classes WHERE teacher_id = ? AND is_active = 1`
  const teacherClassesParams: any[] = [user.sub]
  if (grade) { teacherClassesSQL += ' AND grade = ?'; teacherClassesParams.push(Number(grade)) }
  if (group) { teacherClassesSQL += ' AND group_name = ?'; teacherClassesParams.push(group) }
  const teacherClasses = db.query(teacherClassesSQL).all(...teacherClassesParams) as any[]
  const teacherSubjectList = [...new Set(teacherClasses.map((r: any) => r.subject as string))]

  // Subject-scoped prompts — for keywords and unit stats
  const scopedPromptRows = db.query(`
    SELECT p.id, p.prompt, p.subject, u.grade
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} AND p.subject IS NOT NULL ${gradeFilter}
    ORDER BY p.created_at DESC LIMIT 300
  `).all(...params) as any[]

  const scopedPrompts = scopedPromptRows.filter((r: any) =>
    normalizeSubject(r.subject, teacherSubjectList) !== null
  )

  // Keywords scoped to teacher's subjects only
  const keywords = extractKeywords(scopedPrompts.map((r: any) => r.prompt))

  const byGrade = db.query(`
    SELECT u.grade, COUNT(*) as count
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} ${gradeFilter}
    GROUP BY u.grade ORDER BY u.grade
  `).all(...params) as any[]

  const subjectStatsByGrade = db.query(`
    SELECT u.grade, p.subject, COUNT(*) as count
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} AND p.subject IS NOT NULL ${gradeFilter}
    GROUP BY u.grade, p.subject ORDER BY u.grade, count DESC
  `).all(...params) as any[]

  // Only keep subjects that map to one of the teacher's canonical subjects
  const normMap = new Map<string, number>()
  for (const row of subjectStats) {
    const ns = normalizeSubject(row.subject, teacherSubjectList)
    if (ns) normMap.set(ns, (normMap.get(ns) ?? 0) + row.count)
  }
  const subjectStatsNormalized = Array.from(normMap.entries())
    .map(([subject, count]) => ({ subject, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10)

  // ── Unit stats: match subject-scoped prompts against TOC units ──
  // Get all units for the grade (no subject filter — TOC subjects use book titles like
  // "De lo Humano y lo Comunitario", not subject names like "Historia"). We already
  // scope prompts to the teacher's subject, so cross-subject noise is avoided.
  const unitStatsMap = new Map<string, number>()
  const unitStopSet = new Set([
    'de','la','el','en','que','los','las','del','sus','una','con','por','para',
    'sobre','entre','como','más','sin','durante','también','este','esta','estos','estas',
    'the','and','for','with','from','this','that','its',
  ])

  // Collect all grades we need
  const gradesNeeded = new Set<number>()
  for (const cls of teacherClasses) {
    if (grade && cls.grade !== Number(grade)) continue
    gradesNeeded.add(cls.grade)
  }

  // Build a single map: grade → all TOC units (across all books for that grade)
  const gradeUnitsMap = new Map<number, Array<{ unit_name: string; words: string[] }>>()
  for (const g of gradesNeeded) {
    const tocUnits = db.query(
      `SELECT DISTINCT unit_name FROM toc_items WHERE grade = ? ORDER BY item_order`
    ).all(g) as any[]

    const parsed = tocUnits
      .map((u: any) => ({
        unit_name: u.unit_name as string,
        // Build word-boundary regexes for each meaningful keyword in the unit name.
        // Using \b ensures "evolucion" won't match inside "revolucion".
        patterns: (u.unit_name as string)
          .toLowerCase()
          .normalize('NFD').replace(/[̀-ͯ]/g, '')
          .replace(/[^a-z0-9\s]/g, '')
          .split(/\s+/)
          .filter((w: string) => w.length > 6 && !unitStopSet.has(w))
          .map((w: string) => new RegExp(`\\b${w}\\b`)),
      }))
      .filter((u: { unit_name: string; patterns: RegExp[] }) => u.patterns.length > 0)

    gradeUnitsMap.set(g, parsed)
  }

  for (const cls of teacherClasses) {
    if (grade && cls.grade !== Number(grade)) continue

    const units = gradeUnitsMap.get(cls.grade) ?? []
    if (units.length === 0) continue

    const clsPrompts = scopedPrompts.filter((p: any) =>
      p.grade === cls.grade && normalizeSubject(p.subject, [cls.subject]) !== null
    )
    if (clsPrompts.length === 0) continue

    let unmatchedCount = 0
    const matchedIds = new Set<string>()

    for (const unit of units as Array<{ unit_name: string; patterns: RegExp[] }>) {
      const matched = clsPrompts.filter((p: any) => {
        const text = (p.prompt as string).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
        return unit.patterns.some((rx: RegExp) => rx.test(text))
      })
      if (matched.length > 0) {
        unitStatsMap.set(unit.unit_name, (unitStatsMap.get(unit.unit_name) ?? 0) + matched.length)
        matched.forEach((p: any) => matchedIds.add(p.id))
      }
    }

    // Count prompts that didn't match any unit as "Otros temas"
    unmatchedCount = clsPrompts.filter((p: any) => !matchedIds.has(p.id)).length
    if (unmatchedCount > 0) {
      unitStatsMap.set('Otros temas', (unitStatsMap.get('Otros temas') ?? 0) + unmatchedCount)
    }
  }

  const unitStats = Array.from(unitStatsMap.entries())
    .map(([unit_name, count]) => ({ unit_name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)

  return c.json({ agentStats, subjectStats, subjectStatsNormalized, subjectStatsByGrade, hourlyUsage, dailyUsage, keywords, byGrade, unitStats })
})

function extractKeywords(prompts: string[]): Array<{ word: string; count: number }> {
  const stopWords = new Set([
    'de','la','el','en','que','y','a','los','del','se','las','un','por','con','una','su','para','es','al','lo',
    'como','más','pero','sus','le','ya','o','este','sí','porque','esta','entre','cuando','muy','sin','sobre',
    'también','me','hasta','hay','donde','quien','desde','todo','nos','durante','todos','uno','les','ni',
    'contra','otros','ese','eso','ante','ellos','e','esto','mí','antes','algunos','qué','unos','yo','otro',
    'otras','otra','él','tanto','esa','estos','mucho','quienes','nada','muchos','cual','poco','ella','estar',
    'estas','algunas','algo','nosotros','mi','mis','tú','te','ti','tu','tus','vosotros','vosotras','os',
    'mío','mía','míos','mías','tuyo','tuya','tuyos','tuyas','suyo','suya','suyos','suyas','nuestro','nuestra',
    'nuestros','nuestras','vuestro','vuestra','vuestros','vuestras','esos','esas','aunque','si',
    // Query meta-words — student phrasing, not topic content
    'explica','explícame','explícala','explícalo','explícame','explique','explicame','explicalo','explicala',
    'dime','cuáles','cuales','puedes','favor','ayuda','qué','cómo','cuál','cuándo','dónde','fueron','pasó',
    'son','fue','han','tiene','hacer','decir','saber','quiero','necesito','puede','pueden','entendí',
    'entendi','entender','entiendo','entiende','entiendes','entienden',
    'dame','busca','resume','destaca','planifica','principales','importante','importancia',
    'explique','resumen','definición','definicion','concepto','conceptos','información','informacion',
    'significa','ejemplo','ejemplos','diferencia','diferencias','relación','relacion',
    'puedo','podrias','podrías','manera','forma','simple','fácil','facil','otra','nuevo','nuevamente',
    'protagonistas','características','participantes','quiénes','quienes',
    'cuales','cuáles','ocurrió','ocurrio','sucedió','sucedio','pasaron',
  ])

  const freq = new Map<string, number>()
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, '')

  for (const p of prompts) {
    const allWords = norm(p.toLowerCase()).replace(/[¿?¡!.,;:()\[\]"'«»]/g, '').split(/\s+/)

    // Bigrams: both words must be non-stop, length > 3
    for (let i = 0; i < allWords.length - 1; i++) {
      const w1 = allWords[i], w2 = allWords[i + 1]
      if (w1.length > 3 && w2.length > 3 && !stopWords.has(w1) && !stopWords.has(w2)) {
        const bigram = `${w1} ${w2}`
        freq.set(bigram, (freq.get(bigram) ?? 0) + 1)
      }
    }

    // Single words only if > 6 chars and not a stop word
    for (const w of allWords) {
      if (w.length > 6 && !stopWords.has(w)) {
        freq.set(w, (freq.get(w) ?? 0) + 1)
      }
    }
  }

  // Build result, preferring bigrams — suppress single words that are substrings of an existing bigram
  const sorted = Array.from(freq.entries())
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => {
      const aIsPhrase = a.word.includes(' ') ? 1 : 0
      const bIsPhrase = b.word.includes(' ') ? 1 : 0
      if (bIsPhrase !== aIsPhrase) return bIsPhrase - aIsPhrase
      return b.count - a.count
    })

  const bigramWords = new Set(
    sorted.filter(r => r.word.includes(' ')).flatMap(r => r.word.split(' '))
  )

  return sorted
    .filter(r => r.word.includes(' ') || !bigramWords.has(r.word))
    .slice(0, 20)
}

// ── Subject normalization — maps student free-text to teacher's canonical subject ──────────────
function normalizeSubject(raw: string | null, canonicals: string[]): string | null {
  if (!raw || canonicals.length === 0) return null
  const norm = (s: string) =>
    s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, '').trim()
  const normRaw = norm(raw)
  for (const c of canonicals) { if (norm(c) === normRaw) return c }
  for (const c of canonicals) {
    const nc = norm(c)
    if (normRaw.includes(nc) || nc.includes(normRaw)) return c
  }
  const rawWords = normRaw.split(/\s+/).filter(w => w.length > 3)
  for (const c of canonicals) {
    const cWords = norm(c).split(/\s+/).filter(w => w.length > 3)
    if (rawWords.some(w => cWords.includes(w))) return c
  }
  return null
}

// ── Cluster severity derived from accurate reask rate + student count ─────────────────────────
function computeSeverity(reaskRate: number, studentCount: number): 'high' | 'medium' | 'low' {
  if (reaskRate >= 50 || (studentCount >= 5 && reaskRate >= 30)) return 'high'
  if (reaskRate >= 25 || studentCount >= 4) return 'medium'
  return 'low'
}

// ── Step 1: AI assigns concept labels to prompts — cheap, structured, low tokens ─────────────
async function labelConceptsBatch(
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
  try {
    const jsonMatch = result.text.match(/\[[\s\S]*\]/)
    if (jsonMatch) {
      const labels = JSON.parse(jsonMatch[0]) as Array<{ id: string; concept: string }>
      for (const l of labels) {
        if (l.id && l.concept) map.set(l.id, l.concept.toLowerCase().trim().slice(0, 80))
      }
    }
  } catch {}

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
interface ClusterItem {
  student_id: string; nombre: string; apellido: string
  grade: number; group_name: string; prompt: string; response_preview: string
}

interface ConceptCluster {
  concept: string; subject_normalized: string | null
  student_count: number; prompt_count: number; reask_count: number; reask_rate: number
  severity: 'high' | 'medium' | 'low'
  example_pairs: Array<{ q: string; a: string }>
}

function buildConceptClusters(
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
async function articulateMisconceptions(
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
  } catch {}
  return { misconceptions: map, mondayOpener }
}

// ── Step 3b: RAG-grounded prescriptions for high/medium clusters ──────────────────────────────
async function generatePrescriptions(clusters: ConceptCluster[], grade: number): Promise<Map<string, string>> {
  const { searchChunks, buildContext } = await import('../services/rag')
  const result = new Map<string, string>()
  const targets = clusters.filter(c => c.severity !== 'low').slice(0, 3)

  for (const cluster of targets) {
    try {
      const chunks = searchChunks(cluster.concept, grade, 3)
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
    } catch {}
  }
  return result
}

// ── Compute concept-level rephrasers from clusters ────────────────────────────────────────────
function computeConceptRephrasers(clusters: ConceptCluster[], itemsMap: Map<string, ClusterItem[]>): any[] {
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

// Prompt limits
teacherRoutes.get('/limits', async (c) => {
  const user = c.get('user')
  const grade = c.req.query('grade')
  const group = c.req.query('group')
  const rows = db.query(`
    SELECT * FROM prompt_limits
    WHERE school_id = ? AND (grade = ? OR grade IS NULL) AND (group_name = ? OR group_name IS NULL)
    ORDER BY grade, group_name
  `).all(user.schoolId, grade ? Number(grade) : null, group ?? null) as any[]
  return c.json(rows)
})

teacherRoutes.put('/limits', async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (!body) return c.json({ error: 'Datos requeridos' }, 400)

  const existing = db.query(`
    SELECT id FROM prompt_limits
    WHERE school_id = ? AND grade = ? AND group_name = ? AND student_id IS NULL
  `).get(user.schoolId, body.grade ?? null, body.groupName ?? null) as any

  if (existing) {
    db.run(`
      UPDATE prompt_limits SET daily_limit = ?, busca_daily_limit = ?, is_enabled = ?, updated_by = ?, updated_at = unixepoch()
      WHERE id = ?
    `, [body.dailyLimit ?? 30, body.buscaDailyLimit ?? 10, body.isEnabled ? 1 : 0, user.sub, existing.id])
  } else {
    db.run(`
      INSERT INTO prompt_limits (id, school_id, grade, group_name, daily_limit, busca_daily_limit, is_enabled, updated_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [newId(), user.schoolId, body.grade ?? null, body.groupName ?? null,
        body.dailyLimit ?? 30, body.buscaDailyLimit ?? 10, body.isEnabled ? 1 : 0, user.sub])
  }
  return c.json({ ok: true })
})

// Key concepts
teacherRoutes.get('/concepts', async (c) => {
  const user = c.get('user')
  const rows = db.query(`
    SELECT * FROM key_concepts WHERE teacher_id = ? ORDER BY grade, subject
  `).all(user.sub) as any[]
  return c.json(rows.map(r => ({ ...r, concepts: JSON.parse(r.concepts) })))
})

teacherRoutes.put('/concepts', async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (!body?.grade || !body?.subject || !Array.isArray(body?.concepts)) {
    return c.json({ error: 'Grado, materia y conceptos requeridos' }, 400)
  }
  const concepts = body.concepts.map((c: any) => String(c).trim()).filter(Boolean).slice(0, 20)

  const existing = db.query(`
    SELECT id FROM key_concepts WHERE teacher_id = ? AND grade = ? AND subject = ? AND (group_name = ? OR group_name IS NULL)
  `).get(user.sub, body.grade, body.subject, body.groupName ?? null) as any

  if (existing) {
    db.run('UPDATE key_concepts SET concepts = ?, updated_at = unixepoch() WHERE id = ?',
      [JSON.stringify(concepts), existing.id])
  } else {
    db.run(`INSERT INTO key_concepts (id, teacher_id, school_id, grade, group_name, subject, concepts)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [newId(), user.sub, user.schoolId, body.grade, body.groupName ?? null, body.subject, JSON.stringify(concepts)])
  }
  return c.json({ ok: true })
})

/** Parse pipe-delimited MCQ lines from AI; fixes "PREGUNTA 1" shifted into opciones. */
function parseQuizLines(raw: string) {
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

    while (opciones.length < 4) opciones.push('Opción ' + String.fromCharCode(65 + opciones.length))
    opciones = opciones.slice(0, 4)

    if (!respuesta && opciones[0]) respuesta = opciones[0]
    if (pregunta.length > 5 && opciones.every((o) => o.length > 0)) {
      results.push({ pregunta, opciones, respuesta, explicacion })
    }
  }
  return results
}

function isTopicAsQuestion(pregunta: string, topic: string): boolean {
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

type QuizLang = 'es' | 'en'

function looksLikeRealQuestion(pregunta: string, lang: QuizLang): boolean {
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
const EXACT_SCIENCE_TOPIC_RE = /fracci|número|calculo|geometr|perímetro|área|ángulo|ecuaci|fórmula|operaci|potenci|raiz|logaritm|trigon|integral|derivad/

function isExactScience(subject: string, topic?: string): boolean {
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
function looksLikeNumericalQuestion(pregunta: string, opciones: string[], lang: QuizLang): boolean {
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
function isTooSimpleForSecondarySchool(pregunta: string, opciones: string[]): boolean {
  if (!TRIVIAL_ARITHMETIC_RE.test(pregunta)) return false
  if (/\b\d{2,}\b/.test(pregunta)) return false          // two-digit numbers → not trivial
  if (/\d\s*\/\s*\d/.test(pregunta)) return false         // fraction → not trivial
  if (/°|cm\b|km\b|mm\b|kg\b|\bml\b/i.test(pregunta)) return false  // units → not trivial
  return true
}

function buildQuizSystemPrompt(
  numQ: number,
  topic: string,
  subject: string,
  grade: number,
  context: string,
  lang: QuizLang,
): string {
  const exactScience = isExactScience(subject, topic)

  if (lang === 'en') {
    const exactScienceBlock = exactScience ? `
EXACT SCIENCES — OPERATIONAL EXERCISES REQUIRED:
- FORBIDDEN question types: "What is…?", "Describe…", "Explain…", "What is the difference between…?"
- REQUIRED: every question must contain specific numeric values and ask the student to calculate or solve.
- SECONDARY SCHOOL LEVEL REQUIRED: NEVER generate elementary arithmetic drills (e.g. 7+5, 9×6, 3×4). All exercises must require secondary-school knowledge: algebra, fractions, geometry, ratios, multi-step reasoning, or numbers greater than 20.
- Use verbs: Calculate, Solve, Find, Determine, Compute, Simplify.
- All four options must be NUMBERS or MATHEMATICAL EXPRESSIONS — never text definitions.
- Every question must present a DIFFERENT exercise with distinct numeric data (no repeated arithmetic).
- Valid example: If a triangle has angles of 47° and 83°, what is the missing angle?|30°|50°|70°|90°|50°|Interior angles sum to 180°. 180 − 47 − 83 = 50°.
` : ''

    return `You create multiple-choice quizzes for Mexican secondary school (grades 6-8).
SUBJECT LOCK: ${subject} — every question MUST be about this subject only. Do NOT generate questions about any other subject, even if other topics appear in the source text.
${exactScienceBlock}
The SOURCE below is in Spanish from the official textbook. Generate exactly ${numQ} questions in ENGLISH only.

RULES:
- Use ONLY facts from the Spanish SOURCE (translate faithfully; do not invent).
- Every question must be directly about ${subject}. Reject any question that belongs to a different subject area.
- The topic "${topic}" is a hint only — NEVER use the topic alone as the question text.
- Each question must be a complete English interrogative sentence ending with ?
- One line per question, fields separated by |
- Column 1: question text in English
- Columns 2-5: four distinct English options
- Column 6: exact text of the correct option (copied from columns 2-5)
- Column 7: brief explanation citing the book${exactScience ? ' (include the calculation steps)' : ''}

${exactScience
  ? 'Valid example line:\nIf a triangle has angles of 47° and 83°, what is the third angle?|30°|50°|70°|90°|50°|Interior angles sum to 180°. 180 − 47 − 83 = 50°.'
  : 'Valid example line:\nWhat is reading comprehension according to the textbook?|Only reading aloud|Memorizing without understanding|Interpreting ideas using prior knowledge|Ignoring context|Interpreting ideas using prior knowledge|The textbook defines it as interpreting the text using ideas from the text and the reader.'}

Format: question|optionA|optionB|optionC|optionD|correct_answer|explanation

SPANISH TEXTBOOK SOURCE (${subject}, grade ${grade}):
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
- Ejemplo válido: ¿Cuánto mide el ángulo que falta si un triángulo tiene ángulos de 47° y 83°?|30°|50°|70°|90°|50°|La suma de ángulos interiores es 180°. 180 − 47 − 83 = 50°.
` : ''

  return `Eres un generador de exámenes para secundaria en México.
MATERIA EXCLUSIVA: ${subject} — TODAS las preguntas deben ser de esta materia únicamente. Está PROHIBIDO generar preguntas de cualquier otra materia aunque aparezcan palabras relacionadas en el texto.
${exactScienceBlockEs}
Genera exactamente ${numQ} preguntas de opción múltiple en español.

REGLAS OBLIGATORIAS:
- Usa ÚNICAMENTE información del CONTEXTO del libro (no inventes datos ajenos al texto).
- Cada pregunta debe ser claramente sobre ${subject}. Descarta cualquier pregunta que pertenezca a otra materia.
- El tema "${topic}" es solo referencia: NUNCA lo pongas como pregunta.${exactScience ? '' : ' Cada pregunta debe ser una oración interrogativa completa en español (ej. ¿Qué es la comprensión lectora según el texto?).'}
- Una línea por pregunta, campos separados por |
- Columna 1: enunciado de la pregunta${exactScience ? ' (con valores numéricos específicos)' : ' (con signos ¿? o forma interrogativa clara)'}
- Columnas 2-5: cuatro opciones DISTINTAS${exactScience ? ', todas valores numéricos o expresiones matemáticas' : ' y plausibles'}
- Columna 6: texto EXACTO de la opción correcta (copiado de columnas 2-5)
- Columna 7: ${exactScience ? 'procedimiento de cálculo paso a paso' : 'explicación breve en español según el libro'}

Formato: pregunta|opciónA|opciónB|opciónC|opciónD|respuesta_correcta|${exactScience ? 'procedimiento' : 'explicación'}

CONTEXTO DEL LIBRO (${subject}, grado ${grade}):
${context}`
}

function fixCorrectAnswer(q: {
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

function sanitizeQuizQuestions(
  questions: Array<{ pregunta: string; opciones: string[]; respuesta: string; explicacion: string }>,
  topic: string,
  lang: QuizLang,
  subject?: string,
) {
  const exactScience = subject ? isExactScience(subject, topic) : false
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
    // Deduplicate within this generation pass (prevents "7+5" appearing twice)
    .filter((q) => {
      const key = normalizeText(q.pregunta)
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

type QuizQuestion = { pregunta: string; opciones: string[]; respuesta: string; explicacion: string }

/**
 * Build a vocabulary set from the PDF chunks retrieved for this topic+subject.
 * Uses ALL retrieved chunks — the RAG has already filtered these for topic
 * relevance via scoreChunksForTopic(). A second vocabulary-based filter would
 * be redundant and breaks edge cases where the teacher's terminology doesn't
 * exactly match the book's (e.g., "ángulo recto" vs. chunks that say "ángulos").
 */
function buildContextVocabulary(
  chunks: import('../services/rag').RagChunk[],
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
function filterOffTopicQuestions(
  questions: QuizQuestion[],
  chunks: import('../services/rag').RagChunk[],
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

// ── Class notes & materials ───────────────────────────────────────────────

// GET /api/teacher/class-notes/:classId?date=YYYY-MM-DD
teacherRoutes.get('/class-notes/:classId', async (c) => {
  const user = c.get('user')
  const classId = c.req.param('classId')
  const dateFilter = c.req.query('date')

  const cls = db.query(`SELECT id FROM classes WHERE id = ? AND teacher_id = ? AND is_active = 1`).get(classId, user.sub) as any
  if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)

  const whereClause = dateFilter
    ? `n.class_id = ? AND n.teacher_id = ? AND n.note_date = ?`
    : `n.class_id = ? AND n.teacher_id = ?`
  const params: any[] = dateFilter ? [classId, user.sub, dateFilter] : [classId, user.sub]

  const rows = db.query(`
    SELECT n.id, n.class_id, n.note_date, n.content, n.created_at, n.updated_at
    FROM class_notes n
    WHERE ${whereClause}
    ORDER BY n.note_date DESC
  `).all(...params) as any[]

  const notes = rows.map((n) => {
    const files = db.query(`
      SELECT id, note_id, filename, mime_type, file_size, created_at
      FROM class_note_files WHERE note_id = ? ORDER BY created_at ASC
    `).all(n.id) as any[]
    return { ...n, files }
  })

  return c.json(notes)
})

// PUT /api/teacher/class-notes/:classId — upsert note text for a date
teacherRoutes.put('/class-notes/:classId', async (c) => {
  const user = c.get('user')
  const classId = c.req.param('classId')
  const body = await c.req.json().catch(() => null)
  if (!body?.note_date) return c.json({ error: 'note_date requerido' }, 400)

  const cls = db.query(`SELECT id FROM classes WHERE id = ? AND teacher_id = ? AND is_active = 1`).get(classId, user.sub) as any
  if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)

  const existing = db.query(`SELECT id FROM class_notes WHERE class_id = ? AND teacher_id = ? AND note_date = ?`)
    .get(classId, user.sub, body.note_date) as any

  if (existing) {
    db.run(`UPDATE class_notes SET content = ?, updated_at = unixepoch() WHERE id = ?`, [body.content ?? '', existing.id])
    return c.json({ id: existing.id, updated: true })
  }

  const id = newId()
  db.run(`INSERT INTO class_notes (id, class_id, teacher_id, note_date, content) VALUES (?, ?, ?, ?, ?)`,
    [id, classId, user.sub, body.note_date, body.content ?? ''])
  return c.json({ id, updated: false }, 201)
})

// POST /api/teacher/class-notes/:classId/files — attach a file (base64) to a note
teacherRoutes.post('/class-notes/:classId/files', async (c) => {
  const user = c.get('user')
  const classId = c.req.param('classId')
  const body = await c.req.json().catch(() => null)
  if (!body?.note_date || !body?.filename || !body?.file_data) {
    return c.json({ error: 'note_date, filename y file_data son requeridos' }, 400)
  }
  if (body.file_data.length > 14_000_000) { // ~10 MB in base64
    return c.json({ error: 'Archivo demasiado grande (máx 10 MB)' }, 413)
  }

  const cls = db.query(`SELECT id FROM classes WHERE id = ? AND teacher_id = ? AND is_active = 1`).get(classId, user.sub) as any
  if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)

  let noteId: string
  const existing = db.query(`SELECT id FROM class_notes WHERE class_id = ? AND teacher_id = ? AND note_date = ?`)
    .get(classId, user.sub, body.note_date) as any
  if (existing) {
    noteId = existing.id
  } else {
    noteId = newId()
    db.run(`INSERT INTO class_notes (id, class_id, teacher_id, note_date, content) VALUES (?, ?, ?, ?, '')`,
      [noteId, classId, user.sub, body.note_date])
  }

  const fileId = newId()
  const approxSize = Math.round(body.file_data.length * 0.75)
  db.run(`INSERT INTO class_note_files (id, note_id, class_id, teacher_id, filename, mime_type, file_size, file_data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [fileId, noteId, classId, user.sub, body.filename, body.mime_type ?? null, approxSize, body.file_data])

  return c.json({ id: fileId, note_id: noteId, filename: body.filename, mime_type: body.mime_type ?? null, file_size: approxSize }, 201)
})

// GET /api/teacher/class-note-files/:fileId — fetch file data for viewing/download
teacherRoutes.get('/class-note-files/:fileId', async (c) => {
  const user = c.get('user')
  const fileId = c.req.param('fileId')
  const file = db.query(`SELECT id, filename, mime_type, file_data FROM class_note_files WHERE id = ? AND teacher_id = ?`)
    .get(fileId, user.sub) as any
  if (!file) return c.json({ error: 'Archivo no encontrado' }, 404)
  return c.json(file)
})

// DELETE /api/teacher/class-note-files/:fileId — remove a file attachment
teacherRoutes.delete('/class-note-files/:fileId', async (c) => {
  const user = c.get('user')
  const fileId = c.req.param('fileId')
  const file = db.query(`SELECT id FROM class_note_files WHERE id = ? AND teacher_id = ?`).get(fileId, user.sub) as any
  if (!file) return c.json({ error: 'Archivo no encontrado' }, 404)
  db.run('DELETE FROM class_note_files WHERE id = ?', [fileId])
  return c.json({ ok: true })
})

teacherRoutes.get('/book-context', async (c) => {
  const grade = Number(c.req.query('grade'))
  const subject = c.req.query('subject')
  if (!grade || !subject) {
    return c.json({ error: 'Grado y materia requeridos' }, 400)
  }
  const { getSubjectChunkCount, getSubjectBooks } = await import('../services/rag')
  const chunkCount = getSubjectChunkCount(grade, subject)
  const books = getSubjectBooks(grade, subject)
  const toc = db.query(`
    SELECT unit_name, page_number, book_title, item_order
    FROM toc_items
    WHERE grade = ? AND subject = ?
    ORDER BY item_order ASC
  `).all(grade, subject) as Array<{ unit_name: string; page_number: number | null; book_title: string; item_order: number }>

  return c.json({ chunkCount, books, toc })
})

// Quiz generation — grounded in ingested textbook for grade + subject
teacherRoutes.post('/quiz', async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!body?.topic || !body?.grade || !body?.subject) {
    return c.json({ error: 'Tema, grado y materia son requeridos' }, 400)
  }
  const user = c.get('user')
  const topic = String(body.topic).trim()
  const grade = Number(body.grade)
  const subject = String(body.subject).trim()
  const { searchChunksForSubjectQuiz, buildContext, getSubjectChunkCount } = await import('../services/rag')

  const chunkCount = getSubjectChunkCount(grade, subject)
  if (chunkCount === 0) {
    return c.json({
      error: `No hay contenido del libro para ${subject} en este grado. Pide al administrador que ingrese los PDF de la materia.`,
    }, 400)
  }

  // ── Topic-in-corpus validation ─────────────────────────────────────────────
  // Fetch all TOC units for this subject. If none are loaded (import-indices
  // hasn't run yet), skip the check so we don't block all generation.
  // When the TOC is present, every meaningful word (≥4 chars) in the topic
  // must appear in at least one unit name (accent-insensitive via normalizeText).
  // Zero overlap means the topic is out of scope: return 422 with the actual
  // unit list so the teacher can pick a valid topic from the same response body.
  const allTocUnits = db.query(
    'SELECT unit_name FROM toc_items WHERE grade = ? AND subject = ? ORDER BY item_order',
  ).all(grade, subject) as { unit_name: string }[]

  if (allTocUnits.length > 0) {
    const topicNorm = normalizeText(topic)
    const topicWords = topicNorm.split(/\s+/).filter((w) => w.length >= 4)

    if (topicWords.length > 0) {
      const topicInToc = allTocUnits.some((row) => {
        const unitNorm = normalizeText(row.unit_name)
        return topicWords.some((w) => unitNorm.includes(w))
      })

      if (!topicInToc) {
        const availableTopics = allTocUnits
          .map((r) => r.unit_name.trim())
          .filter((n) => !n.startsWith(' '))
          .slice(0, 15)
        return c.json({
          error: `"${topic}" no está en el índice del libro de ${subject}. Elige un tema de la lista.`,
          topicNotFound: true,
          availableTopics,
        }, 422)
      }
    }
  }

  // Compute topic terms early so the pre-generation relevance check and the
  // post-generation filter oracle both use the same normalized word list.
  const topicTerms = normalizeText(topic)
    .split(/\s+/)
    .filter((w) => w.length >= 4)

  const chunks = await searchChunksForSubjectQuiz(topic, grade, subject, 10)
  if (chunks.length === 0) {
    return c.json({
      error: 'No se encontró contenido del libro para ese tema. Prueba en español (ej. «comprensión lectora») o palabras del libro.',
    }, 400)
  }

  // Pre-generation guard: if none of the retrieved chunks contain any word from
  // the topic name, the RAG returned completely unrelated content (e.g. triangle
  // inequality chunks when the teacher asked for "Fracciones"). Abort here with
  // a clear message rather than generating contaminated questions.
  if (topicTerms.length > 0) {
    const onTopicCount = chunks.filter((c) => {
      const content = normalizeText(c.content)
      return topicTerms.some((t) => content.includes(t))
    }).length
    if (onTopicCount === 0) {
      return c.json({
        error: `El libro no tiene contenido directo sobre "${topic}". Puede que use otra terminología. Prueba reformular el tema.`,
      }, 400)
    }
  }

  const context = buildContext(chunks)
  const books = [...new Set(chunks.map((ch) => ch.bookTitle))]
  const numQ = Math.min(Math.max(Number(body.questions ?? 5), 3), 10)
  // Ask the AI for more than needed so filtering losses don't short-change the
  // teacher. After all filters run we trim back to numQ before returning.
  const askFor = Math.min(numQ + 3, 13)
  const maxTok = Math.max(1600, askFor * 220)
  const lang: QuizLang = body.language === 'en' ? 'en' : 'es'

  // Cross-generation deduplication: collect stems of every question already
  // published by this teacher for this grade+subject. Generated questions that
  // match any of these stems are removed before the result is returned.
  const publishedRows = db.query(`
    SELECT questions FROM published_quizzes
    WHERE teacher_id = ? AND grade = ? AND subject = ?
    ORDER BY created_at DESC LIMIT 20
  `).all(user.sub, grade, subject) as { questions: string }[]

  const publishedStems = new Set<string>()
  for (const row of publishedRows) {
    try {
      const qs = JSON.parse(row.questions) as Array<{ pregunta: string }>
      for (const q of qs) {
        if (q?.pregunta) publishedStems.add(normalizeText(q.pregunta))
      }
    } catch {}
  }

  const deduplicateAgainstPublished = (qs: QuizQuestion[]) =>
    publishedStems.size > 0
      ? qs.filter((q) => !publishedStems.has(normalizeText(q.pregunta)))
      : qs

  const result = await callAI({
    systemPrompt: buildQuizSystemPrompt(askFor, topic, subject, grade, context, lang),
    userMessage: lang === 'en'
      ? `Book topic / unit: ${topic}`
      : `Tema o unidad del libro: ${topic}`,
    maxTokens: maxTok,
    temperature: 0.35,
  })

  let questions = deduplicateAgainstPublished(filterOffTopicQuestions(
    sanitizeQuizQuestions(parseQuizLines(result.text), topic, lang, subject),
    chunks,
    topicTerms,
  ))

  if (questions.length < numQ) {
    const retryLang = lang === 'en' ? 'English' : 'español'
    const retry = await callAI({
      systemPrompt: `${buildQuizSystemPrompt(askFor, topic, subject, grade, context, lang)}

Generate ${askFor} distinct questions. Output language: ${retryLang} only.`,
      userMessage: lang === 'en'
        ? `Generate ${askFor} questions about: ${topic}`
        : `Genera ${askFor} preguntas sobre: ${topic}`,
      maxTokens: maxTok,
      temperature: 0.3,
    })
    const retryQuestions = deduplicateAgainstPublished(filterOffTopicQuestions(
      sanitizeQuizQuestions(parseQuizLines(retry.text), topic, lang, subject),
      chunks,
      topicTerms,
    ))
    // Merge: keep valid questions from both passes (retry fills gaps, first pass isn't discarded)
    const seen = new Set(questions.map((q) => normalizeText(q.pregunta)))
    for (const q of retryQuestions) {
      if (!seen.has(normalizeText(q.pregunta))) {
        questions = [...questions, q]
        seen.add(normalizeText(q.pregunta))
      }
      if (questions.length >= numQ) break
    }
  }

  if (questions.length === 0) {
    return c.json({
      error: lang === 'en'
        ? 'Could not generate valid questions from the book. Try another topic or regenerate.'
        : 'No se pudieron generar preguntas válidas desde el libro. Prueba otro tema o regenera.',
    }, 422)
  }

  // Trim to the count the teacher actually requested (the buffer may have
  // produced more after filtering losses are absorbed by the extra questions).
  questions = questions.slice(0, numQ)

  return c.json({
    questions,
    topic,
    grade,
    subject,
    books,
    chunkCount: chunks.length,
    language: lang,
  })
})

function getTeacherClass(teacherId: string, classId: string) {
  return db.query(`
    SELECT id, grade, group_name, subject, school_id FROM classes
    WHERE id = ? AND teacher_id = ? AND is_active = 1
  `).get(classId, teacherId) as { id: string; grade: number; group_name: string; subject: string; school_id: string } | null
}

// Publish quiz to a class (students in that grade + group see it)
teacherRoutes.post('/quizzes/publish', async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (!body?.classId || !Array.isArray(body?.questions) || body.questions.length === 0) {
    return c.json({ error: 'Clase y preguntas son requeridos' }, 400)
  }
  const cls = getTeacherClass(user.sub, String(body.classId))
  if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)

  renumberPublishedQuizzes(user.sub, cls.grade, cls.group_name, cls.subject)

  const numRow = db.query(`
    SELECT COALESCE(MAX(quiz_number), 0) as n FROM published_quizzes
    WHERE teacher_id = ? AND grade = ? AND group_name = ? AND subject = ?
  `).get(user.sub, cls.grade, cls.group_name, cls.subject) as { n: number }
  const quizNumber = (numRow?.n ?? 0) + 1
  const title = `Quiz ${quizNumber}`
  const id = newId()
  try {
    db.run(`
      INSERT INTO published_quizzes (id, teacher_id, school_id, class_id, grade, group_name, subject, title, questions, quiz_number)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [id, user.sub, cls.school_id, cls.id, cls.grade, cls.group_name, cls.subject,
        title, JSON.stringify(body.questions), quizNumber])
  } catch (err) {
    console.error('[quizzes/publish]', err)
    return c.json({ error: 'No se pudo guardar el quiz. Reinicia el servidor backend para aplicar migraciones.' }, 500)
  }
  return c.json({ id, quiz_number: quizNumber, grade: cls.grade, group_name: cls.group_name, subject: cls.subject }, 201)
})

teacherRoutes.get('/quizzes', async (c) => {
  const user = c.get('user')
  const rows = db.query(`
    SELECT id, grade, group_name, subject, title, quiz_number, created_at,
           (SELECT COUNT(*) FROM quiz_attempts qa WHERE qa.quiz_id = published_quizzes.id) as attempt_count
    FROM published_quizzes WHERE teacher_id = ?
    ORDER BY created_at DESC
  `).all(user.sub) as any[]
  return c.json(rows)
})

teacherRoutes.get('/quiz-history', async (c) => {
  const user = c.get('user')
  const grade = c.req.query('grade')
  const group = c.req.query('group')
  const subject = c.req.query('subject')
  const studentId = c.req.query('studentId')
  const quizId = c.req.query('quizId')

  if (grade && group && subject) {
    renumberPublishedQuizzes(user.sub, Number(grade), group, subject)
  }

  const quizConds = ['pq.teacher_id = ?']
  const quizParams: unknown[] = [user.sub]
  if (grade) { quizConds.push('pq.grade = ?'); quizParams.push(Number(grade)) }
  if (group) { quizConds.push('pq.group_name = ?'); quizParams.push(group) }
  if (subject) { quizConds.push('pq.subject = ?'); quizParams.push(subject) }
  if (quizId) { quizConds.push('pq.id = ?'); quizParams.push(quizId) }

  const quizzes = db.query(`
    SELECT pq.id, pq.title, pq.grade, pq.group_name, pq.subject, pq.quiz_number, pq.created_at,
           COUNT(qa.id) as attempt_count
    FROM published_quizzes pq
    LEFT JOIN quiz_attempts qa ON qa.quiz_id = pq.id
    WHERE ${quizConds.join(' AND ')}
    GROUP BY pq.id
    ORDER BY pq.created_at DESC
  `).all(...quizParams) as any[]

  const attemptConds = ['pq.teacher_id = ?']
  const attemptParams: unknown[] = [user.sub]
  if (grade) { attemptConds.push('pq.grade = ?'); attemptParams.push(Number(grade)) }
  if (group) { attemptConds.push('pq.group_name = ?'); attemptParams.push(group) }
  if (subject) { attemptConds.push('pq.subject = ?'); attemptParams.push(subject) }
  if (studentId) { attemptConds.push('qa.student_id = ?'); attemptParams.push(studentId) }
  if (quizId) { attemptConds.push('pq.id = ?'); attemptParams.push(quizId) }

  const attempts = db.query(`
    SELECT qa.id, qa.quiz_id, qa.student_id, qa.score, qa.total, qa.submitted_at,
           u.nombre as student_nombre, u.apellido as student_apellido,
           pq.title as quiz_title, pq.subject, pq.grade, pq.group_name, pq.quiz_number
    FROM quiz_attempts qa
    JOIN published_quizzes pq ON pq.id = qa.quiz_id
    JOIN users u ON u.id = qa.student_id
    WHERE ${attemptConds.join(' AND ')}
    ORDER BY qa.submitted_at DESC
  `).all(...attemptParams) as any[]

  return c.json({ quizzes, attempts })
})

teacherRoutes.delete('/quizzes/:id', async (c) => {
  const user = c.get('user')
  const quizId = c.req.param('id')
  const row = db.query(`
    SELECT id, grade, group_name, subject FROM published_quizzes
    WHERE id = ? AND teacher_id = ?
  `).get(quizId, user.sub) as { id: string; grade: number; group_name: string; subject: string } | null
  if (!row) return c.json({ error: 'Quiz no encontrado' }, 404)
  db.run('DELETE FROM quiz_attempts WHERE quiz_id = ?', [quizId])
  db.run('DELETE FROM published_quizzes WHERE id = ?', [quizId])
  renumberPublishedQuizzes(user.sub, row.grade, row.group_name, row.subject)
  return c.json({ ok: true })
})

teacherRoutes.delete('/quiz-attempts/:id', async (c) => {
  const user = c.get('user')
  const attemptId = c.req.param('id')
  const row = db.query(`
    SELECT qa.id FROM quiz_attempts qa
    JOIN published_quizzes pq ON pq.id = qa.quiz_id
    WHERE qa.id = ? AND pq.teacher_id = ?
  `).get(attemptId, user.sub)
  if (!row) return c.json({ error: 'Intento no encontrado' }, 404)
  db.run('DELETE FROM quiz_attempts WHERE id = ?', [attemptId])
  return c.json({ ok: true })
})

// Generate assignment structure from a natural language teacher prompt
teacherRoutes.post('/assignments/generate', async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!body?.prompt) {
    return c.json({ error: 'Se requiere un prompt descriptivo.' }, 400)
  }
  const prompt = String(body.prompt).trim()
  const subject = body.subject ? String(body.subject).trim() : ''
  const grade = body.grade ? Number(body.grade) : null

  const systemPrompt = `You are an expert teacher assistant that generates structured school assignments.
The teacher will describe in natural language what kind of assignment they want.
You must return a JSON object (and nothing else) with this structure:
{
  "assignmentType": "qa" | "comprehension",
  "title": "short descriptive title (optional, can be empty string)",
  "instructions": "clear instructions for students in Spanish",
  "suggestedMaxScore": number (1-100, based on number of questions × points each),
  "questions": [
    { "text": "question text in Spanish", "points": number }
  ]
}

Rules:
- Use "qa" for structured questions (MCQ, open-ended, fill-in, short answer, analysis).
- Use "comprehension" for reading comprehension or essay-style assignments (questions array can be empty).
- Write all content in Spanish unless the subject is English/Inglés.
- For MCQ questions, include the 4 options in the question text like: "¿Cuál es...? A) ... B) ... C) ... D) ..."
- Make questions age-appropriate for the grade level${grade ? ` (grade ${grade})` : ''}.
${subject ? `- Subject: ${subject}.` : ''}
- Points per question should reflect difficulty (default 5 each if not specified).
- suggestedMaxScore = sum of all question points.
- Return ONLY valid JSON. No markdown, no explanation.`

  const result = await callAI({
    systemPrompt,
    userMessage: prompt,
    maxTokens: 1800,
    temperature: 0.4,
  })

  let parsed: any
  try {
    const cleaned = result.text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
    parsed = JSON.parse(cleaned)
  } catch {
    return c.json({ error: 'La IA no pudo generar una tarea válida. Intenta con una descripción más específica.' }, 422)
  }

  if (!parsed.questions || !Array.isArray(parsed.questions)) {
    return c.json({ error: 'La respuesta generada no tiene el formato esperado.' }, 422)
  }

  return c.json({
    assignmentType: parsed.assignmentType === 'comprehension' ? 'comprehension' : 'qa',
    title: parsed.title ?? '',
    instructions: parsed.instructions ?? '',
    suggestedMaxScore: Math.min(100, Math.max(1, Number(parsed.suggestedMaxScore) || 100)),
    questions: (parsed.questions as any[]).map((q) => ({
      text: String(q.text ?? '').trim(),
      points: Number(q.points) || 5,
    })).filter((q) => q.text.length > 0),
  })
})

// Create assignment (comprehension = free text, qa = structured questions)
teacherRoutes.post('/assignments', async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (!body?.classId || !body?.instructions) {
    return c.json({ error: 'Clase e instrucciones son requeridos' }, 400)
  }
  const cls = getTeacherClass(user.sub, String(body.classId))
  if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)

  const assignmentType: AssignmentType =
    body.assignmentType === 'qa' ? 'qa'
    : body.assignmentType === 'comprehension' ? 'comprehension'
    : defaultAssignmentType(cls.subject)

  let questionsJson: string | null = null
  if (assignmentType === 'qa') {
    const questions = Array.isArray(body.questions)
      ? body.questions.map((q: unknown) => ({ text: String((q as any)?.text ?? q ?? '').trim() })).filter((q: { text: string }) => q.text)
      : []
    if (questions.length === 0) {
      return c.json({ error: 'Agrega al menos una pregunta para tareas de preguntas y respuestas' }, 400)
    }
    questionsJson = JSON.stringify(questions)
  }

  const maxScore = Math.min(100, Math.max(1, Number(body.maxScore) || 100))

  renumberPublishedAssignments(user.sub, cls.grade, cls.group_name, cls.subject)
  const numRow = db.query(`
    SELECT COALESCE(MAX(assignment_number), 0) as n FROM published_assignments
    WHERE teacher_id = ? AND grade = ? AND group_name = ? AND subject = ?
  `).get(user.sub, cls.grade, cls.group_name, cls.subject) as { n: number }
  const assignmentNumber = (numRow?.n ?? 0) + 1
  const numberedTitle = assignmentType === 'qa'
    ? `Preguntas y respuestas ${assignmentNumber}`
    : `Text Analysis ${assignmentNumber}`
  const customTitle = body?.title ? String(body.title).trim() : ''
  const instructions = String(body.instructions).trim()
  const finalInstructions = customTitle ? `${customTitle}\n\n${instructions}` : instructions

  const id = newId()
  db.run(`
    INSERT INTO published_assignments (
      id, teacher_id, school_id, class_id, grade, group_name, subject,
      title, instructions, due_at, assignment_type, questions, max_score, assignment_number
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [id, user.sub, cls.school_id, cls.id, cls.grade, cls.group_name, cls.subject,
      numberedTitle, finalInstructions,
      body.dueAt ?? null, assignmentType, questionsJson, maxScore, assignmentNumber])
  return c.json({
    id, assignment_number: assignmentNumber,
    grade: cls.grade, group_name: cls.group_name, subject: cls.subject,
    assignment_type: assignmentType,
  }, 201)
})

teacherRoutes.delete('/assignments/:id', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')
  const row = db.query(`
    SELECT id, grade, group_name, subject FROM published_assignments
    WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub) as { id: string; grade: number; group_name: string; subject: string } | null
  if (!row) return c.json({ error: 'Tarea no encontrada' }, 404)

  db.run('DELETE FROM assignment_submissions WHERE assignment_id = ?', [assignmentId])
  db.run('DELETE FROM published_assignments WHERE id = ?', [assignmentId])
  renumberPublishedAssignments(user.sub, row.grade, row.group_name, row.subject)
  return c.json({ ok: true })
})

teacherRoutes.get('/assignments', async (c) => {
  const user = c.get('user')
  const rows = db.query(`
    SELECT pa.id, pa.grade, pa.group_name, pa.subject, pa.title, pa.instructions, pa.due_at, pa.created_at,
           pa.assignment_type, pa.max_score, pa.assignment_number,
           (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = pa.id) as submission_count,
           (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = pa.id AND s.status = 'pending') as pending_count
    FROM published_assignments pa WHERE pa.teacher_id = ?
    ORDER BY pa.created_at DESC
  `).all(user.sub) as any[]
  return c.json(rows)
})

teacherRoutes.get('/assignments/:id/submissions', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')
  const assignment = db.query(`
    SELECT id, title, subject, grade, group_name, instructions, assignment_type, questions, max_score, rubric, assignment_number
    FROM published_assignments
    WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub) as any
  if (!assignment) return c.json({ error: 'Tarea no encontrada' }, 404)

  const submissions = db.query(`
    SELECT s.id, s.content, s.score, s.feedback, s.status, s.submitted_at, s.graded_at,
           s.ai_score, s.ai_feedback, s.grading_method, s.released,
           u.nombre, u.apellido, u.id as student_id
    FROM assignment_submissions s
    JOIN users u ON u.id = s.student_id
    WHERE s.assignment_id = ?
    ORDER BY s.submitted_at DESC
  `).all(assignmentId) as any[]

  return c.json({
    assignment: {
      ...assignment,
      questions: parseQuestions(assignment.questions),
    },
    submissions,
  })
})

// AI grade all pending submissions for an assignment
teacherRoutes.post('/assignments/:id/ai-grade', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')
  const body = await c.req.json().catch(() => null)
  const rubric = body?.rubric ? String(body.rubric).trim() : ''
  if (!rubric) return c.json({ error: 'La rúbrica es requerida para calificar con IA' }, 400)

  const assignment = db.query(`
    SELECT id, title, subject, instructions, assignment_type, questions, max_score
    FROM published_assignments WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub) as any
  if (!assignment) return c.json({ error: 'Tarea no encontrada' }, 404)

  const maxScore = Math.min(100, Math.max(1, Number(body.maxScore) || assignment.max_score || 100))
  db.run('UPDATE published_assignments SET rubric = ?, max_score = ? WHERE id = ?', [rubric, maxScore, assignmentId])

  const questions = parseQuestions(assignment.questions)
  const pending = db.query(`
    SELECT s.id, s.content, u.nombre, u.apellido
    FROM assignment_submissions s
    JOIN users u ON u.id = s.student_id
    WHERE s.assignment_id = ? AND s.status = 'pending'
  `).all(assignmentId) as any[]

  const results: Array<{ submissionId: string; ai_score: number; ai_feedback: string }> = []
  for (const sub of pending) {
    const graded = await gradeSubmissionWithAI({
      assignmentType: assignment.assignment_type,
      instructions: assignment.instructions,
      questions,
      rubric,
      maxScore,
      submissionContent: sub.content,
      subject: assignment.subject,
      studentName: `${sub.nombre} ${sub.apellido}`,
    })
    db.run(`
      UPDATE assignment_submissions
      SET ai_score = ?, ai_feedback = ?, grading_method = 'ai'
      WHERE id = ?
    `, [graded.score, graded.feedback, sub.id])
    results.push({ submissionId: sub.id, ai_score: graded.score, ai_feedback: graded.feedback })
  }

  return c.json({ graded: results.length, results })
})

// Confirm AI draft (or manual) grade and release to student
teacherRoutes.post('/assignments/submissions/:id/confirm', async (c) => {
  const user = c.get('user')
  const submissionId = c.req.param('id')
  const body = await c.req.json().catch(() => null)

  const sub = db.query(`
    SELECT s.id, s.ai_score, s.ai_feedback, s.score, pa.max_score, pa.teacher_id
    FROM assignment_submissions s
    JOIN published_assignments pa ON pa.id = s.assignment_id
    WHERE s.id = ? AND pa.teacher_id = ?
  `).get(submissionId, user.sub) as any
  if (!sub) return c.json({ error: 'Entrega no encontrada' }, 404)

  const maxScore = sub.max_score ?? 100
  let score = body?.score !== undefined ? Number(body.score) : (sub.ai_score ?? sub.score)
  let feedback = body?.feedback !== undefined ? String(body.feedback) : (sub.ai_feedback ?? null)
  if (Number.isNaN(score) || score < 0 || score > maxScore) {
    return c.json({ error: `Calificación inválida (0-${maxScore})` }, 400)
  }
  score = Math.round(score)
  feedback = feedback ? String(feedback).trim() : null

  db.run(`
    UPDATE assignment_submissions
    SET score = ?, feedback = ?, status = 'graded', graded_at = unixepoch(), released = 1
    WHERE id = ?
  `, [score, feedback, submissionId])
  return c.json({ ok: true, score, feedback, released: true })
})

teacherRoutes.patch('/assignments/submissions/:id', async (c) => {
  const user = c.get('user')
  const submissionId = c.req.param('id')
  const body = await c.req.json().catch(() => null)
  if (body?.score === undefined || body?.score === null) {
    return c.json({ error: 'Calificación requerida' }, 400)
  }

  const row = db.query(`
    SELECT s.id, pa.max_score FROM assignment_submissions s
    JOIN published_assignments pa ON pa.id = s.assignment_id
    WHERE s.id = ? AND pa.teacher_id = ?
  `).get(submissionId, user.sub) as any
  if (!row) return c.json({ error: 'Entrega no encontrada' }, 404)

  const maxScore = row.max_score ?? 100
  const score = Math.round(Number(body.score))
  if (Number.isNaN(score) || score < 0 || score > maxScore) {
    return c.json({ error: `Calificación inválida (0-${maxScore})` }, 400)
  }

  const release = body.release !== false
  db.run(`
    UPDATE assignment_submissions
    SET score = ?, feedback = ?, status = 'graded', graded_at = unixepoch(),
        grading_method = 'manual', released = ?, ai_score = NULL, ai_feedback = NULL
    WHERE id = ?
  `, [score, body.feedback ? String(body.feedback) : null, release ? 1 : 0, submissionId])
  return c.json({ ok: true, released: release })
})

// Bulk publish all AI-drafted (or any scored) submissions for an assignment
teacherRoutes.post('/assignments/:id/publish-all', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')
  const body = await c.req.json().catch(() => ({}))

  const assignment = db.query(`
    SELECT id, max_score FROM published_assignments WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub) as any
  if (!assignment) return c.json({ error: 'Tarea no encontrada' }, 404)

  const maxScore = assignment.max_score ?? 100
  const overrides: Record<string, { score?: number; feedback?: string }> = body?.overrides ?? {}

  const candidates = db.query(`
    SELECT id, ai_score, ai_feedback, score, feedback
    FROM assignment_submissions
    WHERE assignment_id = ? AND (ai_score IS NOT NULL OR (status = 'graded' AND released = 0))
  `).all(assignmentId) as any[]

  let published = 0
  for (const sub of candidates) {
    const ov = overrides[sub.id]
    const rawScore = ov?.score !== undefined ? Number(ov.score) : (sub.ai_score ?? sub.score)
    const score = Math.round(Number(rawScore))
    if (Number.isNaN(score) || score < 0 || score > maxScore) continue
    const feedback = ov?.feedback ?? sub.ai_feedback ?? sub.feedback ?? null
    db.run(`
      UPDATE assignment_submissions
      SET score = ?, feedback = ?, status = 'graded', graded_at = unixepoch(), released = 1, grading_method = 'ai'
      WHERE id = ?
    `, [score, feedback, sub.id])
    published++
  }

  return c.json({ ok: true, published })
})

// Export assignment grades as CSV data
teacherRoutes.get('/assignments/:id/csv', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')

  const assignment = db.query(`
    SELECT id, title, subject, grade, group_name, max_score, assignment_number
    FROM published_assignments WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub) as any
  if (!assignment) return c.json({ error: 'Tarea no encontrada' }, 404)

  const submissions = db.query(`
    SELECT u.nombre, u.apellido, s.score, s.feedback, s.status, s.released
    FROM assignment_submissions s
    JOIN users u ON u.id = s.student_id
    WHERE s.assignment_id = ?
    ORDER BY u.apellido, u.nombre
  `).all(assignmentId) as any[]

  const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const today = new Date().toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' })

  const header = [
    `Clase:,${esc(`${assignment.grade}° de secundaria - Sección ${assignment.group_name}`)}`,
    `Materia:,${esc(assignment.subject)}`,
    `Tarea:,${esc(assignment.title)}`,
    `Puntaje máximo:,${assignment.max_score}`,
    `Fecha de exportación:,${today}`,
    '',
    'Alumno,Calificación,Puntaje máximo,Porcentaje,Estado,Observaciones',
  ]

  const rows = submissions.map((s: any) => {
    const name = esc(`${s.apellido}, ${s.nombre}`)
    const score = s.score !== null ? s.score : ''
    const pct = s.score !== null ? `${Math.round((s.score / assignment.max_score) * 100)}%` : ''
    const status = s.released === 1 ? 'Publicado' : s.status === 'graded' ? 'Calificado (sin publicar)' : 'Pendiente'
    const fb = s.feedback ? esc(s.feedback) : ''
    return `${name},${score},${assignment.max_score},${pct},${esc(status)},${fb}`
  })

  const filename = `calificaciones_${assignment.subject.replace(/\s+/g, '_')}_${assignment.group_name}_${assignment.grade}grado.csv`
  return c.json({ csv: [...header, ...rows].join('\n'), filename })
})

// ── Pedagogy endpoints ──────────────────────────────────────────────────────

// GET /api/teacher/pedagogy
// Returns friction clusters + rephrasers from cache, coverage gaps fresh with normalization,
// silent students fresh from SQL.
teacherRoutes.get('/pedagogy', async (c) => {
  const user = c.get('user')
  const gradeQ = c.req.query('grade')
  const groupQ = c.req.query('group')
  const days = Math.min(Number(c.req.query('days') ?? 7), 30)
  const since = Math.floor(Date.now() / 1000) - days * 86400
  const gradeGroupKey = gradeQ && groupQ ? `${gradeQ}-${groupQ}` : 'all'

  // ── Silent students — students in this class with no recent activity ──
  const silentCutoff7 = Math.floor(Date.now() / 1000) - 7 * 86400
  const silentCutoff21 = Math.floor(Date.now() / 1000) - 21 * 86400
  const silentParams: any[] = [user.schoolId, user.sub]
  let silentSQL = `
    SELECT u.id, u.nombre, u.apellido, u.grade, u.group_name, MAX(p.created_at) as last_seen
    FROM users u
    LEFT JOIN prompt_logs p ON p.user_id = u.id AND p.school_id = u.school_id
    JOIN classes cls ON cls.teacher_id = ? AND cls.school_id = u.school_id
      AND cls.grade = u.grade AND cls.group_name = u.group_name AND cls.is_active = 1
    WHERE u.school_id = ? AND u.role = 'estudiante' AND u.is_active = 1`
  // reorder params: teacher first (for JOIN), then school (for WHERE)
  silentParams.length = 0
  silentParams.push(user.sub, user.schoolId)
  if (gradeQ) { silentSQL += ' AND u.grade = ?'; silentParams.push(Number(gradeQ)) }
  if (groupQ) { silentSQL += ' AND u.group_name = ?'; silentParams.push(groupQ) }
  silentParams.push(silentCutoff7, silentCutoff21)
  silentSQL += ` GROUP BY u.id HAVING last_seen IS NOT NULL AND last_seen < ? AND last_seen > ? ORDER BY last_seen ASC LIMIT 10`
  const silentStudents = db.query(silentSQL).all(...silentParams) as any[]

  // ── Coverage gaps with subject normalization ──
  const subjectParams: any[] = [user.sub]
  let subjectSQL = `SELECT grade, group_name, subject FROM classes WHERE teacher_id = ? AND is_active = 1`
  if (gradeQ) { subjectSQL += ' AND grade = ?'; subjectParams.push(Number(gradeQ)) }
  if (groupQ) { subjectSQL += ' AND group_name = ?'; subjectParams.push(groupQ) }
  const teacherSubjectRows = db.query(subjectSQL).all(...subjectParams) as any[]
  const teacherSubjectNames = [...new Set(teacherSubjectRows.map((r: any) => r.subject as string))]

  // Active subjects — same direct approach: school+grade+group, no classes join
  const activeSubjectParams: any[] = [user.schoolId, since]
  let activeSubjectSQL = `
    SELECT DISTINCT p.subject, u.grade, u.group_name
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE p.school_id = ? AND u.role = 'estudiante' AND p.created_at >= ? AND p.subject IS NOT NULL`
  if (gradeQ) { activeSubjectSQL += ' AND u.grade = ?'; activeSubjectParams.push(Number(gradeQ)) }
  if (groupQ) { activeSubjectSQL += ' AND u.group_name = ?'; activeSubjectParams.push(groupQ) }
  const activeSubjects = db.query(activeSubjectSQL).all(...activeSubjectParams) as any[]

  // Normalize each student-entered subject to teacher's canonical subject before comparing
  const activeNormalizedKeys = new Set<string>()
  for (const r of activeSubjects) {
    const normalized = normalizeSubject(r.subject, teacherSubjectNames)
    if (normalized) activeNormalizedKeys.add(`${r.grade}-${r.group_name}-${normalized}`)
    else activeNormalizedKeys.add(`${r.grade}-${r.group_name}-${r.subject}`)
  }
  const coverageGaps = teacherSubjectRows.filter((s: any) =>
    !activeNormalizedKeys.has(`${s.grade}-${s.group_name}-${s.subject}`)
  )

  // ── Read cached analysis ──
  const SIX_HOURS = 6 * 3600
  const cached = db.query(
    `SELECT analysis_json, analyzed_at, prompt_count FROM pedagogy_cache
     WHERE teacher_id = ? AND school_id = ? AND grade_group = ?`
  ).get(user.sub, user.schoolId, gradeGroupKey) as any

  let frictionClusters: any[] = []
  let mondayOpener: string | null = null
  let cachedRephrasers: any[] = []
  let analysisAgeHours: number | null = null
  let analysisPending = true

  if (cached) {
    const ageSeconds = Math.floor(Date.now() / 1000) - cached.analyzed_at
    analysisAgeHours = Math.round(ageSeconds / 360) / 10
    analysisPending = ageSeconds > SIX_HOURS
    try {
      const parsed = JSON.parse(cached.analysis_json)
      if (parsed.schema_version === 2) {
        frictionClusters = parsed.friction_clusters ?? []
        mondayOpener = parsed.monday_opener ?? null
        cachedRephrasers = parsed.rephrasers ?? []
      }
    } catch {}
  }

  return c.json({
    at_risk: [
      ...cachedRephrasers.map((r: any) => ({ ...r, reason: 'rephrase' })),
      ...silentStudents.map((r: any) => ({ ...r, reason: 'silent' })),
    ],
    coverage_gaps: coverageGaps,
    friction_clusters: frictionClusters,
    monday_opener: mondayOpener,
    analysis_age_hours: analysisAgeHours,
    analysis_pending: analysisPending,
  })
})

// GET /api/teacher/pedagogy/debug — temporary diagnostic endpoint
teacherRoutes.get('/pedagogy/debug', async (c) => {
  const user = c.get('user')
  const gradeQ = c.req.query('grade')
  const groupQ = c.req.query('group')
  const days = Math.min(Number(c.req.query('days') ?? 7), 30)
  const since = Math.floor(Date.now() / 1000) - days * 86400

  const myClasses = db.query(`SELECT id, grade, group_name, subject, is_active FROM classes WHERE teacher_id = ?`).all(user.sub) as any[]
  const schoolPromptCount = db.query(`SELECT COUNT(*) as cnt FROM prompt_logs WHERE school_id = ?`).get(user.schoolId) as any
  const gradeGroupPrompts = gradeQ && groupQ ? db.query(`
    SELECT COUNT(*) as cnt FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE p.school_id = ? AND u.grade = ? AND u.group_name = ? AND p.created_at >= ?
  `).get(user.schoolId, Number(gradeQ), groupQ, since) as any : null
  const directJoin = gradeQ && groupQ && myClasses.length > 0 ? db.query(`
    SELECT COUNT(*) as cnt FROM prompt_logs p
    JOIN users u ON p.user_id = u.id
    JOIN classes cls ON cls.teacher_id = ? AND cls.grade = u.grade AND cls.group_name = u.group_name AND cls.is_active = 1
    WHERE p.school_id = ? AND p.created_at >= ? AND u.grade = ? AND u.group_name = ?
  `).get(user.sub, user.schoolId, since, Number(gradeQ), groupQ) as any : null

  return c.json({
    teacher_id: user.sub,
    school_id: user.schoolId,
    grade_param: gradeQ,
    group_param: groupQ,
    since_epoch: since,
    days,
    my_classes: myClasses,
    school_prompt_total: schoolPromptCount?.cnt,
    grade_group_prompts_no_class_filter: gradeGroupPrompts?.cnt,
    grade_group_prompts_with_join: directJoin?.cnt,
  })
})

// POST /api/teacher/pedagogy/refresh
// 3-step pipeline: (1) AI concept labeling → (2) in-code clustering with accurate counts →
// (3) AI misconception articulation + RAG prescriptions. AI never counts students.
teacherRoutes.post('/pedagogy/refresh', async (c) => {
  const user = c.get('user')
  const gradeQ = c.req.query('grade')
  const groupQ = c.req.query('group')
  const days = Math.min(Number(c.req.query('days') ?? 7), 30)
  const since = Math.floor(Date.now() / 1000) - days * 86400
  const gradeGroupKey = gradeQ && groupQ ? `${gradeQ}-${groupQ}` : 'all'

  // Fetch prompts — same approach as the class card: no classes JOIN, just school+role+grade+group
  const promptParams: any[] = [user.schoolId, since]
  let promptSQL = `
    SELECT p.id, p.user_id as student_id, p.subject, p.prompt, p.response_preview,
           u.grade, u.group_name, u.nombre, u.apellido
    FROM prompt_logs p
    JOIN users u ON p.user_id = u.id
    WHERE p.school_id = ? AND u.role = 'estudiante' AND p.created_at >= ?`
  if (gradeQ) { promptSQL += ' AND u.grade = ?'; promptParams.push(Number(gradeQ)) }
  if (groupQ) { promptSQL += ' AND u.group_name = ?'; promptParams.push(groupQ) }
  promptSQL += ' ORDER BY p.created_at DESC LIMIT 100'

  const rawPrompts = db.query(promptSQL).all(...promptParams) as any[]

  // All classes for this teacher (for contextStr and full subject list)
  const allClasses = db.query(`SELECT grade, group_name, subject FROM classes WHERE teacher_id = ? AND is_active = 1`).all(user.sub) as any[]
  const contextStr = allClasses.map((cls: any) => `Grado ${cls.grade}° ${cls.group_name} — ${cls.subject}`).join(', ')

  // Scope subject names to this specific class; fall back to all if no filter provided
  const classSubjects = allClasses.filter((cls: any) =>
    (!gradeQ || cls.grade === Number(gradeQ)) && (!groupQ || cls.group_name === groupQ)
  )
  const teacherSubjectNames = classSubjects.length > 0
    ? [...new Set(classSubjects.map((cls: any) => cls.subject as string))]
    : [...new Set(allClasses.map((cls: any) => cls.subject as string))]

  // Include prompts with no subject (standalone agent use) OR whose subject matches this class.
  // Prompts from Explica/Resumia/Busca pages don't carry a subject, so excluding them would
  // silently drop all standalone usage and make the analysis appear empty.
  const subjectScopedPrompts = rawPrompts.filter(p =>
    !p.subject || normalizeSubject(p.subject, teacherSubjectNames) !== null
  )

  console.log(`[pedagogy/refresh] teacher=${user.sub} grade=${gradeQ} group=${groupQ} days=${days}`)
  console.log(`  rawPrompts=${rawPrompts.length} subjectScoped=${subjectScopedPrompts.length} teacherSubjects=${JSON.stringify(teacherSubjectNames)}`)
  if (rawPrompts.length > 0) {
    const uniqueSubjects = [...new Set(rawPrompts.map((p: any) => p.subject).filter(Boolean))]
    console.log(`  prompt subjects: ${JSON.stringify(uniqueSubjects)}`)
  }

  if (subjectScopedPrompts.length === 0) {
    const hasOtherActivity = rawPrompts.length > 0
    const msg = hasOtherActivity
      ? `Tus alumnos usaron la app ${rawPrompts.length} ${rawPrompts.length === 1 ? 'vez' : 'veces'} este período, pero para otras materias, no para ${teacherSubjectNames.join(' o ')}. Anima a tus alumnos a usar ArcadIA cuando estudien tu materia.`
      : 'Sin actividad de tus alumnos en este período.'
    return c.json({ ok: true, message: msg, prompt_count: 0 })
  }

  // Attach short IDs for clean AI input (avoids UUID confusion in labeling)
  const prompts = subjectScopedPrompts.slice(0, 80).map((p, i) => ({ ...p, shortId: `p${i}` }))

  // Primary grade for RAG — most frequent grade in the prompt set
  const gradeCounts = new Map<number, number>()
  for (const p of prompts) gradeCounts.set(p.grade, (gradeCounts.get(p.grade) ?? 0) + 1)
  const primaryGrade = Array.from(gradeCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 7

  try {
    // ── Step 1: AI labels each prompt with a concept (AI task: labeling, not counting) ──
    const conceptLabels = await labelConceptsBatch(prompts)

    // ── Step 2: In-memory clustering — all counts computed in code, never by AI ──
    const { clusters: allClusters, itemsMap } = buildConceptClusters(prompts, conceptLabels, teacherSubjectNames)

    const topClusters = allClusters
      .filter(c => c.prompt_count >= 1)
      .sort((a, b) => {
        const order = { high: 0, medium: 1, low: 2 }
        if (order[a.severity] !== order[b.severity]) return order[a.severity] - order[b.severity]
        return b.reask_rate - a.reask_rate || b.prompt_count - a.prompt_count || b.student_count - a.student_count
      })
      .slice(0, 6)

    if (topClusters.length === 0) {
      const empty = JSON.stringify({ schema_version: 2, friction_clusters: [], monday_opener: '', rephrasers: [] })
      const ex = db.query(`SELECT id FROM pedagogy_cache WHERE teacher_id = ? AND grade_group = ?`).get(user.sub, gradeGroupKey) as any
      if (ex) db.run(`UPDATE pedagogy_cache SET analysis_json = ?, prompt_count = ?, analyzed_at = unixepoch() WHERE id = ?`, [empty, subjectScopedPrompts.length, ex.id])
      else db.run(`INSERT INTO pedagogy_cache (id, teacher_id, school_id, grade_group, analysis_json, prompt_count) VALUES (?, ?, ?, ?, ?, ?)`, [newId(), user.sub, user.schoolId, gradeGroupKey, empty, subjectScopedPrompts.length])
      return c.json({ ok: true, prompt_count: subjectScopedPrompts.length })
    }

    // ── Step 3a: AI articulates misconceptions given pre-counted data ──
    const { misconceptions, mondayOpener } = await articulateMisconceptions(topClusters, contextStr)

    // ── Step 3b: RAG-grounded prescriptions for high/medium severity clusters ──
    const prescriptions = await generatePrescriptions(topClusters, primaryGrade)

    // ── Concept-level rephrasers (3+ prompts by same student in same concept) ──
    const rephrasers = computeConceptRephrasers(topClusters, itemsMap)

    // ── Build final friction_clusters: SQL-accurate counts + AI-only semantics ──
    const frictionClusters = topClusters.map(c => ({
      concept: c.concept,
      subject_normalized: c.subject_normalized,
      student_count: c.student_count,   // ← in-code counting, NOT AI
      prompt_count: c.prompt_count,     // ← in-code counting, NOT AI
      reask_count: c.reask_count,       // ← in-code counting, NOT AI
      reask_rate: c.reask_rate,         // ← in-code calculation, NOT AI
      severity: c.severity,
      misconception: misconceptions.get(c.concept)?.misconception ?? null,
      suggestion: misconceptions.get(c.concept)?.suggestion ?? null,
      prescription: prescriptions.get(c.concept) ?? null,
    }))

    const analysisJson = JSON.stringify({
      schema_version: 2,
      friction_clusters: frictionClusters,
      monday_opener: mondayOpener,
      rephrasers,
    })

    const existing = db.query(`SELECT id FROM pedagogy_cache WHERE teacher_id = ? AND grade_group = ?`).get(user.sub, gradeGroupKey) as any
    if (existing) {
      db.run(`UPDATE pedagogy_cache SET analysis_json = ?, prompt_count = ?, analyzed_at = unixepoch() WHERE id = ?`, [analysisJson, subjectScopedPrompts.length, existing.id])
    } else {
      db.run(`INSERT INTO pedagogy_cache (id, teacher_id, school_id, grade_group, analysis_json, prompt_count) VALUES (?, ?, ?, ?, ?, ?)`, [newId(), user.sub, user.schoolId, gradeGroupKey, analysisJson, subjectScopedPrompts.length])
    }

    return c.json({ ok: true, prompt_count: subjectScopedPrompts.length })
  } catch (err: any) {
    return c.json({ error: err?.message ?? 'Error en análisis' }, 500)
  }
})

// Stats for a specific class — used by the home page dropdown
teacherRoutes.get('/class-stats', async (c) => {
  const user = c.get('user')
  const grade = c.req.query('grade')
  const group = c.req.query('group')
  if (!grade || !group) return c.json({ error: 'grade and group required' }, 400)

  const ownsClass = db.query(
    `SELECT 1 FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).get(user.sub, Number(grade), group)
  if (!ownsClass) return c.json({ error: 'Acceso denegado' }, 403)

  const todayStart = Math.floor(new Date().setHours(0, 0, 0, 0) / 1000)

  const totalStudents = (db.query(
    `SELECT COUNT(*) as cnt FROM users WHERE school_id = ? AND grade = ? AND group_name = ? AND role = 'estudiante' AND is_active = 1`
  ).get(user.schoolId, Number(grade), group) as any)?.cnt ?? 0

  const activeToday = (db.query(
    `SELECT COUNT(DISTINCT p.user_id) as cnt FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND u.grade = ? AND u.group_name = ? AND p.created_at >= ?`
  ).get(user.schoolId, Number(grade), group, todayStart) as any)?.cnt ?? 0

  const promptsToday = (db.query(
    `SELECT COUNT(*) as cnt FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND u.grade = ? AND u.group_name = ? AND p.created_at >= ?`
  ).get(user.schoolId, Number(grade), group, todayStart) as any)?.cnt ?? 0

  return c.json({ totalStudents, activeToday, promptsToday })
})

// All prompts for a specific student (teacher's class only, scoped to teacher's subject)
teacherRoutes.get('/student/:studentId/prompts', async (c) => {
  const user = c.get('user')
  const studentId = c.req.param('studentId')

  const student = db.query(
    `SELECT u.id, u.nombre, u.apellido, u.grade, u.group_name
     FROM users u WHERE u.id = ? AND u.school_id = ? AND u.role = 'estudiante'
     AND EXISTS (
       SELECT 1 FROM classes c
       WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
     )`
  ).get(studentId, user.schoolId, user.sub) as any
  if (!student) return c.json({ error: 'Not found' }, 404)

  const teacherSubjects = (db.query(
    `SELECT subject FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).all(user.sub, student.grade, student.group_name) as any[]).map(r => r.subject as string)

  const allPrompts = db.query(
    `SELECT id, agent, subject, prompt, response_preview, created_at
     FROM prompt_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 200`
  ).all(studentId) as any[]

  const prompts = allPrompts.filter(p =>
    p.subject && normalizeSubject(p.subject, teacherSubjects) !== null
  ).slice(0, 50)

  return c.json({ student, prompts })
})

// Dashboard summary for teacher home
teacherRoutes.get('/dashboard', async (c) => {
  const user = c.get('user')
  const todayStart = Math.floor(new Date().setHours(0, 0, 0, 0) / 1000)

  const classCount = (db.query(
    'SELECT COUNT(*) as cnt FROM classes WHERE teacher_id = ? AND is_active = 1'
  ).get(user.sub) as any)?.cnt ?? 0

  const studentCount = (db.query(
    `SELECT COUNT(DISTINCT u.id) as cnt
     FROM users u JOIN classes c ON c.school_id = u.school_id AND c.grade = u.grade AND c.group_name = u.group_name
     WHERE c.teacher_id = ? AND c.is_active = 1 AND u.role = 'estudiante' AND u.is_active = 1`
  ).get(user.sub) as any)?.cnt ?? 0

  const promptsToday = (db.query(
    `SELECT COUNT(*) as cnt FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND p.created_at >= ?
     AND EXISTS (
       SELECT 1 FROM classes c
       WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
     )`
  ).get(user.schoolId, todayStart, user.sub) as any)?.cnt ?? 0

  const activeToday = (db.query(
    `SELECT COUNT(DISTINCT p.user_id) as cnt FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND p.created_at >= ?
     AND EXISTS (
       SELECT 1 FROM classes c
       WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
     )`
  ).get(user.schoolId, todayStart, user.sub) as any)?.cnt ?? 0

  return c.json({ classCount, studentCount, promptsToday, activeToday })
})

// Single class by id
teacherRoutes.get('/classes/:id', async (c) => {
  const user = c.get('user')
  const id = c.req.param('id')
  const row = db.query(
    `SELECT c.id, c.grade, c.group_name, c.subject, c.is_active, c.created_at,
            COUNT(u.id) as student_count
     FROM classes c
     LEFT JOIN users u ON u.school_id = c.school_id AND u.grade = c.grade
       AND u.group_name = c.group_name AND u.role = 'estudiante' AND u.is_active = 1
     WHERE c.teacher_id = ? AND c.id = ?
     GROUP BY c.id`
  ).get(user.sub, id) as any
  if (!row) return c.json({ error: 'Not found' }, 404)
  return c.json(row)
})

// Activity for a specific class (grade + group) — teacher must own this class, scoped to their subject
teacherRoutes.get('/class-activity', async (c) => {
  const user = c.get('user')
  const grade = c.req.query('grade')
  const group = c.req.query('group')
  if (!grade || !group) return c.json({ error: 'grade and group required' }, 400)

  const teacherSubjectRows = db.query(
    `SELECT subject FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).all(user.sub, Number(grade), group) as any[]
  if (teacherSubjectRows.length === 0) return c.json({ error: 'Acceso denegado' }, 403)

  const teacherSubjects = teacherSubjectRows.map((r: any) => r.subject as string)

  const allPrompts = db.query(
    `SELECT p.id, p.agent, p.subject, p.prompt, p.created_at, u.nombre, u.apellido
     FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND u.grade = ? AND u.group_name = ? AND u.role = 'estudiante'
     ORDER BY p.created_at DESC LIMIT 100`
  ).all(user.schoolId, Number(grade), group) as any[]

  // Filter to only prompts matching this teacher's subject(s)
  const recentPrompts = allPrompts
    .filter(p => p.subject && normalizeSubject(p.subject, teacherSubjects) !== null)
    .slice(0, 20)

  // Aggregate agent usage from subject-scoped prompts
  const agentCounts = new Map<string, number>()
  for (const p of recentPrompts) agentCounts.set(p.agent, (agentCounts.get(p.agent) ?? 0) + 1)
  const agentUsage = Array.from(agentCounts.entries())
    .map(([agent, count]) => ({ agent, count }))
    .sort((a, b) => b.count - a.count)

  // Top subjects normalized to teacher's canonical subject names
  const subjectCounts = new Map<string, number>()
  for (const p of recentPrompts) {
    if (!p.subject) continue
    const ns = normalizeSubject(p.subject, teacherSubjects) ?? p.subject
    subjectCounts.set(ns, (subjectCounts.get(ns) ?? 0) + 1)
  }
  const topSubjects = Array.from(subjectCounts.entries())
    .map(([subject, count]) => ({ subject, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)

  return c.json({ recentPrompts, agentUsage, topSubjects })
})

// Single student detail for teacher view — teacher must have a class for this student's grade/group
// All stats are scoped to the teacher's subject(s) for that class
teacherRoutes.get('/student/:studentId', async (c) => {
  const user = c.get('user')
  const studentId = c.req.param('studentId')

  const studentInfo = db.query(
    `SELECT u.id, u.nombre, u.apellido, u.grade, u.group_name
     FROM users u WHERE u.id = ? AND u.school_id = ? AND u.role = 'estudiante'
     AND EXISTS (
       SELECT 1 FROM classes c
       WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
     )`
  ).get(studentId, user.schoolId, user.sub) as any

  if (!studentInfo) return c.json({ error: 'Not found' }, 404)

  const teacherSubjects = (db.query(
    `SELECT subject FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).all(user.sub, studentInfo.grade, studentInfo.group_name) as any[]).map(r => r.subject as string)

  // Fetch all prompts for this student then filter by teacher's subject
  const todayStart = Math.floor(new Date().setHours(0, 0, 0, 0) / 1000)
  const allPrompts = db.query(
    `SELECT subject, created_at, strftime('%Y-%m-%d', datetime(created_at, 'unixepoch', 'localtime')) as day
     FROM prompt_logs WHERE user_id = ? ORDER BY created_at DESC`
  ).all(studentId) as any[]

  const scopedPrompts = allPrompts.filter(p =>
    p.subject && normalizeSubject(p.subject, teacherSubjects) !== null
  )

  const promptsToday = scopedPrompts.filter(p => p.created_at >= todayStart).length
  const totalPrompts = scopedPrompts.length
  const sessions = new Set(scopedPrompts.map(p => p.day)).size

  const subjectCounts = new Map<string, number>()
  for (const p of scopedPrompts) {
    if (!p.subject) continue
    const ns = normalizeSubject(p.subject, teacherSubjects) ?? p.subject
    subjectCounts.set(ns, (subjectCounts.get(ns) ?? 0) + 1)
  }
  const subjects = Array.from(subjectCounts.entries())
    .map(([subject, count]) => ({ subject, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)

  return c.json({ ...studentInfo, promptsToday, totalPrompts, sessions, subjects })
})

// Student stats for a class — teacher must own this class
teacherRoutes.get('/students/:grade/:group', async (c) => {
  const user = c.get('user')
  const { grade, group } = c.req.param()
  const dayStart = Math.floor(Date.now() / 1000) - 86400

  const ownsClass = db.query(
    `SELECT 1 FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).get(user.sub, Number(grade), group)
  if (!ownsClass) return c.json({ error: 'Acceso denegado' }, 403)

  const students = db.query(`
    SELECT u.id, u.nombre, u.apellido,
           COUNT(p.id) as prompts_today,
           MAX(p.created_at) as last_activity
    FROM users u
    LEFT JOIN prompt_logs p ON p.user_id = u.id AND p.created_at >= ?
    WHERE u.school_id = ? AND u.grade = ? AND u.group_name = ? AND u.role = 'estudiante' AND u.is_active = 1
    GROUP BY u.id
    ORDER BY u.apellido, u.nombre
  `).all(dayStart, user.schoolId, Number(grade), group) as any[]

  return c.json(students)
})

// ═══════════════════════════════════════════════════════════════════════════════
// ── BULK GRADING ───────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

// ── GET /api/teacher/bulk-grade/sessions ─────────────────────────────────────
// List last 20 bulk grading sessions for this teacher
teacherRoutes.get('/bulk-grade/sessions', async (c) => {
  const user = c.get('user')
  const rows = db.query(`
    SELECT s.id, s.assignment_id, s.title, s.rubric, s.max_score, s.status,
           s.total_docs, s.graded_docs, s.created_at, s.completed_at,
           pa.title as assignment_title, pa.subject, pa.grade, pa.group_name
    FROM bulk_grading_sessions s
    LEFT JOIN published_assignments pa ON pa.id = s.assignment_id
    WHERE s.teacher_id = ?
    ORDER BY s.created_at DESC
    LIMIT 20
  `).all(user.sub) as any[]
  return c.json(rows)
})

// ── POST /api/teacher/bulk-grade/sessions ─────────────────────────────────────
// Create a new session (no documents yet)
teacherRoutes.post('/bulk-grade/sessions', async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (!body?.rubric || !body?.title) {
    return c.json({ error: 'Se requieren título y rúbrica de calificación.' }, 400)
  }

  const maxScore = Math.min(100, Math.max(1, Number(body.maxScore) || 100))

  // Optional: validate assignment belongs to teacher
  let assignmentId: string | null = null
  if (body.assignmentId) {
    const asgn = db.query(`SELECT id FROM published_assignments WHERE id = ? AND teacher_id = ?`)
      .get(String(body.assignmentId), user.sub) as any
    if (!asgn) return c.json({ error: 'Tarea no encontrada.' }, 404)
    assignmentId = String(body.assignmentId)
  }

  const id = newId()
  db.run(`
    INSERT INTO bulk_grading_sessions (id, teacher_id, assignment_id, title, rubric, max_score)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [id, user.sub, assignmentId, String(body.title).trim(), String(body.rubric).trim(), maxScore])

  return c.json({ id }, 201)
})

// ── GET /api/teacher/bulk-grade/sessions/:id ─────────────────────────────────
teacherRoutes.get('/bulk-grade/sessions/:id', async (c) => {
  const user = c.get('user')
  const sessionId = c.req.param('id')

  const session = db.query(`
    SELECT s.id, s.assignment_id, s.title, s.rubric, s.max_score, s.status,
           s.total_docs, s.graded_docs, s.created_at, s.completed_at,
           pa.title as assignment_title, pa.subject, pa.grade, pa.group_name,
           pa.instructions as assignment_instructions, pa.assignment_type, pa.questions
    FROM bulk_grading_sessions s
    LEFT JOIN published_assignments pa ON pa.id = s.assignment_id
    WHERE s.id = ? AND s.teacher_id = ?
  `).get(sessionId, user.sub) as any
  if (!session) return c.json({ error: 'Sesión no encontrada.' }, 404)

  const documents = db.query(`
    SELECT id, filename, student_name, ai_score, ai_feedback, per_question_scores,
           percentage, status, error_message, graded_at, created_at, low_confidence
    FROM bulk_grading_documents
    WHERE session_id = ?
    ORDER BY created_at ASC
  `).all(sessionId) as any[]

  const docs = documents.map((d: any) => ({
    ...d,
    per_question_scores: d.per_question_scores ? JSON.parse(d.per_question_scores) : null,
  }))

  return c.json({ session, documents: docs })
})

// ── POST /api/teacher/bulk-grade/sessions/:id/documents ──────────────────────
// Upload 1-N documents (base64). Returns list of uploaded doc IDs.
// Max 30 docs per session, max 10 MB per file (base64 ≈ 14 MB)
teacherRoutes.post('/bulk-grade/sessions/:id/documents', async (c) => {
  const user = c.get('user')
  const sessionId = c.req.param('id')

  const session = db.query(`SELECT id, status, total_docs FROM bulk_grading_sessions WHERE id = ? AND teacher_id = ?`)
    .get(sessionId, user.sub) as any
  if (!session) return c.json({ error: 'Sesión no encontrada.' }, 404)
  if (session.status === 'processing') return c.json({ error: 'La sesión ya está siendo calificada.' }, 409)

  const body = await c.req.json().catch(() => null)
  if (!body?.documents || !Array.isArray(body.documents) || body.documents.length === 0) {
    return c.json({ error: 'Se requiere un array de documentos.' }, 400)
  }
  if (body.documents.length > 30) {
    return c.json({ error: 'Máximo 30 documentos por sesión.' }, 400)
  }

  const created: { id: string; filename: string; status: string; error?: string }[] = []

  for (const doc of body.documents) {
    const filename = String(doc.filename ?? 'documento').trim()
    const mimeType = String(doc.mime_type ?? 'text/plain').trim()
    const fileData = String(doc.file_data ?? '')

    if (fileData.length > 14_000_000) {
      created.push({ id: '', filename, status: 'error', error: 'Archivo demasiado grande (máx 10 MB).' })
      continue
    }

    // Extract text immediately so we can detect parse errors early
    const parsed = await extractTextFromDocument(fileData, mimeType, filename)

    const docId = newId()
    db.run(`
      INSERT INTO bulk_grading_documents (id, session_id, filename, student_name, content_text, status, error_message, low_confidence)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      docId, sessionId, filename,
      parsed.studentName ?? doc.student_name ?? null,
      parsed.success ? parsed.text : '',
      parsed.success ? 'pending' : 'error',
      parsed.success ? null : parsed.error ?? 'Error al procesar',
      parsed.lowConfidence ? 1 : 0,
    ])

    created.push({
      id: docId,
      filename,
      status: parsed.success ? 'pending' : 'error',
      error: parsed.error,
    })
  }

  // Update total_docs count
  const pendingCount = (db.query(`SELECT COUNT(*) as cnt FROM bulk_grading_documents WHERE session_id = ? AND status = 'pending'`)
    .get(sessionId) as any).cnt
  const totalCount = (db.query(`SELECT COUNT(*) as cnt FROM bulk_grading_documents WHERE session_id = ?`)
    .get(sessionId) as any).cnt

  db.run(`UPDATE bulk_grading_sessions SET total_docs = ? WHERE id = ?`, [totalCount, sessionId])

  return c.json({ uploaded: created, total_docs: totalCount, gradable_docs: pendingCount }, 201)
})

// ── DELETE /api/teacher/bulk-grade/documents/:docId ─────────────────────────
// Remove a single document from a session (before grading)
teacherRoutes.delete('/bulk-grade/documents/:docId', async (c) => {
  const user = c.get('user')
  const docId = c.req.param('docId')

  const doc = db.query(`
    SELECT d.id, s.teacher_id, s.status as session_status
    FROM bulk_grading_documents d
    JOIN bulk_grading_sessions s ON s.id = d.session_id
    WHERE d.id = ?
  `).get(docId) as any
  if (!doc || doc.teacher_id !== user.sub) return c.json({ error: 'Documento no encontrado.' }, 404)
  if (doc.session_status === 'processing') return c.json({ error: 'La sesión ya está siendo calificada.' }, 409)

  db.run('DELETE FROM bulk_grading_documents WHERE id = ?', [docId])
  return c.json({ ok: true })
})

// ── PATCH /api/teacher/bulk-grade/documents/:docId ──────────────────────────
// Update student name or other metadata before grading
teacherRoutes.patch('/bulk-grade/documents/:docId', async (c) => {
  const user = c.get('user')
  const docId = c.req.param('docId')
  const body = await c.req.json().catch(() => null)

  const doc = db.query(`
    SELECT d.id, s.teacher_id, s.status as session_status
    FROM bulk_grading_documents d
    JOIN bulk_grading_sessions s ON s.id = d.session_id
    WHERE d.id = ?
  `).get(docId) as any
  if (!doc || doc.teacher_id !== user.sub) return c.json({ error: 'Documento no encontrado.' }, 404)

  if (body?.student_name !== undefined) {
    db.run('UPDATE bulk_grading_documents SET student_name = ? WHERE id = ?',
      [String(body.student_name).trim() || null, docId])
  }
  return c.json({ ok: true })
})

// ── POST /api/teacher/bulk-grade/sessions/:id/grade ─────────────────────────
// Grade all pending documents in a session using AI (sequential, returns when done)
teacherRoutes.post('/bulk-grade/sessions/:id/grade', async (c) => {
  const user = c.get('user')
  const sessionId = c.req.param('id')

  const session = db.query(`
    SELECT s.id, s.assignment_id, s.title, s.rubric, s.max_score, s.status,
           pa.title as assignment_title, pa.subject, pa.instructions,
           pa.assignment_type, pa.questions
    FROM bulk_grading_sessions s
    LEFT JOIN published_assignments pa ON pa.id = s.assignment_id
    WHERE s.id = ? AND s.teacher_id = ?
  `).get(sessionId, user.sub) as any
  if (!session) return c.json({ error: 'Sesión no encontrada.' }, 404)
  if (session.status === 'processing') {
    return c.json({ error: 'La sesión ya está siendo calificada. Espera a que termine.' }, 409)
  }

  const pendingDocs = db.query(`
    SELECT id, filename, student_name, content_text
    FROM bulk_grading_documents
    WHERE session_id = ? AND status = 'pending' AND content_text != ''
    ORDER BY created_at ASC
  `).all(sessionId) as any[]

  if (pendingDocs.length === 0) {
    return c.json({ error: 'No hay documentos pendientes para calificar.' }, 400)
  }

  // Parse assignment questions if present
  let questions: AssignmentQuestion[] = []
  if (session.questions) {
    try { questions = parseQuestions(session.questions) } catch {}
  }

  const assignmentTitle = session.assignment_title ?? session.title
  const assignmentInstructions = session.instructions ?? session.title
  const subject = session.subject ?? 'General'

  // Mark session as processing
  db.run(`UPDATE bulk_grading_sessions SET status = 'processing' WHERE id = ?`, [sessionId])

  const results: { docId: string; score: number; status: string }[] = []
  let gradedCount = 0
  let errorCount = 0

  for (const doc of pendingDocs) {
    // Mark as grading
    db.run(`UPDATE bulk_grading_documents SET status = 'grading' WHERE id = ?`, [doc.id])

    try {
      const truncated = truncateForAI(doc.content_text)
      const studentIdentifier = doc.student_name || doc.filename

      const graded = await gradeDocumentWithAI({
        assignmentTitle,
        assignmentInstructions,
        questions,
        rubric: session.rubric,
        maxScore: session.max_score,
        documentText: truncated,
        subject,
        studentIdentifier,
      })

      db.run(`
        UPDATE bulk_grading_documents
        SET ai_score = ?, ai_feedback = ?, per_question_scores = ?,
            percentage = ?, status = 'graded', graded_at = unixepoch()
        WHERE id = ?
      `, [
        graded.score,
        graded.feedback,
        graded.questionBreakdown ? JSON.stringify(graded.questionBreakdown) : null,
        graded.percentage,
        doc.id,
      ])

      gradedCount++
      results.push({ docId: doc.id, score: graded.score, status: 'graded' })

      // Update live progress counter
      db.run(`UPDATE bulk_grading_sessions SET graded_docs = ? WHERE id = ?`, [gradedCount, sessionId])
    } catch (err: any) {
      errorCount++
      db.run(`
        UPDATE bulk_grading_documents
        SET status = 'error', error_message = ?
        WHERE id = ?
      `, [err?.message ?? 'Error al calificar con IA', doc.id])
      results.push({ docId: doc.id, score: 0, status: 'error' })
    }
  }

  // Mark session as completed
  db.run(`
    UPDATE bulk_grading_sessions
    SET status = 'completed', graded_docs = ?, completed_at = unixepoch()
    WHERE id = ?
  `, [gradedCount, sessionId])

  return c.json({
    ok: true,
    graded: gradedCount,
    errors: errorCount,
    total: pendingDocs.length,
    results,
  })
})

// ── GET /api/teacher/bulk-grade/sessions/:id/csv ─────────────────────────────
teacherRoutes.get('/bulk-grade/sessions/:id/csv', async (c) => {
  const user = c.get('user')
  const sessionId = c.req.param('id')

  const session = db.query(`
    SELECT s.id, s.title, s.max_score, s.created_at,
           pa.subject, pa.grade, pa.group_name
    FROM bulk_grading_sessions s
    LEFT JOIN published_assignments pa ON pa.id = s.assignment_id
    WHERE s.id = ? AND s.teacher_id = ?
  `).get(sessionId, user.sub) as any
  if (!session) return c.json({ error: 'Sesión no encontrada.' }, 404)

  const docs = db.query(`
    SELECT filename, student_name, ai_score, ai_feedback, per_question_scores,
           percentage, status, error_message, graded_at
    FROM bulk_grading_documents
    WHERE session_id = ?
    ORDER BY student_name, filename
  `).all(sessionId) as any[]

  const esc = (v: string | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const today = new Date().toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' })

  const hasBreakdown = docs.some((d: any) => d.per_question_scores)

  const headerMeta = [
    `Sesión:,${esc(session.title)}`,
    `Puntaje máximo:,${session.max_score}`,
    ...(session.subject ? [`Materia:,${esc(session.subject)}`] : []),
    `Fecha exportación:,${today}`,
    '',
  ]

  const cols = ['Alumno / Archivo', 'Calificación', `Máximo`, 'Porcentaje', 'Estado']
  if (hasBreakdown) cols.push('Desglose por pregunta')
  cols.push('Observaciones IA')

  const header = [...headerMeta, cols.join(',')]

  const rows = docs.map((d: any) => {
    const name = esc(d.student_name || d.filename)
    const score = d.ai_score !== null ? d.ai_score : ''
    const pct = d.percentage !== null ? `${d.percentage}%` : ''
    const status = d.status === 'graded' ? 'Calificado' : d.status === 'error' ? 'Error' : 'Pendiente'
    const feedback = esc(d.ai_feedback ?? d.error_message ?? '')

    if (hasBreakdown) {
      let breakdown = ''
      if (d.per_question_scores) {
        try {
          const qs = JSON.parse(d.per_question_scores)
          breakdown = qs.map((q: any) => `P: ${q.question} → ${q.score}/${q.max_points}`).join(' | ')
        } catch {}
      }
      return `${name},${score},${session.max_score},${pct},${esc(status)},${esc(breakdown)},${feedback}`
    }
    return `${name},${score},${session.max_score},${pct},${esc(status)},${feedback}`
  })

  const safeName = (session.title ?? 'session').replace(/[^a-z0-9]/gi, '_').toLowerCase().slice(0, 30)
  const filename = `calificacion_masiva_${safeName}_${new Date().toISOString().slice(0, 10)}.csv`

  return c.json({ csv: [...header, ...rows].join('\n'), filename })
})

// ── DELETE /api/teacher/bulk-grade/sessions/:id ─────────────────────────────
teacherRoutes.delete('/bulk-grade/sessions/:id', async (c) => {
  const user = c.get('user')
  const sessionId = c.req.param('id')

  const session = db.query(`SELECT id, status FROM bulk_grading_sessions WHERE id = ? AND teacher_id = ?`)
    .get(sessionId, user.sub) as any
  if (!session) return c.json({ error: 'Sesión no encontrada.' }, 404)
  if (session.status === 'processing') return c.json({ error: 'No se puede eliminar una sesión en proceso.' }, 409)

  db.run('DELETE FROM bulk_grading_documents WHERE session_id = ?', [sessionId])
  db.run('DELETE FROM bulk_grading_sessions WHERE id = ?', [sessionId])
  return c.json({ ok: true })
})
