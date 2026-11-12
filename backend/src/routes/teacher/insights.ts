import { Hono } from 'hono'
import { db } from '../../db/runtime'
import type { AppEnv } from '../../middleware/auth'
import { newId } from '../../utils/id'
import { errorName, log } from '../../utils/logger'
import { normalizeSubject } from '../../services/subjects'
import { buildConceptClusters, labelConceptsBatch, articulateMisconceptions, generatePrescriptions, computeConceptRephrasers } from '../../services/pedagogy'

/** What students ask about: topics, trends, concepts and the AI pedagogy report. */
export const insightsRoutes = new Hono<AppEnv>()

// Aggregated question wording for the teacher's own class. This backs the
// teacher's "What my students ask" view without exposing student identities.
insightsRoutes.get('/topics', async (c) => {
  const user = c.get('user')
  const classId = c.req.query('classId')
  const daysParam = Number(c.req.query('days') ?? 7)
  const days = daysParam === 30 ? 30 : 7
  if (!classId || classId.length > 200) return c.json({ error: 'Selecciona una clase' }, 400)
  const cls = await db.query(`SELECT id, grade, group_name, subject FROM classes
    WHERE id = ? AND teacher_id = ? AND school_id = ? AND is_active = 1`)
    .get(classId, user.sub, user.schoolId) as any
  if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)
  const since = Math.floor(Date.now() / 1000) - days * 86400
  const rawPrompts = await db.query(`
    SELECT p.prompt, p.subject
    FROM prompt_logs p JOIN users u ON u.id = p.user_id
    WHERE p.school_id = ? AND u.school_id = ? AND u.role = 'estudiante' AND u.is_active = 1
      AND u.grade = ? AND u.group_name = ? AND p.created_at >= ? AND p.subject IS NOT NULL
    ORDER BY p.created_at DESC LIMIT 1000
  `).all(user.schoolId, user.schoolId, cls.grade, cls.group_name, since) as any[]
  const prompts = rawPrompts.filter(p => normalizeSubject(p.subject, [cls.subject]) !== null)
  const unitRows = await db.query(`
    SELECT id, unit_name, book_title FROM toc_items
    WHERE grade = ? AND depth > 0 AND (subject = ? OR book_title = ? OR book_title LIKE ?)
    ORDER BY item_order
  `).all(cls.grade, cls.subject, cls.subject, `${cls.subject}%`) as any[]
  const units = new Map<string, { unit_id: string; unit_name: string; prompt_count: number; topics: Map<string, { label: string; count: number; examples: string[] }> }>()
  const generalId = '__general__'
  const getUnit = (id: string, name: string) => {
    let unit = units.get(id)
    if (!unit) { unit = { unit_id: id, unit_name: name, prompt_count: 0, topics: new Map() }; units.set(id, unit) }
    return unit
  }
  const stopWords = new Set(['para','como','sobre','desde','cuando','donde','porque','cual','cuáles','que','una','uno','este','esta','esto','their','what','when','where','which','about','explain','help'])
  const unitTerms = unitRows.map(u => ({
    id: String(u.id), name: String(u.unit_name),
    terms: String(u.unit_name).toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter((w:string) => w.length > 3 && !stopWords.has(w)),
  })).filter(u => u.terms.length)
  for (const row of prompts) {
    const text = String(row.prompt ?? '').trim()
    if (!text) continue
    const normalized = text.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
    const words = new Set(normalized.split(' ').filter(Boolean))
    const matched = unitTerms.map(u => ({ ...u, score: u.terms.filter(term => words.has(term)).length }))
      .filter(u => u.score > 0).sort((a, b) => b.score - a.score)[0]
    const unit = matched ? getUnit(matched.id, matched.name) : getUnit(generalId, 'Otros temas')
    unit.prompt_count++
    const topic = unit.topics.get(normalized)
    if (topic) topic.count++
    else unit.topics.set(normalized, { label: text.slice(0, 100), count: 1, examples: [text.slice(0, 240)] })
  }
  const result = [...units.values()].map(unit => ({
    unit_id: unit.unit_id, unit_name: unit.unit_name, prompt_count: unit.prompt_count,
    topics: [...unit.topics.values()].sort((a, b) => b.count - a.count).slice(0, 5),
  })).sort((a, b) => b.prompt_count - a.prompt_count)
  return c.json({ refreshed_at: Math.floor(Date.now() / 1000), units: result })
})

