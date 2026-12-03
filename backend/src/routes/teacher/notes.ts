import { Hono } from 'hono'
import { db } from '../../db/runtime'
import type { AppEnv } from '../../middleware/auth'
import { uploadRateLimit, writeRateLimit } from '../../middleware/rateLimit'
import { hideRecord } from '../../services/hiddenRecords'
import { newId } from '../../utils/id'
import { getTeacherClass } from './shared'

/** Class notes and their attached files. */
export const notesRoutes = new Hono<AppEnv>()

// GET /api/teacher/class-notes/:classId?date=YYYY-MM-DD
notesRoutes.get('/class-notes/:classId', async (c) => {
  const user = c.get('user')
  const classId = c.req.param('classId')
  const dateFilter = c.req.query('date')

  const cls = await getTeacherClass(user, classId)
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
notesRoutes.put('/class-notes/:classId', async (c) => {
  const user = c.get('user')
  const classId = c.req.param('classId')
  const body = await c.req.json().catch(() => null)
  if (!body?.note_date) return c.json({ error: 'note_date requerido' }, 400)

  const cls = await getTeacherClass(user, classId)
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
notesRoutes.post('/class-notes/:classId/files', uploadRateLimit(), async (c) => {
  const user = c.get('user')
  const classId = c.req.param('classId')
  const body = await c.req.json().catch(() => null)
  if (!body?.note_date || !body?.filename || !body?.file_data) {
    return c.json({ error: 'note_date, filename y file_data son requeridos' }, 400)
  }
  if (body.file_data.length > 14_000_000) { // ~10 MB in base64
    return c.json({ error: 'Archivo demasiado grande (máx 10 MB)' }, 413)
  }

  const cls = await getTeacherClass(user, classId)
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
notesRoutes.get('/class-note-files/:fileId', async (c) => {
  const user = c.get('user')
  const fileId = c.req.param('fileId')
  const file = (await db.query(`SELECT id, filename, mime_type, file_data FROM class_note_files WHERE id = ? AND teacher_id = ?`)
    .get(fileId, user.sub)) as any
  if (!file) return c.json({ error: 'Archivo no encontrado' }, 404)
  return c.json(file)
})

// POST /api/teacher/class-note-files/:fileId/hide — remove a file attachment ("delete":
// kept 30 days in hidden_records, then purged)
notesRoutes.post('/class-note-files/:fileId/hide', writeRateLimit(), async (c) => {
  const user = c.get('user')
  const fileId = c.req.param('fileId')
  const hidden = await hideRecord({
    entity: 'class_note_file', recordId: fileId, schoolId: user.schoolId, hiddenBy: user.sub,
    item: { table: 'class_note_files', where: 'id = ? AND teacher_id = ?', params: [fileId, user.sub] },
  })
  if (!hidden) return c.json({ error: 'Archivo no encontrado' }, 404)
  return c.json({ id: fileId, hidden: true })
})
