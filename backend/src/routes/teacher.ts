import { restoreChat, saveChat, ChatRequestError } from '../services/chatHistory'
import { runExplica } from '../services/agents/explica'
import { runResumia } from '../services/agents/resumia'
import { runDestaca } from '../services/agents/destaca'
import { runPlanifica } from '../services/agents/planifica'
import { runBusca } from '../services/agents/busca'
import { bodyLimit } from 'hono/body-limit'
import { downloadAssignmentFile, validateAssignmentFile } from '../services/assignmentFiles'
import { atomicRoute } from '../db/atomicRoute'
import { Hono } from 'hono'
import { db, lockPublication } from '../db/runtime'
import { authMiddleware, requireRole, type AppEnv } from '../middleware/auth'
import { newId } from '../utils/id'
import { withConversationContext } from '../utils/conversation'
import { mexicoDayStart } from '../utils/calendar'
import { callAI } from '../services/openai'
import { normalizeText } from '../services/queryExpander'
import { renumberPublishedQuizzes } from '../services/publishedQuizzes'
import { renumberPublishedAssignments } from '../services/publishedAssignments'
import { normalizeQuestionType, validateTypedQuestion, type QuestionType } from '../services/questionTypes'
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
import {
  buildQuizSystemPrompt,
  dropDuplicateStems,
  duplicateSignature,
  filterOffTopicQuestions,
  isExactScience,
  parseQuizLines,
  sanitizeQuizQuestions,
  type QuizLang,
  type QuizQuestion,
} from '../services/quizPipeline'

export const teacherRoutes = new Hono<AppEnv>()
teacherRoutes.use('*', authMiddleware)
teacherRoutes.use('*', requireRole('docente', 'admin'))

// Draft-level cross-generation dedup: dropDuplicateStems() only checks stems
// from *published* quizzes, which is empty for a class with no published quiz
// yet — so a teacher regenerating a draft a few times before publishing (the
// common flow, especially combined with the no-refresh-needed fix) kept seeing
// the same question (e.g. the "8, 15, 17 triangle" example) every time. This
// remembers stems from unpublished /quiz calls too, per teacher+grade+subject.
const draftStemCache = new Map<string, { stems: Set<string>; expiresAt: number }>()
const DRAFT_STEM_TTL_MS = 30 * 60 * 1000

function draftStemKey(teacherId: string, grade: number, subject: string): string {
  return `${teacherId}:${grade}:${subject}`
}

function getDraftStems(teacherId: string, grade: number, subject: string): Set<string> {
  const entry = draftStemCache.get(draftStemKey(teacherId, grade, subject))
  if (!entry || Date.now() > entry.expiresAt) return new Set()
  return entry.stems
}

function addDraftStems(teacherId: string, grade: number, subject: string, questions: QuizQuestion[]): void {
  const key = draftStemKey(teacherId, grade, subject)
  const stems = getDraftStems(teacherId, grade, subject)
  for (const q of questions) stems.add(duplicateSignature(q.pregunta))
  draftStemCache.set(key, { stems, expiresAt: Date.now() + DRAFT_STEM_TTL_MS })
}

const draftStemCleanup = setInterval(() => {
  const now = Date.now()
  for (const [key, entry] of draftStemCache) {
    if (now > entry.expiresAt) draftStemCache.delete(key)
  }
}, 5 * 60 * 1000)
draftStemCleanup.unref?.()

/** Test-only: clear all counters. Without this, draft stems from an earlier
 * test's /quiz calls leak into a later test using the same teacher+grade+subject,
 * over-filtering its results — the same class of problem __resetRateLimit() solves. */
export function __resetDraftStemCache(): void {
  draftStemCache.clear()
}


// Teacher learning assistant: reuse the student agent services without student scope checks or student quotas.
teacherRoutes.post('/agent', async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : ''
  const conversation = body?.conversation ?? []
  if (!prompt || prompt.length > 6000 || !Array.isArray(conversation) || conversation.length > 6 || conversation.some((m:any)=>!['user','assistant'].includes(m?.role) || typeof m?.text !== 'string' || m.text.length > 6000) || !['explica','resumia','destaca','planifica','busca'].includes(body?.agent)) return c.json({error:'Solicitud inválida'},400)
  try { await restoreChat(body,user) } catch (error) {
    if (error instanceof ChatRequestError) return c.json({error:error.message},error.status)
    throw error
  }
  if (!body.classId || typeof body.classId !== 'string') return c.json({error:'Selecciona una clase'},400)
  let subject: string | undefined
  let grade = Number(user.grade) || 7
  let groupName = user.groupName ?? undefined
  if (body.classId) {
    const cls = await db.query('SELECT id,subject,grade,group_name FROM classes WHERE id = ? AND teacher_id = ? AND school_id = ? AND is_active = 1').get(body.classId,user.sub,user.schoolId)
    if (!cls) return c.json({error:'Clase no encontrada'},404)
    subject = cls.subject; grade = cls.grade; groupName = cls.group_name
  }
  try {
    const contextualPrompt = withConversationContext(prompt, body.conversation ?? [])
    const options = {prompt:contextualPrompt,grade,subject,topic:typeof body.topic === 'string' ? body.topic.slice(0,300) : undefined}
    let result: any
    switch(body.agent) {
      case 'explica': result = await runExplica(options); break
      case 'resumia': result = await runResumia(options); break
      case 'destaca': result = await runDestaca({...options,subject:subject ?? '',studentId:user.sub,schoolId:user.schoolId,groupName}); break
      case 'planifica': result = await runPlanifica(options); break
      case 'busca': result = await runBusca(options); break
    }
    const chat = await saveChat({...body,prompt,subject},user,result)
    return c.json({...result,chat,promptsUsedToday:0,dailyLimit:0})
  } catch (error) {
    console.error(`[teacher/agent] agent=${body.agent} user=${user.sub}:`,error)
    return c.json({error:'No se pudo procesar la solicitud. Intenta de nuevo.'},500)
  }
})

// Classes
teacherRoutes.get('/classes', async (c) => {
  const user = c.get('user')
  const weekAgo = Math.floor(Date.now() / 1000) - 7 * 86400

  const rows = (await db.query(`
    SELECT c.id, c.grade, c.group_name, c.subject, c.is_active, c.created_at,
           c.day_of_week, c.start_time, c.end_time,
           COUNT(DISTINCT u.id) as student_count
    FROM classes c
    LEFT JOIN users u ON u.school_id = c.school_id AND u.grade = c.grade
      AND u.group_name = c.group_name AND u.role = 'estudiante' AND u.is_active = 1
    WHERE c.teacher_id = ? AND c.is_active = 1
    GROUP BY c.id
    ORDER BY c.day_of_week, c.start_time
  `).all(user.sub)) as any[]

  // Attach weekly usage stats per class, scoped to the class subject
  const enriched = (await Promise.all(rows.map(async (cls: any) => {
    const weeklyRows = (await db.query(`
      SELECT COUNT(*) as prompts_week, COUNT(DISTINCT p.user_id) as active_week
      FROM prompt_logs p JOIN users u ON p.user_id = u.id
      WHERE p.school_id = ? AND u.grade = ? AND u.group_name = ?
        AND u.role = 'estudiante' AND p.created_at >= ?
        AND p.subject IS NOT NULL AND LOWER(p.subject) LIKE ?
    `).get(user.schoolId, cls.grade, cls.group_name, weekAgo, `%${cls.subject.toLowerCase().slice(0, 6)}%`)) as any
    return {
      ...cls,
      prompts_week: weeklyRows?.prompts_week ?? 0,
      active_week: weeklyRows?.active_week ?? 0,
    }
  })))

  return c.json(enriched)
})

