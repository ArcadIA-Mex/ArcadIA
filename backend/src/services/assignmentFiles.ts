import { extractTextFromDocument } from './documentParser'
import type { Context } from 'hono'
import { db } from '../db/runtime'

export const MAX_ASSIGNMENT_FILE_BYTES = 10 * 1024 * 1024
const types: Record<string, string> = {
  pdf: 'application/pdf', txt: 'text/plain', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

/** Store only canonical base64 and known document/image types; downloads are never rendered inline. */
export function validateAssignmentFile(value: unknown) {
  const f = value as { filename?: unknown; file_data?: unknown } | null
  if (!f || typeof f.filename !== 'string' || typeof f.file_data !== 'string') return null
  const filename = f.filename.trim()
  const mime_type = types[filename.split('.').pop()?.toLowerCase() ?? '']
  if (!mime_type || !filename || filename.length > 200 || /[\x00-\x1f/\\]/.test(filename)) return null
  if (!f.file_data.length || f.file_data.length > Math.ceil(MAX_ASSIGNMENT_FILE_BYTES / 3) * 4 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(f.file_data)) return null
  const bytes = Buffer.from(f.file_data, 'base64')
  if (!bytes.length || bytes.length > MAX_ASSIGNMENT_FILE_BYTES || bytes.toString('base64') !== f.file_data) return null
  if (mime_type === 'application/pdf' && !bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) return null
  if (mime_type === 'image/png' && !bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return null
  if (mime_type === 'image/jpeg' && !(bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)) return null
  if (filename.toLowerCase().endsWith('.docx') && !bytes.subarray(0, 4).equals(Buffer.from([80,75,3,4]))) return null
  if (mime_type === 'text/plain' && bytes.includes(0)) return null
  return { filename, mime_type, size_bytes: bytes.length, file_data: f.file_data }
}

export async function downloadAssignmentFile(c: Context<any>, role: 'docente' | 'estudiante', preview = false) {
  const user = c.get('user')
  const file = await db.query(`
    SELECT f.filename, f.mime_type, f.file_data, d.content_text FROM assignment_files f
    LEFT JOIN bulk_grading_documents d ON d.id = f.bulk_document_id
    JOIN assignment_submissions s ON s.id = f.submission_id
    JOIN published_assignments a ON a.id = s.assignment_id
    WHERE s.id = ? AND a.school_id = ? AND ${role === 'docente' ? 'a.teacher_id' : 's.student_id'} = ?
  `).get(c.req.param('id'), user.schoolId, user.sub)
  if (file?.content_text) file.file_data = JSON.parse(file.content_text).file.file_data
  if (file) delete file.content_text
  if (!file) return c.json({ error: 'Archivo no encontrado' }, 404)
  c.header('Cache-Control', 'no-store')
  if (preview && file.mime_type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const parsed = await extractTextFromDocument(file.file_data, file.mime_type, file.filename)
    if (!parsed.success) return c.json({error:'No se pudo obtener la vista previa. Descarga el archivo para revisarlo.'}, 422)
    return c.json({...file, preview_text:parsed.text})
  }
  return c.json(file)
}
