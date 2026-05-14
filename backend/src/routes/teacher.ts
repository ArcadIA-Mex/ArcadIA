import { Hono } from 'hono'
import { db } from '../db/client'
import { authMiddleware, requireRole, type AppEnv } from '../middleware/auth'
import { newId } from '../utils/id'
import { callAI } from '../services/openai'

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
  if (![6, 7, 8].includes(Number(body.grade))) {
    return c.json({ error: 'Grado debe ser 6, 7 u 8' }, 400)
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

// Quiz generation
teacherRoutes.post('/quiz', async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!body?.topic || !body?.grade) {
    return c.json({ error: 'Tema y grado requeridos' }, 400)
  }
  const { searchChunks, buildContext } = await import('../services/rag')
  const chunks = searchChunks(String(body.topic), Number(body.grade), 5)
  const context = buildContext(chunks)
  const numQ = Math.min(Math.max(Number(body.questions ?? 5), 3), 10)

  const result = await callAI({
    systemPrompt: `Eres un generador de exámenes para secundaria en México. Genera exactamente ${numQ} preguntas de opción múltiple (4 opciones: A, B, C, D) sobre el tema solicitado, basándote en el contexto del libro. SIEMPRE en español. Formato: PREGUNTA|OPCIÓN A|OPCIÓN B|OPCIÓN C|OPCIÓN D|RESPUESTA_CORRECTA|EXPLICACIÓN — una por línea.${context ? `\n\nCONTEXTO:\n${context}` : ''}`,
    userMessage: `Tema: ${String(body.topic).trim()}, Grado: ${body.grade}°`,
    maxTokens: 1000,
    temperature: 0.5,
  })

  const questions = result.text.split('\n').filter(l => l.includes('|')).map(line => {
    const parts = line.split('|')
    return {
      pregunta: parts[0]?.trim(),
      opciones: [parts[1]?.trim(), parts[2]?.trim(), parts[3]?.trim(), parts[4]?.trim()],
      respuesta: parts[5]?.trim(),
      explicacion: parts[6]?.trim(),
    }
  })

  return c.json({ questions, topic: body.topic, grade: body.grade })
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

  const classFilter = `EXISTS (
    SELECT 1 FROM classes c
    WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
  )`

  // ── Silent students (SQL, unchanged logic) ──
  const silentCutoff7 = Math.floor(Date.now() / 1000) - 7 * 86400
  const silentCutoff21 = Math.floor(Date.now() / 1000) - 21 * 86400
  const silentParams: any[] = [user.schoolId, user.sub]
  let silentSQL = `
    SELECT u.id, u.nombre, u.apellido, u.grade, u.group_name, MAX(p.created_at) as last_seen
    FROM users u
    LEFT JOIN prompt_logs p ON p.user_id = u.id AND p.school_id = u.school_id
    WHERE u.school_id = ? AND u.role = 'estudiante' AND u.is_active = 1 AND ${classFilter}`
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

  const activeSubjectParams: any[] = [user.schoolId, user.sub, since]
  let activeSubjectSQL = `
    SELECT DISTINCT p.subject, u.grade, u.group_name
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE p.school_id = ? AND ${classFilter} AND p.created_at >= ? AND p.subject IS NOT NULL`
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

  const classFilter = `EXISTS (
    SELECT 1 FROM classes c
    WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
  )`

  // Fetch prompts with full student info
  const promptParams: any[] = [user.schoolId, user.sub, since]
  let promptSQL = `
    SELECT p.id, p.user_id as student_id, p.subject, p.prompt, p.response_preview,
           u.grade, u.group_name, u.nombre, u.apellido
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE p.school_id = ? AND ${classFilter} AND p.created_at >= ?`
  if (gradeQ) { promptSQL += ' AND u.grade = ?'; promptParams.push(Number(gradeQ)) }
  if (groupQ) { promptSQL += ' AND u.group_name = ?'; promptParams.push(groupQ) }
  promptSQL += ' ORDER BY p.created_at DESC LIMIT 100'

  const rawPrompts = db.query(promptSQL).all(...promptParams) as any[]

  const classes = db.query(`SELECT grade, group_name, subject FROM classes WHERE teacher_id = ? AND is_active = 1`).all(user.sub) as any[]
  const contextStr = classes.map((cls: any) => `Grado ${cls.grade}° ${cls.group_name} — ${cls.subject}`).join(', ')
  const teacherSubjectNames = [...new Set(classes.map((cls: any) => cls.subject as string))]

  // Subject-scope: keep only prompts whose subject maps to one of this teacher's subjects.
  // A History teacher should only see History prompts; a Science teacher only Science prompts.
  // Prompts with no subject are excluded — they can't be routed to a specific teacher.
  const subjectScopedPrompts = rawPrompts.filter(p =>
    p.subject && normalizeSubject(p.subject, teacherSubjectNames) !== null
  )

  if (subjectScopedPrompts.length < 3) {
    return c.json({ ok: true, message: 'Sin consultas suficientes de tus materias en este período', prompt_count: 0 })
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
      .filter(c => c.prompt_count >= 2)
      .sort((a, b) => {
        const order = { high: 0, medium: 1, low: 2 }
        if (order[a.severity] !== order[b.severity]) return order[a.severity] - order[b.severity]
        return b.reask_rate - a.reask_rate || b.student_count - a.student_count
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
