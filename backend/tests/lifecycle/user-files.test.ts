import { afterEach, beforeEach, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { PDFDocument } from 'pdf-lib'
import { MAX_USER_FILES, USER_FILE_PREVIEW_CHARS } from '@shared/files/contract'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { setAIHandler } from '../../src/services/openai'
import { IDS, SCHOOL_ID, resetAll } from '../helpers/fixtures'
import { asStudent1, asTeacher1, asTeacher2, authed, tokenFor } from '../helpers/auth'

const LONG_TEXT = 'La fotosíntesis convierte la energía de la luz en energía química dentro del cloroplasto. '.repeat(30).trim()
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64')
const b64 = (data: string | Uint8Array) => Buffer.from(data).toString('base64')

let sequence = 0
const nextUploadId = () => `upload-${String(++sequence).padStart(12, '0')}`

/** Every body the file routes returned in this test, checked for leaks afterwards. */
let bodies: string[] = []

async function call(token: string, path: string, init: { method?: string; body?: unknown } = {}) {
  const response = await app.request(`/api/teacher${path}`, authed(token, init))
  const text = await response.text()
  bodies.push(text)
  return { status: response.status, json: text ? JSON.parse(text) : null }
}

const upload = (token: string, filename: string, data: string, clientUploadId = nextUploadId()) =>
  call(token, '/files', { method: 'POST', body: { clientUploadId, file: { filename, mime_type: 'application/octet-stream', file_data: data } } })

async function textPdf(): Promise<string> {
  const doc = await PDFDocument.create()
  const page = doc.addPage()
  page.drawText('Unidad 3: los ecosistemas y las cadenas alimenticias.', { x: 40, y: 700 })
  page.drawText('Los productores obtienen energia de la luz del sol.', { x: 40, y: 670 })
  return b64(await doc.save())
}

async function insertOtherSchoolTeacher() {
  db.run("INSERT INTO schools (id, name, code) VALUES ('school-other', 'Otra escuela', 'OTHER01')")
  db.run(`INSERT INTO users (id, email, password_hash, nombre, apellido, role, school_id)
    VALUES ('user-teacher-other', 'other@test.com', 'hash', 'Otra', 'Docente', 'docente', 'school-other')`)
  return tokenFor('user-teacher-other', 'docente')
}

beforeEach(() => { resetAll(); bodies = [] })
afterEach(() => setAIHandler(null))

/** A test whose responses are checked afterwards: none may carry the stored text beyond the short preview. */
function fileTest(name: string, body: () => Promise<void>) {
  test(name, async () => {
    await body()
    expect(bodies.length).toBeGreaterThan(0)
    for (const text of bodies) {
      expect(text).not.toContain('text_content')
      expect(text).not.toContain(LONG_TEXT.slice(0, USER_FILE_PREVIEW_CHARS + 1))
    }
  })
}

fileTest('a txt and a pdf both reach ready, and only a preview of the text comes back', async () => {
  const teacher = await asTeacher1()
  const txt = await upload(teacher, 'notas.txt', b64(LONG_TEXT))
  expect(txt.status).toBe(201)
  expect(txt.json).toMatchObject({ status: 'ready', error_code: null, mime_type: 'text/plain', char_count: LONG_TEXT.length, expires_at: null })
  const pdf = await upload(teacher, 'Unidad 3.pdf', await textPdf())
  expect(pdf.status).toBe(201)
  expect(pdf.json).toMatchObject({ status: 'ready', error_code: null, mime_type: 'application/pdf' })
  expect(pdf.json.char_count).toBeGreaterThan(50)

  const list = await call(teacher, '/files')
  expect(list.status).toBe(200)
  expect(list.json.limit).toBe(MAX_USER_FILES)
  expect(list.json.files.map((f: any) => f.id).sort()).toEqual([txt.json.id, pdf.json.id].sort())

  const detail = await call(teacher, `/files/${txt.json.id}`)
  expect(detail.status).toBe(200)
  expect(detail.json.preview).toBe(LONG_TEXT.slice(0, USER_FILE_PREVIEW_CHARS))
  expect((await call(teacher, `/files/${pdf.json.id}`)).json.preview).toContain('ecosistemas')

  // Text is stored for later grounding, the bytes are not.
  const row = db.query('SELECT * FROM user_files WHERE id = ?').get(txt.json.id) as any
  expect(row).toMatchObject({ user_id: IDS.teacher1, school_id: SCHOOL_ID, owner_role: 'docente', text_content: LONG_TEXT })
  expect(Object.values(row)).not.toContain(b64(LONG_TEXT))
})

fileTest('the same client id twice gives one row, and the same bytes under a new id return it', async () => {
  const teacher = await asTeacher1()
  const id = nextUploadId()
  const first = await upload(teacher, 'notas.txt', b64('Notas de la clase de hoy.'), id)
  expect(first.status).toBe(201)
  const again = await upload(teacher, 'notas.txt', b64('Notas de la clase de hoy.'), id)
  expect(again.status).toBe(200)
  expect(again.json.id).toBe(first.json.id)
  const renamed = await upload(teacher, 'copia.txt', b64('Notas de la clase de hoy.'))
  expect(renamed.status).toBe(200)
  expect(renamed.json).toMatchObject({ id: first.json.id, filename: 'notas.txt' })
  const conflict = await upload(teacher, 'notas.txt', b64('Otro contenido distinto.'), id)
  expect(conflict.status).toBe(409)
  expect(conflict.json.errorCode).toBe('file_upload_conflict')
  expect((db.query('SELECT COUNT(*) AS n FROM user_files').get() as any).n).toBe(1)
  // Another teacher uploading the same bytes gets a private copy.
  expect((await upload(await asTeacher2(), 'notas.txt', b64('Notas de la clase de hoy.'), id)).status).toBe(201)
})

fileTest('a garbage PDF ends failed with an error code and is not retried', async () => {
  const teacher = await asTeacher1()
  const garbage = b64('%PDF-1.7\nthis is not really a pdf at all')
  const failed = await upload(teacher, 'roto.pdf', garbage)
  expect(failed.status).toBe(201)
  expect(failed.json).toMatchObject({ status: 'failed', error_code: 'file_unreadable', char_count: 0 })
  expect((await call(teacher, `/files/${failed.json.id}`)).json.preview).toBe('')
  const again = await upload(teacher, 'roto.pdf', garbage)
  expect(again.status).toBe(200)
  expect(again.json).toMatchObject({ id: failed.json.id, status: 'failed', error_code: 'file_unreadable' })
})

fileTest('another teacher or school gets 404 and a student gets 403', async () => {
  const teacher = await asTeacher1()
  const { json: file } = await upload(teacher, 'notas.txt', b64(LONG_TEXT))
  const otherTeacher = await asTeacher2()
  const otherSchool = await insertOtherSchoolTeacher()
  for (const token of [otherTeacher, otherSchool]) {
    expect((await call(token, `/files/${file.id}`)).status).toBe(404)
    expect((await call(token, `/files/${file.id}/hide`, { method: 'POST' })).status).toBe(404)
    expect((await call(token, '/files')).json.files).toEqual([])
  }
  const student = await asStudent1()
  expect((await call(student, '/files')).status).toBe(403)
  expect((await call(student, `/files/${file.id}`)).status).toBe(403)
  expect((await call(student, `/files/${file.id}/hide`, { method: 'POST' })).status).toBe(403)
  expect((await upload(student, 'notas.txt', b64('Mis apuntes de hoy.'))).status).toBe(403)

  // A file whose school no longer matches the owner's is out of reach too.
  db.run("UPDATE user_files SET school_id = 'school-other' WHERE id = ?", [file.id])
  expect((await call(teacher, `/files/${file.id}`)).status).toBe(404)
  expect((await call(teacher, '/files')).json.files).toEqual([])
  db.run('UPDATE user_files SET school_id = ? WHERE id = ?', [SCHOOL_ID, file.id])

  expect((await call(teacher, `/files/${file.id}/hide`, { method: 'POST' })).status).toBe(200)
  expect((await call(teacher, `/files/${file.id}`)).status).toBe(404)
  expect(db.query('SELECT id FROM user_files').all()).toEqual([])
})

fileTest('the quota stops a teacher at the limit until a file is deleted', async () => {
  const teacher = await asTeacher1()
  for (let i = 0; i < MAX_USER_FILES; i++) {
    db.run(`INSERT INTO user_files (id, client_upload_id, user_id, school_id, owner_role, filename, mime_type, size_bytes, sha256, status, text_content, char_count)
      VALUES (?, ?, ?, ?, 'docente', 'f.txt', 'text/plain', 5, ?, 'ready', 'texto', 5)`, [`file-${i}`, `seeded-upload-${i}-0000`, IDS.teacher1, SCHOOL_ID, `sha-${i}`])
  }
  const blocked = await upload(teacher, 'notas.txt', b64('Una nota más.'))
  expect(blocked.status).toBe(409)
  expect(blocked.json.errorCode).toBe('file_quota_exceeded')
  expect((await call(teacher, '/files/file-0/hide', { method: 'POST' })).status).toBe(200)
  expect((await upload(teacher, 'notas.txt', b64('Una nota más.'))).status).toBe(201)
  // Another teacher's quota is separate.
  expect((await upload(await asTeacher2(), 'notas.txt', b64('Una nota más.'))).status).toBe(201)
})

fileTest('a provider failure and an interrupted upload are extracted again on the next upload', async () => {
  const teacher = await asTeacher1()
  setAIHandler(async () => { throw new Error('provider down') })
  const failed = await upload(teacher, 'pizarron.png', b64(PNG))
  expect(failed.json).toMatchObject({ status: 'failed', error_code: 'file_provider_failed' })
  setAIHandler(async () => ({ text: JSON.stringify({ text: 'Tarea: leer la página 40.', complete: true, lowConfidence: false }), tokensUsed: 1, fromCache: false }))
  const retried = await upload(teacher, 'pizarron.png', b64(PNG))
  expect(retried.status).toBe(200)
  expect(retried.json).toMatchObject({ id: failed.json.id, status: 'ready', error_code: null })
  expect((await call(teacher, `/files/${failed.json.id}`)).json.preview).toBe('Tarea: leer la página 40.')

  const stale = Buffer.from('Apuntes que se quedaron a medias.')
  db.run(`INSERT INTO user_files (id, client_upload_id, user_id, school_id, owner_role, filename, mime_type, size_bytes, sha256, status, heartbeat_at)
    VALUES ('stale', 'stale-upload-000000', ?, ?, 'docente', 'apuntes.txt', 'text/plain', ?, ?, 'processing', ?)`,
    [IDS.teacher1, SCHOOL_ID, stale.length, createHash('sha256').update(stale).digest('hex'), Math.floor(Date.now() / 1000) - 3600])
  const listed = (await call(teacher, '/files')).json.files.find((f: any) => f.id === 'stale')
  expect(listed).toMatchObject({ status: 'failed', error_code: 'file_interrupted' })
  const resumed = await upload(teacher, 'apuntes.txt', b64(stale))
  expect(resumed.json).toMatchObject({ id: 'stale', status: 'ready' })
})

fileTest('invalid uploads are rejected before anything is stored', async () => {
  const teacher = await asTeacher1()
  const valid = { clientUploadId: nextUploadId(), file: { filename: 'notas.txt', mime_type: 'text/plain', file_data: b64('Hola') } }
  const invalid = [
    null,
    { ...valid, clientUploadId: 'short' },
    { ...valid, file: undefined },
    { ...valid, file: { ...valid.file, filename: '../notas.txt' } },
    { ...valid, file: { ...valid.file, filename: 'programa.exe' } },
    { ...valid, file: { ...valid.file, file_data: 'not base64!' } },
    { ...valid, file: { ...valid.file, file_data: '' } },
    { ...valid, file: { ...valid.file, filename: 'foto.pdf', file_data: b64(PNG) } },
    { ...valid, file: { ...valid.file, filename: 'binario.txt', file_data: b64(Buffer.from([0x48, 0x00, 0x49])) } },
  ]
  for (const body of invalid) {
    const response = await call(teacher, '/files', { method: 'POST', body })
    expect(response.status).toBe(400)
    expect(response.json.errorCode).toBe('file_invalid')
  }
  const tooLarge = await call(teacher, '/files', { method: 'POST', body: { ...valid, file: { ...valid.file, file_data: 'A'.repeat(15 * 1024 * 1024) } } })
  expect(tooLarge.status).toBe(413)
  expect(tooLarge.json.errorCode).toBe('file_too_large')
  expect(db.query('SELECT id FROM user_files').all()).toEqual([])
})
