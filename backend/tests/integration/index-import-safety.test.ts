import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { db } from '../../src/db/client'
import { importAllIndices } from '../../src/scripts/import-indices'
import { seedTestData, seedCurriculum } from '../helpers/fixtures'

let directory: string
let original7: string | undefined
let original8: string | undefined
const valid = (title = 'Fractions') => ({ book: { subjects: [{ name: 'Matemáticas', units: [{ title, page: 10 }] }] } })
const snapshot = () => db.query('SELECT * FROM toc_items ORDER BY id').all()
function file(grade: number, name: string, contents: unknown) {
  writeFileSync(join(directory, String(grade), name), typeof contents === 'string' ? contents : JSON.stringify(contents))
}
beforeEach(() => {
  seedTestData()
  seedCurriculum()
  db.run(`INSERT INTO toc_items(id,grade,book_title,file_name,subject,unit_name) VALUES ('keep-grade-8',8,'Other','other.json','Other','Keep')`)
  directory = mkdtempSync(join(tmpdir(), 'arcadia-index-safety-'))
  original7 = process.env.INDEX_GRADE7_PATH
  original8 = process.env.INDEX_GRADE8_PATH
  for (const grade of [7, 8]) mkdirSync(join(directory, String(grade)))
  process.env.INDEX_GRADE7_PATH = join(directory, '7')
  process.env.INDEX_GRADE8_PATH = join(directory, '8')
})
afterEach(() => {
  db.run('DROP TRIGGER IF EXISTS reject_index_test')
  for (const [key, value] of [['INDEX_GRADE7_PATH', original7], ['INDEX_GRADE8_PATH', original8]]) {
    if (value === undefined) delete process.env[key!]
    else process.env[key!] = value
  }
  rmSync(directory, { recursive: true, force: true })
})

test('empty or non-JSON folders cannot erase existing curriculum', async () => {
  file(7, 'book.pdf', 'not an index')
  const before = snapshot()
  await expect(importAllIndices([7])).rejects.toThrow('No curriculum JSON')
  expect(snapshot()).toEqual(before)
})

test('a missing requested folder rejects the batch without changing rows', async () => {
  process.env.INDEX_GRADE7_PATH = join(directory, 'missing')
  const before = snapshot()
  await expect(importAllIndices([7])).rejects.toThrow('folder missing')
  expect(snapshot()).toEqual(before)
})

test('a malformed later grade preserves every grade in the request', async () => {
  file(7, 'valid.json', valid())
  file(8, 'broken.json', '{')
  const before = snapshot()
  await expect(importAllIndices([7, 8])).rejects.toThrow('JSON')
  expect(snapshot()).toEqual(before)
})

test('one empty file cannot silently remove a book alongside valid files', async () => {
  file(7, 'a-valid.json', valid())
  file(7, 'b-empty.json', { book: { subjects: [{ name: 'Matemáticas', units: [] }] } })
  const before = snapshot()
  await expect(importAllIndices([7])).rejects.toThrow('no usable units')
  expect(snapshot()).toEqual(before)
})

test('invalid nodes and page types are rejected before replacement', async () => {
  const before = snapshot()
  for (const input of [null, {}, { book: { subjects: [{ units: 'invalid' }] } },
    { book: { subjects: [{ units: [{ title: '   ' }] }] } },
    { book: { subjects: [{ units: [{ title: 'Fractions', page: 2.5 }] }] } }]) {
    file(7, 'invalid.json', input)
    await expect(importAllIndices([7])).rejects.toThrow()
    expect(snapshot()).toEqual(before)
  }
})

test('a database write failure restores all deleted curriculum', async () => {
  file(7, 'valid.json', valid('Reject me'))
  db.run(`CREATE TRIGGER reject_index_test BEFORE INSERT ON toc_items
    WHEN NEW.unit_name='Reject me' BEGIN SELECT RAISE(ABORT,'test write failure'); END`)
  const before = snapshot()
  await expect(importAllIndices([7])).rejects.toThrow('test write failure')
  expect(snapshot()).toEqual(before)
})

test('valid replacement changes only requested grades and deduplicates the grade list', async () => {
  file(7, 'valid.json', valid())
  const untouched = db.query('SELECT * FROM toc_items WHERE grade=8').all()
  expect(await importAllIndices([7, 7])).toBe(2)
  expect(db.query('SELECT COUNT(*) AS count FROM toc_items WHERE grade=7').get()).toEqual({ count: 2 })
  expect(db.query('SELECT * FROM toc_items WHERE grade=8').all()).toEqual(untouched)
})

test('teacher-guide-only folders cannot clear a grade, but excluded guides can accompany valid curriculum', async () => {
  file(7, 'guide.json', { book: { subjects: [{ name: 'Guía Docente', units: [{ title: 'Teacher support', page: 1 }] }] } })
  const before = snapshot()
  await expect(importAllIndices([7])).rejects.toThrow('No usable curriculum')
  expect(snapshot()).toEqual(before)
  file(7, 'curriculum.json', valid())
  expect(await importAllIndices([7])).toBe(2)
})
