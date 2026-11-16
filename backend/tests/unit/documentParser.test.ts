import { afterEach, beforeEach, expect, test } from 'bun:test'
import AdmZip from 'adm-zip'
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

const docx = (xml: string) => {
  const zip = new AdmZip()
  zip.addFile('word/document.xml', Buffer.from(xml, 'utf8'))
  return zip.toBuffer().toString('base64')
}

test('a DOCX keeps its text, line breaks and escaped characters, and logs nothing', async () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>Nombre: Ana López</w:t></w:r></w:p>'
    + '<w:p><w:r><w:t>3 &lt; 5 &amp; 5 &gt; 3</w:t><w:br w:type="line"/><w:t>fin</w:t></w:r></w:p></w:body></w:document>'
  const result = await extractTextFromDocument(docx(xml), DOCX, 'tarea.docx')
  expect(result).toMatchObject({ success: true, text: 'Nombre: Ana López\n3 < 5 & 5 > 3\nfin', studentName: 'Ana López' })
  expect(entries).toEqual([])
})

test('a crafted DOCX full of unclosed tags parses quickly instead of freezing the API', async () => {
  // Before the fix, 200,000 unclosed '<' took about 5 s and the time grew with the square of the length.
  // 3 MB fits well under the 15 MB XML limit and compresses to a few KB.
  const xml = '<w:p><w:t>Respuesta del alumno</w:t></w:p>' + '<'.repeat(3_000_000) + '<w:br' .repeat(100_000)
  const started = performance.now()
  const result = await extractTextFromDocument(docx(xml), DOCX, 'tarea.docx')
  expect(performance.now() - started).toBeLessThan(2_000)
  expect(result.text.startsWith('Respuesta del alumno')).toBe(true)
  expect(entries).toEqual([expect.objectContaining({ level: 'warn', event: 'document.docx_stray_markup', strayMarkup: 3_100_000 })])
  expect(JSON.stringify(entries)).not.toContain('Respuesta')
})
