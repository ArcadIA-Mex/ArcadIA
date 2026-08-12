/**
 * Guards the test harness itself. If these fail, every other suite is suspect.
 */
import { describe, expect, test, beforeEach } from 'bun:test'
import { app } from '../src/index'
import { db, isInMemoryDB } from '../src/db/client'
import { callAI, __activeAICalls } from '../src/services/openai'
import { installFixedAI, installFailingAI } from './helpers/ai'
import { resetAll, seedCurriculum, IDS } from './helpers/fixtures'
import { asTeacher1, authed } from './helpers/auth'

beforeEach(() => resetAll())

describe('harness', () => {
  test('runs against an in-memory database', () => {
    expect(isInMemoryDB).toBe(true)
  })

  test('importing the app does not bootstrap bundled content', () => {
    // bootstrap() would have inserted thousands of toc_items and pdf_chunks.
    const toc = db.query('SELECT COUNT(*) c FROM toc_items').get() as { c: number }
    expect(toc.c).toBe(0)
  })

  test('fixtures seed a school with two isolated classes', () => {
    const classes = db.query('SELECT teacher_id, grade, group_name FROM classes ORDER BY grade').all() as any[]
    expect(classes).toHaveLength(2)
    expect(classes[0].teacher_id).toBe(IDS.teacher1)
    expect(classes[0].grade).toBe(7)
    expect(classes[1].teacher_id).toBe(IDS.teacher2)
  })

  test('resetAll wipes rows between tests', () => {
    db.run('INSERT INTO schools (id, name, code) VALUES (?, ?, ?)', ['extra', 'X', 'X1'])
    expect((db.query('SELECT COUNT(*) c FROM schools').get() as any).c).toBe(2)
    resetAll()
    expect((db.query('SELECT COUNT(*) c FROM schools').get() as any).c).toBe(1)
  })

  test('seedCurriculum gives the quiz route something to retrieve', () => {
    seedCurriculum()
    const chunks = db.query('SELECT COUNT(*) c FROM pdf_chunks WHERE grade = 7').get() as any
    const toc = db.query('SELECT COUNT(*) c FROM toc_items WHERE grade = 7').get() as any
    expect(chunks.c).toBeGreaterThan(0)
    expect(toc.c).toBeGreaterThan(0)
  })

  test('AI handler replaces the network path', async () => {
    installFixedAI('canned')
    const res = await callAI({ systemPrompt: 's', userMessage: 'u' })
    expect(res.text).toBe('canned')
  })

  test('a throwing AI handler does not leak a concurrency slot', async () => {
    installFailingAI('boom')
    await expect(callAI({ systemPrompt: 's', userMessage: 'u' })).rejects.toThrow('boom')
    expect(__activeAICalls()).toBe(0)
  })

  test('minted tokens authenticate against the real middleware', async () => {
    const res = await app.request('/api/teacher/classes', authed(await asTeacher1()))
    expect(res.status).toBe(200)
  })

  test('unauthenticated requests are rejected', async () => {
    const res = await app.request('/api/teacher/classes')
    expect(res.status).toBe(401)
  })
})