teacherRoutes.post('/classes', requireRole('admin'), async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (!body?.grade || !body?.group_name || !body?.subject) {
    return c.json({ error: 'Grado, grupo y materia son requeridos' }, 400)
  }
  if (![6, 7, 8, 10, 11, 12].includes(Number(body.grade))) {
    return c.json({ error: 'Grado inválido' }, 400)
  }
  const id = newId()
  await db.run(`
    INSERT INTO classes (id, teacher_id, school_id, grade, group_name, subject)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [id, user.sub, user.schoolId, Number(body.grade), String(body.group_name).trim(), String(body.subject).trim()])
  return c.json({ id }, 201)
})

// Monitor — live feed of student prompts (restricted to teacher's assigned classes + subjects)
teacherRoutes.get('/monitor', async (c) => {
  const user = c.get('user')
  const classId = c.req.query('classId')
  let grade = c.req.query('grade')
  let group = c.req.query('group')
  const agent = c.req.query('agent')
  const limit = Math.min(Number(c.req.query('limit') ?? 50), 100)

  let selectedClass: any = null
  if (classId) {
    selectedClass = await db.query(`SELECT grade, group_name, subject FROM classes
      WHERE id = ? AND teacher_id = ? AND school_id = ? AND is_active = 1`)
      .get(classId, user.sub, user.schoolId) as any
    if (!selectedClass) return c.json({ error: 'Clase no encontrada' }, 404)
    grade = String(selectedClass.grade)
    group = selectedClass.group_name
  }

  // Build per-class subject map for post-filtering
  const teacherClasses = (await db.query(
    `SELECT grade, group_name, subject FROM classes WHERE teacher_id = ? AND is_active = 1`
  ).all(user.sub)) as any[]
  const classSubjectMap = new Map<string, string[]>()
  for (const cls of teacherClasses) {
    const key = `${cls.grade}-${cls.group_name}`
    if (!classSubjectMap.has(key)) classSubjectMap.set(key, [])
    classSubjectMap.get(key)!.push(cls.subject as string)
  }
  if (selectedClass) {
    classSubjectMap.set(`${selectedClass.grade}-${selectedClass.group_name}`, [selectedClass.subject])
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

  const rows = (await db.query(query).all(...params)) as any[]

  // Keep only prompts whose subject maps to this teacher's subject for that class
  const filtered = rows.filter(row => {
    const subjects = classSubjectMap.get(`${row.grade}-${row.group_name}`) ?? []
    if (subjects.length === 0 || !row.subject) return false
    return normalizeSubject(row.subject, subjects) !== null
  }).slice(0, limit)

  return c.json(filtered)
})

// Aggregated question wording for the teacher's own class. This backs the
// teacher's "What my students ask" view without exposing student identities.
teacherRoutes.get('/topics', async (c) => {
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

  // All prompts for keyword extraction (all subjects — for general view)
  const allPromptTexts = (await db.query(`
    SELECT p.prompt FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} ${gradeFilter}
    ORDER BY p.created_at DESC LIMIT 200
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

// Key concepts
// Keep the old URLs as an explicit authorization boundary while clients move
// to /api/admin/limits. Teachers receive 403 instead of accidentally retaining
// access through a stale client; administrators get a clear migration error.
teacherRoutes.get('/limits', requireRole('admin'), (c) => c.json({ error: 'Usa /api/admin/limits' }, 410))
teacherRoutes.put('/limits', requireRole('admin'), (c) => c.json({ error: 'Usa /api/admin/limits' }, 410))

teacherRoutes.get('/concepts', async (c) => {
  const user = c.get('user')
  const rows = (await db.query(`
    SELECT * FROM key_concepts WHERE teacher_id = ? ORDER BY grade, subject
  `).all(user.sub)) as any[]
  return c.json(rows.map(r => ({ ...r, concepts: JSON.parse(r.concepts) })))
})

teacherRoutes.put('/concepts', async (c) => {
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

// GET /api/teacher/class-notes/:classId?date=YYYY-MM-DD
teacherRoutes.get('/class-notes/:classId', async (c) => {
  const user = c.get('user')
  const classId = c.req.param('classId')
  const dateFilter = c.req.query('date')

  const cls = (await db.query(`SELECT id FROM classes WHERE id = ? AND teacher_id = ? AND is_active = 1`).get(classId, user.sub)) as any
  if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)

  const whereClause = dateFilter
    ? `n.class_id = ? AND n.teacher_id = ? AND n.note_date = ?`
    : `n.class_id = ? AND n.teacher_id = ?`
  const params: any[] = dateFilter ? [classId, user.sub, dateFilter] : [classId, user.sub]

  const rows = (await db.query(`
    SELECT n.id, n.class_id, n.note_date, n.content, n.created_at, n.updated_at
    FROM class_notes n
    WHERE ${whereClause}
    ORDER BY n.note_date DESC
  `).all(...params)) as any[]

  const notes = (await Promise.all(rows.map(async (n) => {
    const files = (await db.query(`
      SELECT id, note_id, filename, mime_type, file_size, created_at
      FROM class_note_files WHERE note_id = ? ORDER BY created_at ASC
    `).all(n.id)) as any[]
    return { ...n, files }
  })))

  return c.json(notes)
})

// PUT /api/teacher/class-notes/:classId — upsert note text for a date
teacherRoutes.put('/class-notes/:classId', async (c) => {
  const user = c.get('user')
  const classId = c.req.param('classId')
  const body = await c.req.json().catch(() => null)
  if (!body?.note_date) return c.json({ error: 'note_date requerido' }, 400)

  const cls = (await db.query(`SELECT id FROM classes WHERE id = ? AND teacher_id = ? AND is_active = 1`).get(classId, user.sub)) as any
  if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)

  const existing = (await db.query(`SELECT id FROM class_notes WHERE class_id = ? AND teacher_id = ? AND note_date = ?`)
    .get(classId, user.sub, body.note_date)) as any

  if (existing) {
    await db.run(`UPDATE class_notes SET content = ?, updated_at = ${db.now} WHERE id = ?`, [body.content ?? '', existing.id])
    return c.json({ id: existing.id, updated: true })
  }

  const id = newId()
  await db.run(`INSERT INTO class_notes (id, class_id, teacher_id, note_date, content) VALUES (?, ?, ?, ?, ?)`,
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

  const cls = (await db.query(`SELECT id FROM classes WHERE id = ? AND teacher_id = ? AND is_active = 1`).get(classId, user.sub)) as any
  if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)

  let noteId: string
  const existing = (await db.query(`SELECT id FROM class_notes WHERE class_id = ? AND teacher_id = ? AND note_date = ?`)
    .get(classId, user.sub, body.note_date)) as any
  if (existing) {
    noteId = existing.id
  } else {
    noteId = newId()
    await db.run(`INSERT INTO class_notes (id, class_id, teacher_id, note_date, content) VALUES (?, ?, ?, ?, '')`,
      [noteId, classId, user.sub, body.note_date])
  }

  const fileId = newId()
  const approxSize = Math.round(body.file_data.length * 0.75)
  await db.run(`INSERT INTO class_note_files (id, note_id, class_id, teacher_id, filename, mime_type, file_size, file_data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [fileId, noteId, classId, user.sub, body.filename, body.mime_type ?? null, approxSize, body.file_data])

  return c.json({ id: fileId, note_id: noteId, filename: body.filename, mime_type: body.mime_type ?? null, file_size: approxSize }, 201)
})

// GET /api/teacher/class-note-files/:fileId — fetch file data for viewing/download
teacherRoutes.get('/class-note-files/:fileId', async (c) => {
  const user = c.get('user')
  const fileId = c.req.param('fileId')
  const file = (await db.query(`SELECT id, filename, mime_type, file_data FROM class_note_files WHERE id = ? AND teacher_id = ?`)
    .get(fileId, user.sub)) as any
  if (!file) return c.json({ error: 'Archivo no encontrado' }, 404)
  return c.json(file)
})

// DELETE /api/teacher/class-note-files/:fileId — remove a file attachment
teacherRoutes.delete('/class-note-files/:fileId', async (c) => {
  const user = c.get('user')
  const fileId = c.req.param('fileId')
  const file = (await db.query(`SELECT id FROM class_note_files WHERE id = ? AND teacher_id = ?`).get(fileId, user.sub)) as any
  if (!file) return c.json({ error: 'Archivo no encontrado' }, 404)
  await db.run('DELETE FROM class_note_files WHERE id = ?', [fileId])
  return c.json({ ok: true })
})

teacherRoutes.get('/book-context', async (c) => {
  const grade = Number(c.req.query('grade'))
  const subject = c.req.query('subject')
  if (!grade || !subject) {
    return c.json({ error: 'Grado y materia requeridos' }, 400)
  }
  const { getSubjectChunkCount, getSubjectBooks } = await import('../services/rag')
  const chunkCount = (await getSubjectChunkCount(grade, subject))
  const books = (await getSubjectBooks(grade, subject))
  const toc = (await db.query(`
    SELECT id, unit_name, page_number, book_title, item_order, depth, discipline
    FROM toc_items
    WHERE grade = ? AND subject = ? AND depth > 0
    ORDER BY item_order ASC
  `).all(grade, subject)) as Array<{ unit_name: string; page_number: number | null; book_title: string; item_order: number }>

  return c.json({ chunkCount, books, toc })
})

/**
 * The curriculum tree for a class, grouped by discipline.
 *
 * A SEP campo formativo holds several disciplines — `Saberes y Pensamiento
 * Científico` covers Matemáticas AND Biología — so a flat unit list ordered by
 * `item_order` shows a biology teacher twenty maths topics before reaching any
 * of theirs. Grouping is the point of this endpoint.
 *
 * Availability is reported per DISCIPLINE, not per unit. Chunk→unit binding
 * relies on page numbers recorded at PDF ingest, which are unreliable for many
 * books, so a per-unit count would read 0 almost everywhere and grey out topics
 * that actually have content behind them.
 */
teacherRoutes.get('/curriculum', async (c) => {
  const user = c.get('user')
  const classId = c.req.query('classId')
  if (!classId) return c.json({ error: 'classId requerido' }, 400)

  const cls = (await getTeacherClass(user.sub, classId))
  if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)

  const { getSubjectChunkCount } = await import('../services/rag')
  const subjectChunkCount = (await getSubjectChunkCount(cls.grade, cls.subject))

  const rows = (await db.query(`
    SELECT id, unit_name, page_number, page_end, book_title, item_order,
           depth, discipline, parent_id, is_exact_science
    FROM toc_items
    WHERE grade = ? AND subject = ? AND depth > 0
    ORDER BY item_order ASC
  `).all(cls.grade, cls.subject)) as Array<{
    id: string; unit_name: string; page_number: number | null; page_end: number | null
    book_title: string; item_order: number; depth: number
    discipline: string | null; parent_id: string | null; is_exact_science: number | null
  }>

  // How much ingested content sits behind each discipline. Used to disable a
  // whole branch when its book was never ingested, which is the case a teacher
  // can actually act on ("ask the administrator to load this book").
  const perDiscipline = (await db.query(`
    SELECT COALESCE(discipline, '') AS d, COUNT(*) AS c
    FROM pdf_chunks WHERE grade = ? AND subject = ? GROUP BY 1
  `).all(cls.grade, cls.subject)) as Array<{ d: string; c: number }>
  const unresolvedChunks = perDiscipline.find((r) => r.d === '')?.c ?? 0
  const chunksByDiscipline = new Map(perDiscipline.filter((r) => r.d !== '').map((r) => [r.d, r.c]))

  interface Node {
    id: string; title: string; depth: number
    pageStart: number | null; pageEnd: number | null
    isExactScience: boolean
    children: Node[]
  }

  const nodeOf = (r: (typeof rows)[number]): Node => ({
    id: r.id,
    title: r.unit_name.trim(),
    depth: r.depth,
    pageStart: r.page_number,
    pageEnd: r.page_end,
    isExactScience: r.is_exact_science === 1,
    children: [],
  })

  const byId = new Map<string, Node>()
  for (const r of rows) byId.set(r.id, nodeOf(r))

  // Group by book, then discipline, attaching each node under its parent.
  const books = new Map<string, Map<string, Node[]>>()
  for (const r of rows) {
    const node = byId.get(r.id)!
    const parent = r.parent_id ? byId.get(r.parent_id) : undefined
    if (parent) { parent.children.push(node); continue }

    const disciplineKey = r.discipline ?? ''
    if (!books.has(r.book_title)) books.set(r.book_title, new Map())
    const disciplines = books.get(r.book_title)!
    if (!disciplines.has(disciplineKey)) disciplines.set(disciplineKey, [])
    disciplines.get(disciplineKey)!.push(node)
  }

  return c.json({
    classId: cls.id,
    grade: cls.grade,
    subject: cls.subject,
    subjectChunkCount,
    books: [...books.entries()].map(([title, disciplines]) => ({
      title,
      disciplines: [...disciplines.entries()].map(([name, units]) => ({
        name: name || null,
        // Unresolved chunks count toward every discipline: they belong to this
        // subject and we simply do not know which half of the book they are in.
        chunkCount: (chunksByDiscipline.get(name) ?? 0) + unresolvedChunks,
        isExactScience: units.some((u) => u.isExactScience),
        units,
      })),
    })),
  })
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

  const chunkCount = (await getSubjectChunkCount(grade, subject))
  if (chunkCount === 0) {
    return c.json({
      error: `No hay contenido del libro para ${subject} en este grado. Pide al administrador que ingrese los PDF de la materia.`,
      errorCode: 'book_content_missing',
      errorParams: { subject },
    }, 400)
  }

  // ── Topic-in-corpus validation ─────────────────────────────────────────────
  // Fetch all TOC units for this subject. If none are loaded (import-indices
  // hasn't run yet), skip the check so we don't block all generation.
  // When the TOC is present, every meaningful word (≥4 chars) in the topic
  // must appear in at least one unit name (accent-insensitive via normalizeText).
  // Zero overlap means the topic is out of scope: return 422 with the actual
  // unit list so the teacher can pick a valid topic from the same response body.
  const allTocUnits = (await db.query(
    `SELECT unit_name, depth, discipline, is_exact_science FROM toc_items
     WHERE grade = ? AND subject = ? AND depth > 0 ORDER BY item_order`,
  ).all(grade, subject)) as { unit_name: string; depth: number; discipline: string | null; is_exact_science: number | null }[]

  // Whether the topic matches a unit the ingest pipeline already flagged as
  // exact-science — a far more reliable signal than the keyword regexes in
  // isExactScience() for subjects like "Saberes y Pensamiento Científico",
  // where a topic such as "El teorema de Pitágoras" shares no keyword with
  // either regex but is unambiguously math per the book's own TOC metadata.
  let unitIsExactScience = false

  if (allTocUnits.length > 0) {
    const topicNorm = normalizeText(topic)
    const topicWords = topicNorm.split(/\s+/).filter((w) => w.length >= 4)

    if (topicWords.length > 0) {
      const matchedUnits = allTocUnits.filter((row) => {
        const unitNorm = normalizeText(row.unit_name)
        return topicWords.some((w) => unitNorm.includes(w))
      })
      const topicInToc = matchedUnits.length > 0
      unitIsExactScience = matchedUnits.some((row) => row.is_exact_science === 1)

      if (!topicInToc) {
        // Top-level units only. This used to filter on a leading space AFTER
        // trimming, so the filter never matched and section titles leaked into
        // the suggestions. `depth` makes the intent explicit.
        const availableTopics = allTocUnits
          .filter((r) => r.depth === 1)
          .map((r) => r.unit_name.trim())
          .slice(0, 15)
        return c.json({
          error: `"${topic}" no está en el índice del libro de ${subject}. Elige un tema de la lista.`,
          errorCode: 'book_topic_not_in_index',
          errorParams: { topic, subject },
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
      errorCode: 'book_topic_content_missing',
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
        errorCode: 'book_topic_off_topic',
        errorParams: { topic },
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
  const publishedRows = (await db.query(`
    SELECT questions FROM published_quizzes
    WHERE teacher_id = ? AND grade = ? AND subject = ?
    ORDER BY created_at DESC LIMIT 20
  `).all(user.sub, grade, subject)) as { questions: string }[]

  const publishedStems = new Set<string>()
  for (const row of publishedRows) {
    try {
      const qs = JSON.parse(row.questions) as Array<{ pregunta: string }>
      for (const q of qs) {
        if (q?.pregunta) publishedStems.add(duplicateSignature(q.pregunta))
      }
    } catch {}
  }
  for (const stem of getDraftStems(user.sub, grade, subject)) publishedStems.add(stem)

  const deduplicateAgainstPublished = (qs: QuizQuestion[]) =>
    dropDuplicateStems(qs, publishedStems)

  // filterOffTopicQuestions builds its vocabulary from the Spanish source
  // chunks and checks generated questions for word overlap — a real defense
  // against contamination in Spanish output, but it has zero overlap with
  // English-translated questions by construction (different language
  // entirely), so it silently rejected every English question regardless of
  // topic. The pre-generation checks above (topic-in-TOC, on-topic chunk
  // count) already validate against the Spanish source before generation
  // even runs, so English output isn't left unguarded — just skip this
  // Spanish-specific post-check for it.
  const applyOffTopicFilter = (qs: QuizQuestion[]) =>
    lang === 'en' ? qs : filterOffTopicQuestions(qs, chunks, topicTerms)

  const result = await callAI({
    systemPrompt: buildQuizSystemPrompt(askFor, topic, subject, grade, context, lang, unitIsExactScience),
    userMessage: lang === 'en'
      ? `Book topic / unit: ${topic}`
      : `Tema o unidad del libro: ${topic}`,
    maxTokens: maxTok,
    temperature: 0.35,
  })

  let questions = deduplicateAgainstPublished(applyOffTopicFilter(
    sanitizeQuizQuestions(parseQuizLines(result.text), topic, lang, subject, unitIsExactScience),
  ))

  if (questions.length < numQ) {
    const retryLang = lang === 'en' ? 'English' : 'español'
    const retry = await callAI({
      systemPrompt: `${buildQuizSystemPrompt(askFor, topic, subject, grade, context, lang, unitIsExactScience)}

Generate ${askFor} distinct questions. Output language: ${retryLang} only.`,
      userMessage: lang === 'en'
        ? `Generate ${askFor} questions about: ${topic}`
        : `Genera ${askFor} preguntas sobre: ${topic}`,
      maxTokens: maxTok,
      temperature: 0.3,
    })
    const retryQuestions = deduplicateAgainstPublished(applyOffTopicFilter(
      sanitizeQuizQuestions(parseQuizLines(retry.text), topic, lang, subject, unitIsExactScience),
    ))
    // Merge: keep valid questions from both passes (retry fills gaps, first pass isn't discarded)
    const seen = new Set(questions.map((q) => duplicateSignature(q.pregunta)))
    for (const q of retryQuestions) {
      if (!seen.has(duplicateSignature(q.pregunta))) {
        questions = [...questions, q]
        seen.add(duplicateSignature(q.pregunta))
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

  // Remember these stems so the next draft regeneration for this teacher +
  // grade + subject (before anything is published) doesn't repeat them.
  addDraftStems(user.sub, grade, subject, questions)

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

async function getTeacherClass(teacherId: string, classId: string) {
  return (await db.query(`
    SELECT id, grade, group_name, subject, school_id FROM classes
    WHERE id = ? AND teacher_id = ? AND is_active = 1
  `).get(classId, teacherId)) as { id: string; grade: number; group_name: string; subject: string; school_id: string } | null
}

// Publish quiz to a class (students in that grade + group see it)
teacherRoutes.post('/quizzes/publish', atomicRoute(async (c) => {
  const user = c.get('user')
  await lockPublication(`publications:${user.sub}`)
  const body = await c.req.json().catch(() => null)
  if (!body?.classId || !Array.isArray(body?.questions) || body.questions.length === 0) {
    return c.json({ error: 'Clase y preguntas son requeridos' }, 400)
  }
  const cls = (await getTeacherClass(user.sub, String(body.classId)))
  if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)

  await renumberPublishedQuizzes(user.sub, cls.grade, cls.group_name, cls.subject)

  const numRow = (await db.query(`
    SELECT COALESCE(MAX(quiz_number), 0) as n FROM published_quizzes
    WHERE teacher_id = ? AND grade = ? AND group_name = ? AND subject = ?
  `).get(user.sub, cls.grade, cls.group_name, cls.subject)) as { n: number }
  const quizNumber = (numRow?.n ?? 0) + 1
  const title = `Cuestionario ${quizNumber}`
  const id = newId()
  try {
    await db.run(`
      INSERT INTO published_quizzes (id, teacher_id, school_id, class_id, grade, group_name, subject, title, questions, quiz_number)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [id, user.sub, cls.school_id, cls.id, cls.grade, cls.group_name, cls.subject,
        title, JSON.stringify(body.questions), quizNumber])
  } catch (err) {
    console.error('[quizzes/publish]', err)
    return c.json({ error: 'No se pudo guardar el quiz. Reinicia el servidor backend para aplicar migraciones.' }, 500)
  }
  return c.json({ id, quiz_number: quizNumber, grade: cls.grade, group_name: cls.group_name, subject: cls.subject }, 201)
}))