// Trends — keyword extraction and usage analytics
insightsRoutes.get('/trends', async (c) => {
  const user = c.get('user')
  const grade = c.req.query('grade')
  const now = Math.floor(Date.now() / 1000)
  const fromParam = c.req.query('from')
  const toParam = c.req.query('to')
  const days = Math.min(Number(c.req.query('days') ?? 7), 90)
  const since = fromParam ? Number(fromParam) : now - days * 86400
  const until = toParam ? Number(toParam) : now

  const group = c.req.query('group')

  const scope = await subjectScope(user.sub, user.schoolId, 'c')
  const classFilter = `EXISTS (
    SELECT 1 FROM classes c
    WHERE c.teacher_id = ? AND c.school_id = p.school_id AND c.grade = u.grade
      AND c.group_name = u.group_name AND c.is_active = 1
      AND ${scope.sql}
  )`

  let gradeFilter = ''
  const params: any[] = [user.schoolId, user.sub, ...scope.params, since, until]
  if (grade) { gradeFilter = 'AND u.grade = ?'; params.push(Number(grade)) }
  if (group) { gradeFilter += ' AND u.group_name = ?'; params.push(group) }

  const timeFilter = `p.school_id = ? AND ${classFilter} AND p.created_at >= ? AND p.created_at <= ?`

  const agentStats = (await db.query(`
    SELECT p.agent, COUNT(*) as count
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} ${gradeFilter}
    GROUP BY p.agent ORDER BY count DESC
  `).all(...params)) as any[]

  const subjectStats = (await db.query(`
    SELECT p.subject, COUNT(*) as count
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} AND p.subject IS NOT NULL ${gradeFilter}
    GROUP BY p.subject ORDER BY count DESC LIMIT 10
  `).all(...params)) as any[]

  const hourlyUsage = (await db.query(`
    SELECT ${db.hour("p.created_at")} as hour, COUNT(*) as count
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} ${gradeFilter}
    GROUP BY hour ORDER BY hour
  `).all(...params)) as any[]

  const dailyUsage = (await db.query(`
    SELECT ${db.day("p.created_at")} as day, COUNT(*) as count
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} ${gradeFilter}
    GROUP BY day ORDER BY day
  `).all(...params)) as any[]

  let teacherClassesSQL = `SELECT DISTINCT grade, group_name, subject FROM classes WHERE teacher_id = ? AND is_active = 1`
  const teacherClassesParams: any[] = [user.sub]
  if (grade) { teacherClassesSQL += ' AND grade = ?'; teacherClassesParams.push(Number(grade)) }
  if (group) { teacherClassesSQL += ' AND group_name = ?'; teacherClassesParams.push(group) }
  const teacherClasses = (await db.query(teacherClassesSQL).all(...teacherClassesParams)) as any[]
  const teacherSubjectList = [...new Set(teacherClasses.map((r: any) => r.subject as string))]

  // Subject-scoped prompts — for keywords and unit stats
  const scopedPromptRows = (await db.query(`
    SELECT p.id, p.prompt, p.subject, u.grade
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} AND p.subject IS NOT NULL ${gradeFilter}
    ORDER BY p.created_at DESC LIMIT 300
  `).all(...params)) as any[]

  const scopedPrompts = scopedPromptRows.filter((r: any) =>
    normalizeSubject(r.subject, teacherSubjectList) !== null
  )

  // Keywords scoped to teacher's subjects only
  const keywords = extractKeywords(scopedPrompts.map((r: any) => r.prompt))

  const byGrade = (await db.query(`
    SELECT u.grade, COUNT(*) as count
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} ${gradeFilter}
    GROUP BY u.grade ORDER BY u.grade
  `).all(...params)) as any[]

  const subjectStatsByGrade = (await db.query(`
    SELECT u.grade, p.subject, COUNT(*) as count
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} AND p.subject IS NOT NULL ${gradeFilter}
    GROUP BY u.grade, p.subject ORDER BY u.grade, count DESC
  `).all(...params)) as any[]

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
  const gradeUnitsMap = new Map<number, Array<{ unit_name: string; patterns: RegExp[] }>>()
  for (const g of gradesNeeded) {
    const tocUnits = (await db.query(
      `SELECT unit_name FROM toc_items WHERE grade = ? GROUP BY unit_name ORDER BY MIN(item_order), unit_name`
    ).all(g)) as any[]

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
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, 100)
}

/** Match historical subject labels with the same rules as the teacher views.
 * Keep the surrounding ownership EXISTS correlated to the student's class.
 */
async function subjectScope(teacherId: string, schoolId: string, classAlias: string) {
  const classes = await db.query('SELECT DISTINCT subject FROM classes WHERE teacher_id = ? AND school_id = ? AND is_active = 1').all(teacherId, schoolId) as Array<{ subject: string }>
  const labels = await db.query('SELECT DISTINCT subject FROM prompt_logs WHERE school_id = ? AND subject IS NOT NULL').all(schoolId) as Array<{ subject: string }>
  const params: string[] = []
  const clauses = classes.flatMap(cls => {
    const matches = labels.filter(row => normalizeSubject(row.subject, [cls.subject]) !== null).map(row => row.subject)
    if (!matches.length) return []
    params.push(cls.subject, ...matches)
    return [`(${classAlias}.subject = ? AND p.subject IN (${matches.map(() => '?').join(', ')}))`]
  })
  return { sql: clauses.length ? `(${clauses.join(' OR ')})` : '1 = 0', params }
}

insightsRoutes.get('/concepts', async (c) => {
  const user = c.get('user')
  const rows = (await db.query(`
    SELECT * FROM key_concepts WHERE teacher_id = ? ORDER BY grade, subject
  `).all(user.sub)) as any[]
  return c.json(rows.map(r => ({ ...r, concepts: JSON.parse(r.concepts) })))
})

insightsRoutes.put('/concepts', async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (!body?.grade || !body?.subject || !Array.isArray(body?.concepts)) {
    return c.json({ error: 'Grado, materia y conceptos requeridos' }, 400)
  }
  const concepts = body.concepts.map((c: any) => String(c).trim()).filter(Boolean).slice(0, 20)

  const existing = (await db.query(`
    SELECT id FROM key_concepts WHERE teacher_id = ? AND grade = ? AND subject = ? AND (group_name = ? OR group_name IS NULL)
  `).get(user.sub, body.grade, body.subject, body.groupName ?? null)) as any

  if (existing) {
    await db.run(`UPDATE key_concepts SET concepts = ?, updated_at = ${db.now} WHERE id = ?`,
      [JSON.stringify(concepts), existing.id])
  } else {
    await db.run(`INSERT INTO key_concepts (id, teacher_id, school_id, grade, group_name, subject, concepts)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [newId(), user.sub, user.schoolId, body.grade, body.groupName ?? null, body.subject, JSON.stringify(concepts)])
  }
  return c.json({ ok: true })
})

// ── Class notes & materials ───────────────────────────────────────────────

// GET /api/teacher/pedagogy
// Returns friction clusters + rephrasers from cache, coverage gaps fresh with normalization,
// silent students fresh from SQL.
insightsRoutes.get('/pedagogy', async (c) => {
  const user = c.get('user')
  const gradeQ = c.req.query('grade')
  const groupQ = c.req.query('group')
  const days = Math.min(Number(c.req.query('days') ?? 7), 30)
  const since = Math.floor(Date.now() / 1000) - days * 86400
  const gradeGroupKey = gradeQ && groupQ ? `${gradeQ}-${groupQ}` : 'all'

  // ── Silent students — students in this class with no recent activity ──
  const silentCutoff7 = Math.floor(Date.now() / 1000) - 7 * 86400
  const scope = await subjectScope(user.sub, user.schoolId, 'owned')
  const silentParams: any[] = []
  let silentSQL = `
    SELECT u.id, u.nombre, u.apellido, u.grade, u.group_name, MAX(p.created_at) as last_seen
    FROM users u
    LEFT JOIN prompt_logs p ON p.user_id = u.id AND p.school_id = u.school_id
      AND p.subject IS NOT NULL AND EXISTS (SELECT 1 FROM classes owned
        WHERE owned.teacher_id = ? AND owned.school_id = u.school_id AND owned.grade = u.grade
          AND owned.group_name = u.group_name AND owned.is_active = 1 AND ${scope.sql})
    JOIN classes cls ON cls.teacher_id = ? AND cls.school_id = u.school_id
      AND cls.grade = u.grade AND cls.group_name = u.group_name AND cls.is_active = 1
    WHERE u.school_id = ? AND u.role = 'estudiante' AND u.is_active = 1`
  silentParams.push(user.sub, ...scope.params, user.sub, user.schoolId)
  if (gradeQ) { silentSQL += ' AND u.grade = ?'; silentParams.push(Number(gradeQ)) }
  if (groupQ) { silentSQL += ' AND u.group_name = ?'; silentParams.push(groupQ) }
  silentParams.push(silentCutoff7)
  silentSQL += ` GROUP BY u.id HAVING MAX(p.created_at) IS NULL OR MAX(p.created_at) < ? ORDER BY CASE WHEN MAX(p.created_at) IS NULL THEN 0 ELSE 1 END, last_seen ASC LIMIT 10`
  const silentStudents = (await db.query(silentSQL).all(...silentParams)) as any[]

  // ── Coverage gaps with subject normalization ──
  const subjectParams: any[] = [user.sub]
  let subjectSQL = `SELECT grade, group_name, subject FROM classes WHERE teacher_id = ? AND is_active = 1`
  if (gradeQ) { subjectSQL += ' AND grade = ?'; subjectParams.push(Number(gradeQ)) }
  if (groupQ) { subjectSQL += ' AND group_name = ?'; subjectParams.push(groupQ) }
  const teacherSubjectRows = (await db.query(subjectSQL).all(...subjectParams)) as any[]
  const teacherSubjectNames = [...new Set(teacherSubjectRows.map((r: any) => r.subject as string))]

  // Active subjects — same direct approach: school+grade+group, no classes join
  const activeSubjectParams: any[] = [user.schoolId, since, user.sub, ...scope.params]
  let activeSubjectSQL = `
    SELECT DISTINCT p.subject, u.grade, u.group_name
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE p.school_id = ? AND u.role = 'estudiante' AND p.created_at >= ? AND p.subject IS NOT NULL
      AND EXISTS (SELECT 1 FROM classes owned WHERE owned.teacher_id = ? AND owned.school_id = p.school_id
        AND owned.grade = u.grade AND owned.group_name = u.group_name AND owned.is_active = 1
        AND ${scope.sql})`
  if (gradeQ) { activeSubjectSQL += ' AND u.grade = ?'; activeSubjectParams.push(Number(gradeQ)) }
  if (groupQ) { activeSubjectSQL += ' AND u.group_name = ?'; activeSubjectParams.push(groupQ) }
  const activeSubjects = (await db.query(activeSubjectSQL).all(...activeSubjectParams)) as any[]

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
  const cached = (await db.query(
    `SELECT id, analysis_json, analyzed_at, prompt_count FROM pedagogy_cache
     WHERE teacher_id = ? AND school_id = ? AND grade_group = ? AND analysis_json LIKE '%"scope_version":2%'`
  ).get(user.sub, user.schoolId, gradeGroupKey)) as any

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
    } catch (err) {
      // The teacher sees "analysis pending" instead of the cached report.
      log.warn('data.parse_failed', { table: 'pedagogy_cache', rowId: cached.id, reason: errorName(err) })
    }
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
insightsRoutes.post('/pedagogy/refresh', async (c) => {
  const user = c.get('user')
  const scope = await subjectScope(user.sub, user.schoolId, 'owned')
  const gradeQ = c.req.query('grade')
  const groupQ = c.req.query('group')
  const days = Math.min(Number(c.req.query('days') ?? 7), 30)
  const since = Math.floor(Date.now() / 1000) - days * 86400
  const gradeGroupKey = gradeQ && groupQ ? `${gradeQ}-${groupQ}` : 'all'

  // Fetch prompts — same approach as the class card: no classes JOIN, just school+role+grade+group
  const promptParams: any[] = [user.schoolId, since, user.sub, ...scope.params]
  let promptSQL = `
    SELECT p.id, p.user_id as student_id, p.subject, p.prompt, p.response_preview,
           u.grade, u.group_name, u.nombre, u.apellido
    FROM prompt_logs p
    JOIN users u ON p.user_id = u.id
    WHERE p.school_id = ? AND u.role = 'estudiante' AND p.created_at >= ? AND p.subject IS NOT NULL
      AND EXISTS (SELECT 1 FROM classes owned WHERE owned.teacher_id = ? AND owned.school_id = p.school_id
        AND owned.grade = u.grade AND owned.group_name = u.group_name AND owned.is_active = 1
        AND ${scope.sql})`
  if (gradeQ) { promptSQL += ' AND u.grade = ?'; promptParams.push(Number(gradeQ)) }
  if (groupQ) { promptSQL += ' AND u.group_name = ?'; promptParams.push(groupQ) }
  promptSQL += ' ORDER BY p.created_at DESC LIMIT 100'

  const rawPrompts = (await db.query(promptSQL).all(...promptParams)) as any[]

  // All classes for this teacher (for contextStr and full subject list)
  const allClasses = (await db.query(`SELECT grade, group_name, subject FROM classes WHERE teacher_id = ? AND is_active = 1`).all(user.sub)) as any[]
  const contextStr = allClasses.map((cls: any) => `Grado ${cls.grade}° ${cls.group_name} — ${cls.subject}`).join(', ')

  // Scope subject names to this specific class; fall back to all if no filter provided
  const classSubjects = allClasses.filter((cls: any) =>
    (!gradeQ || cls.grade === Number(gradeQ)) && (!groupQ || cls.group_name === groupQ)
  )
  const teacherSubjectNames = classSubjects.length > 0
    ? [...new Set(classSubjects.map((cls: any) => cls.subject as string))]
    : [...new Set(allClasses.map((cls: any) => cls.subject as string))]

  // Only subject-labelled activity belonging to an assigned class is eligible.
  const subjectScopedPrompts = rawPrompts.filter(p =>
    p.subject && normalizeSubject(p.subject, teacherSubjectNames) !== null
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
      const empty = JSON.stringify({ schema_version: 2, scope_version: 2, friction_clusters: [], monday_opener: '', rephrasers: [] })
      const ex = (await db.query(`SELECT id FROM pedagogy_cache WHERE teacher_id = ? AND grade_group = ?`).get(user.sub, gradeGroupKey)) as any
      if (ex) await db.run(`UPDATE pedagogy_cache SET analysis_json = ?, prompt_count = ?, analyzed_at = ${db.now} WHERE id = ?`, [empty, subjectScopedPrompts.length, ex.id])
      else await db.run(`INSERT INTO pedagogy_cache (id, teacher_id, school_id, grade_group, analysis_json, prompt_count) VALUES (?, ?, ?, ?, ?, ?)`, [newId(), user.sub, user.schoolId, gradeGroupKey, empty, subjectScopedPrompts.length])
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
      scope_version: 2,
      friction_clusters: frictionClusters,
      monday_opener: mondayOpener,
      rephrasers,
    })

    const existing = (await db.query(`SELECT id FROM pedagogy_cache WHERE teacher_id = ? AND grade_group = ?`).get(user.sub, gradeGroupKey)) as any
    if (existing) {
      await db.run(`UPDATE pedagogy_cache SET analysis_json = ?, prompt_count = ?, analyzed_at = ${db.now} WHERE id = ?`, [analysisJson, subjectScopedPrompts.length, existing.id])
    } else {
      await db.run(`INSERT INTO pedagogy_cache (id, teacher_id, school_id, grade_group, analysis_json, prompt_count) VALUES (?, ?, ?, ?, ?, ?)`, [newId(), user.sub, user.schoolId, gradeGroupKey, analysisJson, subjectScopedPrompts.length])
    }

    return c.json({ ok: true, prompt_count: subjectScopedPrompts.length })
  } catch (err: any) {
    log.error('pedagogy.refresh_failed', { grade: gradeQ ? Number(gradeQ) : undefined, group: groupQ || undefined, prompts: subjectScopedPrompts.length, error: err })
    return c.json({ error: err?.message ?? 'Error en análisis' }, 500)
  }
})
