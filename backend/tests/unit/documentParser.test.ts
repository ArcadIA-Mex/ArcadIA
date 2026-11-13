import { afterEach, beforeEach, expect, test } from 'bun:test'
import { extractTextFromDocument } from '../../src/services/documentParser'
import { __setLogSink, type LogEntry } from '../../src/utils/logger'

let entries: LogEntry[] = []
beforeEach(() => {
  process.env.LOG_LEVEL = 'debug'
  entries = []
  __setLogSink((e) => entries.push(e))
})
afterEach(() => {
  __setLogSink(null)
  delete process.env.LOG_LEVEL
})

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const garbage = Buffer.from('this is not a zip archive at all').toString('base64')

test('a parser crash logs type and size, never the filename', async () => {
  const result = await extractTextFromDocument(garbage, DOCX, 'Juan Perez tarea.docx')
  expect(result.success).toBe(false)
  expect(entries).toHaveLength(1)
  expect(entries[0]).toMatchObject({ level: 'warn', event: 'document.parse_failed', fileType: 'docx', bytes: 32 })
  expect((entries[0].error as any).name).toBeTruthy()
  expect(JSON.stringify(entries)).not.toContain('Juan')
})

test('a readable file, or one with no text, logs nothing', async () => {
  expect((await extractTextFromDocument(Buffer.from('Respuesta completa del alumno').toString('base64'), 'text/plain', 'a.txt')).success).toBe(true)
  expect((await extractTextFromDocument(Buffer.from(' ').toString('base64'), 'text/plain', 'a.txt')).success).toBe(false)
  expect(entries).toEqual([])
})