teacherRoutes.get('/quizzes', async (c) => {
  const user = c.get('user')
  const rows = (await db.query(`
    SELECT id, grade, group_name, subject, title, quiz_number, created_at,
           (SELECT COUNT(*) FROM quiz_attempts qa WHERE qa.quiz_id = published_quizzes.id) as attempt_count
    FROM published_quizzes WHERE teacher_id = ?
    ORDER BY created_at DESC
  `).all(user.sub)) as any[]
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
    await renumberPublishedQuizzes(user.sub, Number(grade), group, subject)
  }

  const quizConds = ['pq.teacher_id = ?']
  const quizParams: unknown[] = [user.sub]
  if (grade) { quizConds.push('pq.grade = ?'); quizParams.push(Number(grade)) }
  if (group) { quizConds.push('pq.group_name = ?'); quizParams.push(group) }
  if (subject) { quizConds.push('pq.subject = ?'); quizParams.push(subject) }
  if (quizId) { quizConds.push('pq.id = ?'); quizParams.push(quizId) }

  const quizzes = (await db.query(`
    SELECT pq.id, pq.title, pq.grade, pq.group_name, pq.subject, pq.quiz_number, pq.created_at,
           COUNT(qa.id) as attempt_count
    FROM published_quizzes pq
    LEFT JOIN quiz_attempts qa ON qa.quiz_id = pq.id
    WHERE ${quizConds.join(' AND ')}
    GROUP BY pq.id
    ORDER BY pq.created_at DESC
  `).all(...quizParams)) as any[]

  const attemptConds = ['pq.teacher_id = ?']
  const attemptParams: unknown[] = [user.sub]
  if (grade) { attemptConds.push('pq.grade = ?'); attemptParams.push(Number(grade)) }
  if (group) { attemptConds.push('pq.group_name = ?'); attemptParams.push(group) }
  if (subject) { attemptConds.push('pq.subject = ?'); attemptParams.push(subject) }
  if (studentId) { attemptConds.push('qa.student_id = ?'); attemptParams.push(studentId) }
  if (quizId) { attemptConds.push('pq.id = ?'); attemptParams.push(quizId) }

  const attempts = (await db.query(`
    SELECT qa.id, qa.quiz_id, qa.student_id, qa.score, qa.total, qa.submitted_at,
           u.nombre as student_nombre, u.apellido as student_apellido,
           pq.title as quiz_title, pq.subject, pq.grade, pq.group_name, pq.quiz_number
    FROM quiz_attempts qa
    JOIN published_quizzes pq ON pq.id = qa.quiz_id
    JOIN users u ON u.id = qa.student_id
    WHERE ${attemptConds.join(' AND ')}
    ORDER BY qa.submitted_at DESC
  `).all(...attemptParams)) as any[]

  return c.json({ quizzes, attempts })
})

