import { Hono } from 'hono'
import { db } from '../db/client'
import { authMiddleware, requireRole } from '../middleware/auth'
import { newId } from '../utils/id'
import { callAI } from '../services/openai'

export const teacherRoutes = new Hono()
teacherRoutes.use('*', authMiddleware)
teacherRoutes.use('*', requireRole('docente', 'admin'))

// Classes
teacherRoutes.get('/classes', async (c) => {
  const user = c.get('user')
  const rows = db.query(`
    SELECT c.id, c.grade, c.group_name, c.subject, c.is_active, c.created_at,
           COUNT(u.id) as student_count
    FROM classes c
    LEFT JOIN users u ON u.school_id = c.school_id AND u.grade = c.grade
      AND u.group_name = c.group_name AND u.role = 'estudiante' AND u.is_active = 1
    WHERE c.teacher_id = ? AND c.is_active = 1
    GROUP BY c.id
    ORDER BY c.grade, c.group_name
  `).all(user.sub) as any[]
  return c.json(rows)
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

// Monitor — live feed of student prompts (restricted to teacher's assigned classes)
teacherRoutes.get('/monitor', async (c) => {
  const user = c.get('user')
  const grade = c.req.query('grade')
  const group = c.req.query('group')
  const agent = c.req.query('agent')
  const limit = Math.min(Number(c.req.query('limit') ?? 50), 100)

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
  query += ' ORDER BY p.created_at DESC LIMIT ?'
  params.push(limit)

  const rows = db.query(query).all(...params) as any[]
  return c.json(rows)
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

  const classFilter = `EXISTS (
    SELECT 1 FROM classes c
    WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
  )`

  let gradeFilter = ''
  const params: any[] = [user.schoolId, user.sub, since, until]
  if (grade) { gradeFilter = 'AND u.grade = ?'; params.push(Number(grade)) }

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

  const prompts = db.query(`
    SELECT p.prompt FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE ${timeFilter} ${gradeFilter}
    ORDER BY p.created_at DESC LIMIT 200
  `).all(...params) as any[]

  const keywords = extractKeywords(prompts.map(r => r.prompt))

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

  return c.json({ agentStats, subjectStats, subjectStatsByGrade, hourlyUsage, dailyUsage, keywords, byGrade })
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
    // Common query words to filter
    'explica','explícame','dime','cuáles','puedes','favor','ayuda','qué','cómo','cuál','cuándo','dónde',
    'qué','son','fue','han','tiene','hacer','decir','saber','quiero','necesito','puede','pueden',
  ])

  const freq = new Map<string, number>()

  for (const p of prompts) {
    const allWords = p.toLowerCase().replace(/[¿?¡!.,;:()\[\]"'«»]/g, '').split(/\s+/)

    // Content bigrams: both words must be non-stop and meaningful length
    for (let i = 0; i < allWords.length - 1; i++) {
      const w1 = allWords[i], w2 = allWords[i + 1]
      if (w1.length > 3 && w2.length > 3 && !stopWords.has(w1) && !stopWords.has(w2)) {
        const bigram = `${w1} ${w2}`
        freq.set(bigram, (freq.get(bigram) ?? 0) + 1)
      }
    }

    // Long single content words as fallback (>6 chars filters out short noise)
    for (const w of allWords) {
      if (w.length > 6 && !stopWords.has(w)) {
        freq.set(w, (freq.get(w) ?? 0) + 1)
      }
    }
  }

  return Array.from(freq.entries())
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => {
      // Prefer multi-word phrases over single words
      const aIsPhrase = a.word.includes(' ') ? 1 : 0
      const bIsPhrase = b.word.includes(' ') ? 1 : 0
      if (bIsPhrase !== aIsPhrase) return bIsPhrase - aIsPhrase
      return b.count - a.count
    })
    .slice(0, 20)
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
  const user = c.get('user')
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

// Activity for a specific class (grade + group) — teacher must own this class
teacherRoutes.get('/class-activity', async (c) => {
  const user = c.get('user')
  const grade = c.req.query('grade')
  const group = c.req.query('group')
  if (!grade || !group) return c.json({ error: 'grade and group required' }, 400)

  const ownsClass = db.query(
    `SELECT 1 FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).get(user.sub, Number(grade), group)
  if (!ownsClass) return c.json({ error: 'Acceso denegado' }, 403)

  const recentPrompts = db.query(
    `SELECT p.id, p.agent, p.subject, p.prompt, p.created_at, u.nombre, u.apellido
     FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND u.grade = ? AND u.group_name = ? AND u.role = 'estudiante'
     ORDER BY p.created_at DESC LIMIT 20`
  ).all(user.schoolId, Number(grade), group) as any[]

  const agentUsage = db.query(
    `SELECT p.agent, COUNT(*) as count
     FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND u.grade = ? AND u.group_name = ? AND u.role = 'estudiante'
     GROUP BY p.agent ORDER BY count DESC`
  ).all(user.schoolId, Number(grade), group) as any[]

  const topSubjects = db.query(
    `SELECT p.subject, COUNT(*) as count
     FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND u.grade = ? AND u.group_name = ? AND p.subject IS NOT NULL AND p.subject != ''
     GROUP BY p.subject ORDER BY count DESC LIMIT 5`
  ).all(user.schoolId, Number(grade), group) as any[]

  return c.json({ recentPrompts, agentUsage, topSubjects })
})

// Single student detail for teacher view — teacher must have a class for this student's grade/group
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

  const todayStart = Math.floor(new Date().setHours(0, 0, 0, 0) / 1000)
  const promptsToday = (db.query(
    'SELECT COUNT(*) as cnt FROM prompt_logs WHERE user_id = ? AND created_at >= ?'
  ).get(studentId, todayStart) as any)?.cnt ?? 0

  const totalPrompts = (db.query(
    'SELECT COUNT(*) as cnt FROM prompt_logs WHERE user_id = ?'
  ).get(studentId) as any)?.cnt ?? 0

  const sessionsRow = db.query(
    `SELECT COUNT(DISTINCT strftime('%Y-%m-%d', datetime(created_at, 'unixepoch', 'localtime'))) as cnt
     FROM prompt_logs WHERE user_id = ?`
  ).get(studentId) as any
  const sessions = sessionsRow?.cnt ?? 0

  const subjects = db.query(
    `SELECT subject, COUNT(*) as count
     FROM prompt_logs WHERE user_id = ? AND subject IS NOT NULL AND subject != ''
     GROUP BY subject ORDER BY count DESC LIMIT 6`
  ).all(studentId) as { subject: string; count: number }[]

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
