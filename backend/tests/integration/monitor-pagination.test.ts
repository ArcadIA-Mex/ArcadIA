import { beforeEach, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { resetAll, IDS, SCHOOL_ID, SUBJECT_1 } from '../helpers/fixtures'
import { asTeacher1, authed } from '../helpers/auth'

beforeEach(resetAll)
function prompt(id: string, time: number, subject = SUBJECT_1) {
  db.run('INSERT INTO prompt_logs (id,user_id,school_id,agent,subject,prompt,created_at) VALUES (?,?,?,?,?,?,?)', [id,IDS.student1,SCHOOL_ID,'explica',subject,'Question',time])
}
async function page(cursor?: string) {
  const response = await app.request(`/api/teacher/monitor?paged=true&limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, authed(await asTeacher1()))
  expect(response.status).toBe(200)
  return response.json() as Promise<{items: {id:string}[];nextCursor:string|null}>
}
test('new arrivals do not shift the next page, including equal timestamps', async () => {
  for (const id of ['a','b','c','d']) prompt(id,100)
  const first = await page()
  expect(first.items.map(p=>p.id)).toEqual(['d','c'])
  prompt('new',101)
  const final = await page(first.nextCursor!)
  expect(final.items.map(p=>p.id)).toEqual(['b','a'])
  expect(final.nextCursor).toBeNull()
})
test('sparse subject matches return a bounded continuation', async () => {
  prompt('visible',1)
  for (let i=0;i<2001;i++) prompt(`hidden-${i}`,i+2,'Unrelated')
  const first = await page()
  expect(first.items).toHaveLength(0)
  expect(first.nextCursor).not.toBeNull()
  expect((await page(first.nextCursor!)).items.map(p=>p.id)).toEqual(['visible'])
})
test('bulk stats count each cohort once', async () => {
  prompt('today',Math.floor(Date.now()/1000))
  const response = await app.request('/api/teacher/class-stats-all',authed(await asTeacher1()))
  expect(response.status).toBe(200)
  const rows = await response.json() as any[]
  expect(rows.filter(r=>r.grade===7 && r.group_name==='A')).toHaveLength(1)
  expect(rows.find(r=>r.grade===7 && r.group_name==='A').promptsToday).toBe(1)
})

test('inactive students and their prompts are excluded from both cohort summaries', async () => {
  prompt('inactive-today',Math.floor(Date.now()/1000))
  db.run('UPDATE users SET is_active=0 WHERE id=?',[IDS.student1])
  const auth = authed(await asTeacher1())
  const all = await (await app.request('/api/teacher/class-stats-all',auth)).json() as any[]
  const one = await (await app.request('/api/teacher/class-stats?grade=7&group=A',auth)).json()
  for (const row of [one,all.find(r=>r.grade===7 && r.group_name==='A')]) {
    expect(row).toMatchObject({totalStudents:1,activeToday:0,promptsToday:0})
  }
})
