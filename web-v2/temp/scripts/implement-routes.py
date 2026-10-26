from pathlib import Path
p=Path('backend/src/routes/student.ts');s=p.read_text();s="import { bodyLimit } from 'hono/body-limit'\nimport { atomicRoute } from '../db/atomicRoute'\nimport { validateAssignmentFile, downloadAssignmentFile } from '../services/assignmentFiles'\n"+s
s += '''
// File and submission are committed together; no orphaned uploads or partial submissions.
studentRoutes.post('/assignments/:id/submit-file', bodyLimit({ maxSize: 15 * 1024 * 1024 }), atomicRoute(async c => {
  const user = c.get('user')
  const assignment = await db.query(`SELECT id FROM published_assignments
    WHERE id = ? AND school_id = ? AND grade = ? AND group_name = ? AND assignment_type = 'upload'`)
    .get(c.req.param('id'), user.schoolId, user.grade, user.groupName)
  if (!assignment) return c.json({ error: 'Tarea no encontrada' }, 404)
  const existing = await db.query('SELECT id FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?').get(c.req.param('id'), user.sub)
  if (existing) return c.json({ error: 'Ya enviaste esta tarea' }, 409)
  const body = await c.req.json().catch(() => null)
  const file = validateAssignmentFile(body?.file)
  if (!file) return c.json({ error: 'Archivo inválido. PDF, DOCX, TXT, PNG o JPG, no vacío, máximo 10 MB.' }, 400)
  if (body?.content != null && (typeof body.content !== 'string' || body.content.length > 10000)) return c.json({ error: 'Comentario inválido' }, 400)
  const id = newId()
  await db.run(`INSERT INTO assignment_submissions (id, assignment_id, student_id, content, status)
    VALUES (?, ?, ?, ?, 'pending')`, [id, c.req.param('id'), user.sub, body?.content?.trim() ?? ''])
  await db.run(`INSERT INTO assignment_files (submission_id, filename, mime_type, size_bytes, file_data)
    VALUES (?, ?, ?, ?, ?)`, [id, file.filename, file.mime_type, file.size_bytes, file.file_data])
  return c.json({ id, status: 'pending' }, 201)
}))
studentRoutes.get('/submissions/:id/file', c => downloadAssignmentFile(c, 'estudiante'))
''';p.write_text(s)
p=Path('backend/src/routes/teacher.ts');s=p.read_text();s="import { downloadAssignmentFile } from '../services/assignmentFiles'\n"+s;s+="\nteacherRoutes.get('/submissions/:id/file', c => downloadAssignmentFile(c, 'docente'))\n";p.write_text(s)