teacherRoutes.delete('/quizzes/:id', atomicRoute(async (c) => {
  const user = c.get('user')
  await lockPublication(`publications:${user.sub}`)
  const quizId = c.req.param('id')
  const row = (await db.query(`
    SELECT id, grade, group_name, subject FROM published_quizzes
    WHERE id = ? AND teacher_id = ?
  `).get(quizId, user.sub)) as { id: string; grade: number; group_name: string; subject: string } | null
  if (!row) return c.json({ error: 'Quiz no encontrado' }, 404)
  await db.run('DELETE FROM quiz_attempts WHERE quiz_id = ?', [quizId])
  await db.run('DELETE FROM published_quizzes WHERE id = ?', [quizId])
  await renumberPublishedQuizzes(user.sub, row.grade, row.group_name, row.subject)
  return c.json({ ok: true })
}))

teacherRoutes.delete('/quiz-attempts/:id', async (c) => {
  const user = c.get('user')
  const attemptId = c.req.param('id')
  const row = (await db.query(`
    SELECT qa.id FROM quiz_attempts qa
    JOIN published_quizzes pq ON pq.id = qa.quiz_id
    WHERE qa.id = ? AND pq.teacher_id = ?
  `).get(attemptId, user.sub))
  if (!row) return c.json({ error: 'Intento no encontrado' }, 404)
  await db.run('DELETE FROM quiz_attempts WHERE id = ?', [attemptId])
  return c.json({ ok: true })
})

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
teacherRoutes.post('/assignments/rubric', bodyLimit({ maxSize: 15 * 1024 * 1024 }), async c => {
  const body = await c.req.json().catch(() => null)
  const file = validateAssignmentFile(body?.file)
  if (!file) return c.json({ error: 'Archivo de rúbrica inválido (máximo 10 MB).' }, 400)
  const parsed = await extractTextFromDocument(file.file_data, file.mime_type, file.filename)
  if (!parsed.success || !parsed.text.trim()) return c.json({ error: 'No se pudo leer la rúbrica. Usa un documento con texto legible.' }, 422)
  if (parsed.text.length > 30000) return c.json({ error: 'La rúbrica es demasiado larga (máximo 30000 caracteres).' }, 400)
  return c.json({ filename: file.filename, text: parsed.text })
})

