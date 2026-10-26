from pathlib import Path
root=Path('/Users/sean/ArcadIA-2026')
def edit(path,old,new):
 p=root/path;s=p.read_text();assert old in s,path;p.write_text(s.replace(old,new))
schema='''CREATE TABLE IF NOT EXISTS assignment_files (
  submission_id TEXT PRIMARY KEY REFERENCES assignment_submissions(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  file_data TEXT NOT NULL
)'''
(root/'backend/migrations/004_assignment_files.up.sql').write_text(schema+';\n')
(root/'backend/migrations/004_assignment_files.down.sql').write_text('DROP TABLE assignment_files;\n')
edit('backend/src/db/client.ts','  db.run(`CREATE INDEX IF NOT EXISTS idx_published_quizzes_class', '  db.run(`'+schema+'`)\n\n  db.run(`CREATE INDEX IF NOT EXISTS idx_published_quizzes_class')
edit('backend/src/services/assignmentGrading.ts',"'comprehension' | 'qa'", "'comprehension' | 'qa' | 'upload'")
edit('backend/src/routes/teacher.ts',"body.assignmentType === 'qa' ? 'qa'", "body.assignmentType === 'upload' ? 'upload'\n    : body.assignmentType === 'qa' ? 'qa'")
edit('backend/src/routes/teacher.ts',"if (!body?.classId || !body?.instructions)","if (!body?.classId || typeof body?.instructions !== 'string' || !body.instructions.trim())")
edit('backend/src/routes/teacher.ts',"      numberedTitle, finalInstructions,", "      assignmentType === 'upload' ? customTitle || `Tarea ${assignmentNumber}` : numberedTitle, assignmentType === 'upload' ? instructions : finalInstructions,")
edit('backend/src/services/publishedAssignments.ts',"'UPDATE published_assignments SET assignment_number = ?, title = ? WHERE id = ?',", "\"UPDATE published_assignments SET assignment_number = ?, title = CASE WHEN assignment_type = 'upload' THEN title ELSE ? END WHERE id = ?\",")
edit('backend/src/routes/teacher.ts',"           u.nombre, u.apellido, u.id as student_id\n    FROM assignment_submissions s", "           u.nombre, u.apellido, u.id as student_id, f.filename, f.mime_type, f.size_bytes\n    FROM assignment_submissions s\n    LEFT JOIN assignment_files f ON f.submission_id = s.id")
needle="  const maxScore = Math.min(100, Math.max(1, Number(body.maxScore) || assignment.max_score || 100))"
edit('backend/src/routes/teacher.ts',needle,"  if (assignment.assignment_type === 'upload') return c.json({ error: 'Las entregas de archivos requieren revisión manual' }, 400)\n\n"+needle)
edit('backend/src/routes/student.ts',"    grade_pending: row.status === 'graded' && !released,", "    grade_pending: row.status === 'graded' && !released,\n    file: row.submission_id ? await db.query('SELECT filename, mime_type, size_bytes FROM assignment_files WHERE submission_id = ?').get(row.submission_id) : null,")
edit('backend/src/routes/student.ts',"  let content: string\n", "  if (row.assignment_type === 'upload') return c.json({ error: 'Adjunta tu archivo para entregar esta tarea' }, 400)\n\n  let content: string\n")
