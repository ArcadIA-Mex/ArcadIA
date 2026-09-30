import { test, expect } from 'bun:test'
import { db, withTransaction, postgresParameters } from '../../src/db/runtime'
import { seedTestData } from '../helpers/fixtures'

test('SQL values remain bound and literal question marks are not placeholders', () => {
  expect(postgresParameters(`SELECT '?' AS literal, ? AS value, "?" AS identifier -- ?\n/* ? */ WHERE id = ?`))
    .toBe(`SELECT '?' AS literal, $1 AS value, "?" AS identifier -- ?\n/* ? */ WHERE id = $2`)
  expect(postgresParameters(`SELECT $$?$$, 'it''s ?', ?`)).toBe(`SELECT $$?$$, 'it''s ?', $1`)
})

test('a failed SQLite transaction cannot roll back an unrelated async write', async () => {
  seedTestData()
  let release!: () => void
  let started!: () => void
  const ready = new Promise<void>(resolve => { started = resolve })
  const gate = new Promise<void>(resolve => { release = resolve })
  const transaction = withTransaction(async () => {
    await db.run('INSERT INTO schools (id,name,code) VALUES (?,?,?)', ['inside','Inside','INSIDE'])
    started()
    await gate
    throw new Error('expected rollback')
  })
  const settled = transaction.catch(error => error)
  await ready
  const outside = db.run('INSERT INTO schools (id,name,code) VALUES (?,?,?)', ['outside','Outside','OUTSIDE'])
  release()
  expect((await settled).message).toBe('expected rollback')
  await outside
  expect(await db.query('SELECT id FROM schools WHERE id=?').get('inside')).toBeNull()
  expect(await db.query('SELECT id FROM schools WHERE id=?').get('outside')).toEqual({id:'outside'})
})