teacherRoutes.post('/assignments/generate', async (c) => {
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
    await import('../services/rag')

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
teacherRoutes.post('/assignments', atomicRoute(async (c) => {
  const user = c.get('user')
  await lockPublication(`publications:${user.sub}`)
  const body = await c.req.json().catch(() => null)
  if (!body?.classId || typeof body?.instructions !== 'string' || !body.instructions.trim()) {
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
      rubric, auto_release, sources, unit_id
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [id, user.sub, cls.school_id, cls.id, cls.grade, cls.group_name, cls.subject,
      assignmentType === 'upload' ? customTitle || `Tarea ${assignmentNumber}` : title, instructions,
      body.dueAt ?? null, assignmentType, questionsJson, maxScore, assignmentNumber,
      rubric, autoRelease, sourcesJson, unitId])
  return c.json({
    id, assignment_number: assignmentNumber,
    grade: cls.grade, group_name: cls.group_name, subject: cls.subject,
    assignment_type: assignmentType,
    auto_release: false,
  }, 201)
}))

teacherRoutes.delete('/assignments/:id', atomicRoute(async (c) => {
  const user = c.get('user')
  await lockPublication(`publications:${user.sub}`)
  const assignmentId = c.req.param('id')
  const row = (await db.query(`
    SELECT id, grade, group_name, subject FROM published_assignments
    WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub)) as { id: string; grade: number; group_name: string; subject: string } | null
  if (!row) return c.json({ error: 'Tarea no encontrada' }, 404)

  await db.run('DELETE FROM assignment_submissions WHERE assignment_id = ?', [assignmentId])
  await db.run('DELETE FROM published_assignments WHERE id = ?', [assignmentId])
  await renumberPublishedAssignments(user.sub, row.grade, row.group_name, row.subject)
  return c.json({ ok: true })
}))

teacherRoutes.get('/assignments', async (c) => {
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

teacherRoutes.get('/submissions/:id/preview', c => downloadAssignmentFile(c, 'docente', true))

teacherRoutes.get('/assignments/:id/submissions', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')
  const assignment = (await db.query(`
    SELECT id, title, subject, grade, group_name, instructions, assignment_type, questions, max_score, rubric, assignment_number
    FROM published_assignments
    WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub)) as any
  if (!assignment) return c.json({ error: 'Tarea no encontrada' }, 404)

  const submissions = (await db.query(`
    SELECT s.id, s.content, s.score, s.feedback, s.status, s.submitted_at, s.graded_at,
           s.ai_score, s.ai_feedback, s.grading_method, s.released, s.extra_credit, s.grading_error, s.grading_attempts, s.grading_token,
           u.nombre, u.apellido, u.id as student_id, f.filename, f.mime_type, f.size_bytes
    FROM assignment_submissions s
    LEFT JOIN assignment_files f ON f.submission_id = s.id
    JOIN users u ON u.id = s.student_id
    WHERE s.assignment_id = ?
    ORDER BY s.submitted_at DESC
  `).all(assignmentId)) as any[]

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

  const assignment = (await db.query(`
    SELECT id, title, subject, instructions, assignment_type, questions, max_score, rubric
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
        maxScore,
        submissionContent: sub.content,
        subject: assignment.subject,
        studentName: 'Estudiante',
      })
      const breakdownJson = graded.questionBreakdown ? JSON.stringify(graded.questionBreakdown) : null
      await db.run(`
        UPDATE assignment_submissions
        SET ai_score = ?, ai_feedback = ?, grading_method = 'ai', status = 'graded',
            question_breakdown = ?, grading_error = NULL, grading_attempts = grading_attempts + 1
        WHERE id = ?
      `, [graded.score, graded.feedback, breakdownJson, sub.id])
      results.push({ submissionId: sub.id, ai_score: graded.score, ai_feedback: graded.feedback })
    } catch (err) {
      // One bad submission must not abort the batch.
      const message = err instanceof Error ? err.message : String(err)
      console.error(`[teacher/ai-grade] submission=${sub.id} failed:`, err)
      await db.run(
        `UPDATE assignment_submissions
         SET grading_error = ?, grading_attempts = grading_attempts + 1
         WHERE id = ?`,
        [message, sub.id],
      )
      failures.push({ submissionId: sub.id, error: message })
    }
  }

  return c.json({ graded: results.length, failed: failures.length, results, failures })
})

// Confirm AI draft (or manual) grade and release to student
teacherRoutes.post('/assignments/submissions/:id/confirm', async (c) => {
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

  await db.run(`
    UPDATE assignment_submissions
    SET score = ?, extra_credit = ?, feedback = ?, status = 'graded', graded_at = ${db.now}, released = 1, grading_token = NULL
    WHERE id = ?
  `, [score, extraCredit, feedback, submissionId])
  return c.json({ ok: true, score, feedback, released: true })
})

teacherRoutes.patch('/assignments/submissions/:id', async (c) => {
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
teacherRoutes.post('/assignments/:id/publish-all', async (c) => {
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
    SELECT id, ai_score, ai_feedback, score, feedback, extra_credit
    FROM assignment_submissions
    WHERE assignment_id = ? AND released = 0
      AND (ai_score IS NOT NULL OR (status = 'graded' AND score IS NOT NULL))
  `).all(assignmentId)) as any[]

  let published = 0
  for (const sub of candidates) {
    const ov = overrides[sub.id]
    const rawScore = ov?.score !== undefined
      ? Number(ov.score)
      : (sub.ai_score ?? sub.score) + (sub.extra_credit ?? 0)
    const score = Math.round(Number(rawScore))
    if (Number.isNaN(score) || score < 0 || score > maxScore) continue
    const feedback = ov?.feedback ?? sub.ai_feedback ?? sub.feedback ?? null
    await db.run(`
      UPDATE assignment_submissions
      SET score = ?, feedback = ?, status = 'graded', graded_at = ${db.now}, released = 1, grading_method = 'ai'
      WHERE id = ? AND released = 0
    `, [score, feedback, sub.id])
    published++
  }

  return c.json({ ok: true, published })
})

// Export assignment grades as CSV data
teacherRoutes.get('/assignments/:id/csv', async (c) => {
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

  const esc = (v: string | number | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`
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
    `SELECT analysis_json, analyzed_at, prompt_count FROM pedagogy_cache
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
teacherRoutes.get('/pedagogy/debug', requireRole('admin'), async (c) => {
  const user = c.get('user')
  const gradeQ = c.req.query('grade')
  const groupQ = c.req.query('group')
  const days = Math.min(Number(c.req.query('days') ?? 7), 30)
  const since = Math.floor(Date.now() / 1000) - days * 86400

  const myClasses = (await db.query(`SELECT id, grade, group_name, subject, is_active FROM classes WHERE teacher_id = ?`).all(user.sub)) as any[]
  const schoolPromptCount = (await db.query(`SELECT COUNT(*) as cnt FROM prompt_logs WHERE school_id = ?`).get(user.schoolId)) as any
  const gradeGroupPrompts = gradeQ && groupQ ? (await db.query(`
    SELECT COUNT(*) as cnt FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE p.school_id = ? AND u.grade = ? AND u.group_name = ? AND p.created_at >= ?
  `).get(user.schoolId, Number(gradeQ), groupQ, since)) as any : null
  const directJoin = gradeQ && groupQ && myClasses.length > 0 ? (await db.query(`
    SELECT COUNT(*) as cnt FROM prompt_logs p
    JOIN users u ON p.user_id = u.id
    JOIN classes cls ON cls.teacher_id = ? AND cls.grade = u.grade AND cls.group_name = u.group_name AND cls.is_active = 1
    WHERE p.school_id = ? AND p.created_at >= ? AND u.grade = ? AND u.group_name = ?
  `).get(user.sub, user.schoolId, since, Number(gradeQ), groupQ)) as any : null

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
    return c.json({ error: err?.message ?? 'Error en análisis' }, 500)
  }
})

// Stats for a specific class — used by the home page dropdown
teacherRoutes.get('/class-stats', async (c) => {
  const user = c.get('user')
  const grade = c.req.query('grade')
  const group = c.req.query('group')
  if (!grade || !group) return c.json({ error: 'grade and group required' }, 400)

  const ownsClass = (await db.query(
    `SELECT 1 FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).get(user.sub, Number(grade), group))
  if (!ownsClass) return c.json({ error: 'Acceso denegado' }, 403)

  const todayStart = mexicoDayStart()

  const totalStudents = ((await db.query(
    `SELECT COUNT(*) as cnt FROM users WHERE school_id = ? AND grade = ? AND group_name = ? AND role = 'estudiante' AND is_active = 1`
  ).get(user.schoolId, Number(grade), group)) as any)?.cnt ?? 0

  const activeToday = ((await db.query(
    `SELECT COUNT(DISTINCT p.user_id) as cnt FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND u.grade = ? AND u.group_name = ? AND p.created_at >= ?`
  ).get(user.schoolId, Number(grade), group, todayStart)) as any)?.cnt ?? 0

  const promptsToday = ((await db.query(
    `SELECT COUNT(*) as cnt FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND u.grade = ? AND u.group_name = ? AND p.created_at >= ?`
  ).get(user.schoolId, Number(grade), group, todayStart)) as any)?.cnt ?? 0

  return c.json({ totalStudents, activeToday, promptsToday })
})

// All prompts for a specific student (teacher's class only, scoped to teacher's subject)
teacherRoutes.get('/student/:studentId/prompts', async (c) => {
  const user = c.get('user')
  const studentId = c.req.param('studentId')

  const student = (await db.query(
    `SELECT u.id, u.nombre, u.apellido, u.grade, u.group_name
     FROM users u WHERE u.id = ? AND u.school_id = ? AND u.role = 'estudiante'
     AND EXISTS (
       SELECT 1 FROM classes c
       WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
     )`
  ).get(studentId, user.schoolId, user.sub)) as any
  if (!student) return c.json({ error: 'Not found' }, 404)

  const teacherSubjects = ((await db.query(
    `SELECT subject FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).all(user.sub, student.grade, student.group_name)) as any[]).map(r => r.subject as string)

  const allPrompts = (await db.query(
    `SELECT id, agent, subject, prompt, response_preview, created_at
     FROM prompt_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 200`
  ).all(studentId)) as any[]

  const prompts = allPrompts.filter(p =>
    p.subject && normalizeSubject(p.subject, teacherSubjects) !== null
  ).slice(0, 50)

  return c.json({ student, prompts })
})

// Dashboard summary for teacher home
teacherRoutes.get('/dashboard', async (c) => {
  const user = c.get('user')
  const todayStart = mexicoDayStart()

  const classCount = ((await db.query(
    'SELECT COUNT(*) as cnt FROM classes WHERE teacher_id = ? AND is_active = 1'
  ).get(user.sub)) as any)?.cnt ?? 0

  const studentCount = ((await db.query(
    `SELECT COUNT(DISTINCT u.id) as cnt
     FROM users u JOIN classes c ON c.school_id = u.school_id AND c.grade = u.grade AND c.group_name = u.group_name
     WHERE c.teacher_id = ? AND c.is_active = 1 AND u.role = 'estudiante' AND u.is_active = 1`
  ).get(user.sub)) as any)?.cnt ?? 0

  const promptsToday = ((await db.query(
    `SELECT COUNT(*) as cnt FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND p.created_at >= ?
     AND EXISTS (
       SELECT 1 FROM classes c
       WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
     )`
  ).get(user.schoolId, todayStart, user.sub)) as any)?.cnt ?? 0

  const activeToday = ((await db.query(
    `SELECT COUNT(DISTINCT p.user_id) as cnt FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND p.created_at >= ?
     AND EXISTS (
       SELECT 1 FROM classes c
       WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
     )`
  ).get(user.schoolId, todayStart, user.sub)) as any)?.cnt ?? 0

  return c.json({ classCount, studentCount, promptsToday, activeToday })
})

// Single class by id
teacherRoutes.get('/classes/:id', async (c) => {
  const user = c.get('user')
  const id = c.req.param('id')
  const row = (await db.query(
    `SELECT c.id, c.grade, c.group_name, c.subject, c.is_active, c.created_at,
            COUNT(u.id) as student_count
     FROM classes c
     LEFT JOIN users u ON u.school_id = c.school_id AND u.grade = c.grade
       AND u.group_name = c.group_name AND u.role = 'estudiante' AND u.is_active = 1
     WHERE c.teacher_id = ? AND c.id = ?
     GROUP BY c.id`
  ).get(user.sub, id)) as any
  if (!row) return c.json({ error: 'Not found' }, 404)
  return c.json(row)
})

// Activity for a specific class (grade + group) — teacher must own this class, scoped to their subject
teacherRoutes.get('/class-activity', async (c) => {
  const user = c.get('user')
  const grade = c.req.query('grade')
  const group = c.req.query('group')
  if (!grade || !group) return c.json({ error: 'grade and group required' }, 400)

  const teacherSubjectRows = (await db.query(
    `SELECT subject FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).all(user.sub, Number(grade), group)) as any[]
  if (teacherSubjectRows.length === 0) return c.json({ error: 'Acceso denegado' }, 403)

  const teacherSubjects = teacherSubjectRows.map((r: any) => r.subject as string)

  const allPrompts = (await db.query(
    `SELECT p.id, p.agent, p.subject, p.prompt, p.created_at, u.nombre, u.apellido
     FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND u.grade = ? AND u.group_name = ? AND u.role = 'estudiante'
     ORDER BY p.created_at DESC LIMIT 100`
  ).all(user.schoolId, Number(grade), group)) as any[]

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

  const studentInfo = (await db.query(
    `SELECT u.id, u.nombre, u.apellido, u.grade, u.group_name
     FROM users u WHERE u.id = ? AND u.school_id = ? AND u.role = 'estudiante'
     AND EXISTS (
       SELECT 1 FROM classes c
       WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
     )`
  ).get(studentId, user.schoolId, user.sub)) as any

  if (!studentInfo) return c.json({ error: 'Not found' }, 404)

  const teacherSubjects = ((await db.query(
    `SELECT subject FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).all(user.sub, studentInfo.grade, studentInfo.group_name)) as any[]).map(r => r.subject as string)

  // Fetch all prompts for this student then filter by teacher's subject
  const todayStart = mexicoDayStart()
  const allPrompts = (await db.query(
    `SELECT subject, created_at, ${db.day("created_at")} as day
     FROM prompt_logs WHERE user_id = ? ORDER BY created_at DESC`
  ).all(studentId)) as any[]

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

  const ownsClass = (await db.query(
    `SELECT 1 FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).get(user.sub, Number(grade), group))
  if (!ownsClass) return c.json({ error: 'Acceso denegado' }, 403)

  const students = (await db.query(`
    SELECT u.id, u.nombre, u.apellido,
           COUNT(p.id) as prompts_today,
           MAX(p.created_at) as last_activity,
           (SELECT MAX(pl.created_at) FROM prompt_logs pl WHERE pl.user_id = u.id) as last_seen
    FROM users u
    LEFT JOIN prompt_logs p ON p.user_id = u.id AND p.created_at >= ?
    WHERE u.school_id = ? AND u.grade = ? AND u.group_name = ? AND u.role = 'estudiante' AND u.is_active = 1
    GROUP BY u.id
    ORDER BY u.apellido, u.nombre
  `).all(dayStart, user.schoolId, Number(grade), group)) as any[]

  return c.json(students)
})

// ═══════════════════════════════════════════════════════════════════════════════
// ── BULK GRADING ───────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

// ── GET /api/teacher/bulk-grade/sessions ─────────────────────────────────────
// List last 20 bulk grading sessions for this teacher
teacherRoutes.get('/bulk-grade/sessions', async (c) => {
  const user = c.get('user')
  const rows = (await db.query(`
    SELECT s.id, s.assignment_id, s.title, s.rubric, s.max_score, s.status,
           s.total_docs, s.graded_docs, s.created_at, s.completed_at,
           pa.title as assignment_title, pa.subject, pa.grade, pa.group_name
    FROM bulk_grading_sessions s
    LEFT JOIN published_assignments pa ON pa.id = s.assignment_id
    WHERE s.teacher_id = ?
    ORDER BY s.created_at DESC
    LIMIT 20
  `).all(user.sub)) as any[]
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
    const asgn = (await db.query(`SELECT id FROM published_assignments WHERE id = ? AND teacher_id = ?`)
      .get(String(body.assignmentId), user.sub)) as any
    if (!asgn) return c.json({ error: 'Tarea no encontrada.' }, 404)
    assignmentId = String(body.assignmentId)
  }

  const id = newId()
  await db.run(`
    INSERT INTO bulk_grading_sessions (id, teacher_id, assignment_id, title, rubric, max_score)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [id, user.sub, assignmentId, String(body.title).trim(), String(body.rubric).trim(), maxScore])

  return c.json({ id }, 201)
})

// ── GET /api/teacher/bulk-grade/sessions/:id ─────────────────────────────────
teacherRoutes.get('/bulk-grade/sessions/:id', async (c) => {
  const user = c.get('user')
  const sessionId = c.req.param('id')

  const session = (await db.query(`
    SELECT s.id, s.assignment_id, s.title, s.rubric, s.max_score, s.status,
           s.total_docs, s.graded_docs, s.created_at, s.completed_at,
           pa.title as assignment_title, pa.subject, pa.grade, pa.group_name,
           pa.instructions as assignment_instructions, pa.assignment_type, pa.questions
    FROM bulk_grading_sessions s
    LEFT JOIN published_assignments pa ON pa.id = s.assignment_id
    WHERE s.id = ? AND s.teacher_id = ?
  `).get(sessionId, user.sub)) as any
  if (!session) return c.json({ error: 'Sesión no encontrada.' }, 404)

  const documents = (await db.query(`
    SELECT id, filename, student_name, ai_score, ai_feedback, per_question_scores,
           percentage, status, error_message, graded_at, created_at, low_confidence
    FROM bulk_grading_documents
    WHERE session_id = ?
    ORDER BY created_at ASC
  `).all(sessionId)) as any[]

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

  const session = (await db.query(`SELECT id, status, total_docs FROM bulk_grading_sessions WHERE id = ? AND teacher_id = ?`)
    .get(sessionId, user.sub)) as any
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
    await db.run(`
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
  const pendingCount = ((await db.query(`SELECT COUNT(*) as cnt FROM bulk_grading_documents WHERE session_id = ? AND status = 'pending'`)
    .get(sessionId)) as any).cnt
  const totalCount = ((await db.query(`SELECT COUNT(*) as cnt FROM bulk_grading_documents WHERE session_id = ?`)
    .get(sessionId)) as any).cnt

  await db.run(`UPDATE bulk_grading_sessions SET total_docs = ? WHERE id = ?`, [totalCount, sessionId])

  return c.json({ uploaded: created, total_docs: totalCount, gradable_docs: pendingCount }, 201)
})

// ── DELETE /api/teacher/bulk-grade/documents/:docId ─────────────────────────
// Remove a single document from a session (before grading)
teacherRoutes.delete('/bulk-grade/documents/:docId', async (c) => {
  const user = c.get('user')
  const docId = c.req.param('docId')

  const doc = (await db.query(`
    SELECT d.id, s.teacher_id, s.status as session_status
    FROM bulk_grading_documents d
    JOIN bulk_grading_sessions s ON s.id = d.session_id
    WHERE d.id = ?
  `).get(docId)) as any
  if (!doc || doc.teacher_id !== user.sub) return c.json({ error: 'Documento no encontrado.' }, 404)
  if (doc.session_status === 'processing') return c.json({ error: 'La sesión ya está siendo calificada.' }, 409)

  await db.run('DELETE FROM bulk_grading_documents WHERE id = ?', [docId])
  return c.json({ ok: true })
})

// ── PATCH /api/teacher/bulk-grade/documents/:docId ──────────────────────────
// Update student name or other metadata before grading
teacherRoutes.patch('/bulk-grade/documents/:docId', async (c) => {
  const user = c.get('user')
  const docId = c.req.param('docId')
  const body = await c.req.json().catch(() => null)

  const doc = (await db.query(`
    SELECT d.id, s.teacher_id, s.status as session_status
    FROM bulk_grading_documents d
    JOIN bulk_grading_sessions s ON s.id = d.session_id
    WHERE d.id = ?
  `).get(docId)) as any
  if (!doc || doc.teacher_id !== user.sub) return c.json({ error: 'Documento no encontrado.' }, 404)

  if (body?.student_name !== undefined) {
    await db.run('UPDATE bulk_grading_documents SET student_name = ? WHERE id = ?',
      [String(body.student_name).trim() || null, docId])
  }
  return c.json({ ok: true })
})

// ── POST /api/teacher/bulk-grade/sessions/:id/grade ─────────────────────────
// Grade all pending documents in a session using AI (sequential, returns when done)
teacherRoutes.post('/bulk-grade/sessions/:id/grade', async (c) => {
  const user = c.get('user')
  const sessionId = c.req.param('id')

  const session = (await db.query(`
    SELECT s.id, s.assignment_id, s.title, s.rubric, s.max_score, s.status,
           pa.title as assignment_title, pa.subject, pa.instructions,
           pa.assignment_type, pa.questions
    FROM bulk_grading_sessions s
    LEFT JOIN published_assignments pa ON pa.id = s.assignment_id
    WHERE s.id = ? AND s.teacher_id = ?
  `).get(sessionId, user.sub)) as any
  if (!session) return c.json({ error: 'Sesión no encontrada.' }, 404)
  if (session.status === 'processing') {
    return c.json({ error: 'La sesión ya está siendo calificada. Espera a que termine.' }, 409)
  }

  const pendingDocs = (await db.query(`
    SELECT id, filename, student_name, content_text
    FROM bulk_grading_documents
    WHERE session_id = ? AND status = 'pending' AND content_text != ''
    ORDER BY created_at ASC
  `).all(sessionId)) as any[]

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
  await db.run(`UPDATE bulk_grading_sessions SET status = 'processing' WHERE id = ?`, [sessionId])

  const results: { docId: string; score: number; status: string }[] = []
  let gradedCount = 0
  let errorCount = 0

  for (const doc of pendingDocs) {
    // Mark as grading
    await db.run(`UPDATE bulk_grading_documents SET status = 'grading' WHERE id = ?`, [doc.id])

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

      await db.run(`
        UPDATE bulk_grading_documents
        SET ai_score = ?, ai_feedback = ?, per_question_scores = ?,
            percentage = ?, status = 'graded', graded_at = ${db.now}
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
      await db.run(`UPDATE bulk_grading_sessions SET graded_docs = ? WHERE id = ?`, [gradedCount, sessionId])
    } catch (err: any) {
      errorCount++
      await db.run(`
        UPDATE bulk_grading_documents
        SET status = 'error', error_message = ?
        WHERE id = ?
      `, [err?.message ?? 'Error al calificar con IA', doc.id])
      results.push({ docId: doc.id, score: 0, status: 'error' })
    }
  }

  // Mark session as completed
  await db.run(`
    UPDATE bulk_grading_sessions
    SET status = 'completed', graded_docs = ?, completed_at = ${db.now}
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

  const session = (await db.query(`
    SELECT s.id, s.title, s.max_score, s.created_at,
           pa.subject, pa.grade, pa.group_name
    FROM bulk_grading_sessions s
    LEFT JOIN published_assignments pa ON pa.id = s.assignment_id
    WHERE s.id = ? AND s.teacher_id = ?
  `).get(sessionId, user.sub)) as any
  if (!session) return c.json({ error: 'Sesión no encontrada.' }, 404)

  const docs = (await db.query(`
    SELECT filename, student_name, ai_score, ai_feedback, per_question_scores,
           percentage, status, error_message, graded_at
    FROM bulk_grading_documents
    WHERE session_id = ?
    ORDER BY student_name, filename
  `).all(sessionId)) as any[]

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
teacherRoutes.delete('/bulk-grade/sessions/:id', atomicRoute(async (c) => {
  const user = c.get('user')
  const sessionId = c.req.param('id')

  const session = (await db.query(`SELECT id, status FROM bulk_grading_sessions WHERE id = ? AND teacher_id = ?`)
    .get(sessionId, user.sub)) as any
  if (!session) return c.json({ error: 'Sesión no encontrada.' }, 404)
  if (session.status === 'processing') return c.json({ error: 'No se puede eliminar una sesión en proceso.' }, 409)

  await db.run('DELETE FROM bulk_grading_documents WHERE session_id = ?', [sessionId])
  await db.run('DELETE FROM bulk_grading_sessions WHERE id = ?', [sessionId])
  return c.json({ ok: true })
}))

teacherRoutes.get('/submissions/:id/file', c => downloadAssignmentFile(c, 'docente'))
