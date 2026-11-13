import { beforeEach, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { resetAll, IDS } from '../helpers/fixtures'
import { asTeacher1, asTeacher2, authed } from '../helpers/auth'
import { setAIHandler } from '../../src/services/openai'
import { gradeSubmissionWithAI } from '../../src/services/assignmentGrading'
beforeEach(resetAll)
const plan = { version: 1, source: 'Accuracy: 100 points.', maxScore: 100, mode: 'points', criteria: [{ id: 'accuracy', label: 'Accuracy', source: 'Accuracy: 100 points.', maxPoints: 100, levels: [] }], rules: [], questions: [] }
test('saves a confirmed interpretation and protects updates by ownership', async () => {
  const token = await asTeacher1()
  const response = await app.request('/api/teacher/assignments', authed(token, { method: 'POST', body: { classId: IDS.class1, title: 'Rubric', instructions: 'Explain.', assignmentType: 'upload', rubric: plan.source, rubricPlan: plan, maxScore: 100 } }))
  expect(response.status).toBe(201)
  const { id } = await response.json() as { id: string }
  const stored = db.query('SELECT rubric_plan FROM published_assignments WHERE id = ?').get(id) as { rubric_plan: string }
  expect(JSON.parse(stored.rubric_plan)).toEqual(plan)
  const update = (token: string, body: unknown) => app.request(`/api/teacher/assignments/${id}/rubric-plan`, authed(token, { method: 'PUT', body }))
  expect((await update(await asTeacher2(), plan)).status).toBe(404)
  expect((await update(token, {...plan, questions: ['Unresolved']})).status).toBe(400)
  expect((await update(token, plan)).status).toBe(200)
  db.run("INSERT INTO assignment_submissions (id,assignment_id,student_id,content,status,ai_score,grading_method) VALUES ('old-draft',?,?,'','graded',90,'ai')",[id,IDS.student1])
  expect((await update(token,{...plan,unused:'x'.repeat(260000)})).status).toBe(413)
  const extra = {...plan,unused:'ignored',criteria:plan.criteria.map(c => ({...c,unused:'ignored'}))}
  expect((await update(token,extra)).status).toBe(200)
  expect(JSON.parse((db.query('SELECT rubric_plan FROM published_assignments WHERE id=?').get(id) as any).rubric_plan)).toEqual(plan)
  const revised = {...plan, criteria:[{...plan.criteria[0],label:'Revised accuracy'}]}
  expect((await update(token,revised)).status).toBe(200)
  expect(db.query("SELECT ai_score,status FROM assignment_submissions WHERE id='old-draft'").get()).toMatchObject({ai_score:null,status:'pending'})
  const release = await app.request(`/api/teacher/assignments/${id}/release-selected`,authed(token,{method:'POST',body:{submissionIds:['old-draft']}}))
  expect(await release.json()).toMatchObject({published:0})
  db.run("CREATE TRIGGER fail_rubric_write BEFORE UPDATE OF rubric_plan ON published_assignments BEGIN SELECT RAISE(ABORT,'test write failure'); END")
  try { expect((await update(token,plan)).status).toBe(500) }
  finally { db.run('DROP TRIGGER fail_rubric_write') }
})
test('retries invalid evidence and uses the backend total', async () => {
  let calls = 0
  setAIHandler(async () => ({ tokensUsed: 1, fromCache: false, text: JSON.stringify({ score: 100, feedback: 'Feedback', criteria: [{ id: 'accuracy', score: 25, explanation: 'Partial', evidence: [++calls === 1 ? 'fabricated quote' : 'Student answer'] }], rules: [] }) }))
  const result = await gradeSubmissionWithAI({ assignmentType: 'upload', rubric: plan.source, rubricPlan: JSON.stringify(plan), instructions: 'Explain', questions: [], subject: 'Math', maxScore: 100, studentName: 'Student', submissionContent: 'Student answer' })
  expect(calls).toBe(2)
  expect(result.score).toBe(25)
  expect(result.feedback).toContain('Accuracy: 25/100')
})

test('rubric generation accepts fractional scores and errors carry stable codes',async()=>{
 const token=await asTeacher1()
 setAIHandler(async()=>({tokensUsed:1,fromCache:false,text:'Accuracy 12.5 points.'}))
 const generate=(body:any)=>app.request('/api/teacher/assignments/rubric/generate',authed(token,{method:'POST',body}))
 expect((await generate({instructions:'Explain reasoning',maxScore:12.5})).status).toBe(200)
 expect(await (await generate({instructions:'',maxScore:12.5})).json()).toMatchObject({errorCode:'rubric_generation_invalid'})
 expect(await (await generate({instructions:'x'.repeat(65000),maxScore:12.5})).json()).toMatchObject({errorCode:'rubric_too_large'})
 const invalid=await app.request('/api/teacher/assignments/rubric',authed(token,{method:'POST',body:{file:{}}}))
 expect(await invalid.json()).toMatchObject({errorCode:'rubric_file_invalid'})
})
test('generated rubrics are written in the teacher language as plain text',async()=>{
 const token=await asTeacher1()
 const prompts:string[]=[]
 setAIHandler(async opts=>{prompts.push(opts.systemPrompt ?? '');return {tokensUsed:1,fromCache:false,text:'Claridad: 100 puntos.'}})
 const generate=(body:any)=>app.request('/api/teacher/assignments/rubric/generate',authed(token,{method:'POST',body}))
 expect((await generate({instructions:'Explica las causas del viaje',maxScore:100})).status).toBe(200)
 expect((await generate({instructions:'Explain the causes of the voyage',maxScore:100,language:'en'})).status).toBe(200)
 expect(prompts[0]).toContain('in Spanish')
 expect(prompts[1]).toContain('in English')
 for (const prompt of prompts) expect(prompt).toContain('no Markdown')
})
test('rubric upload preserves uncertain OCR',async()=>{
 setAIHandler(async()=>({tokensUsed:1,fromCache:false,text:'Accuracy 100 points.\nConfianza: BAJA'}))
 const response=await app.request('/api/teacher/assignments/rubric',authed(await asTeacher1(),{method:'POST',body:{file:{filename:'rubric.png',file_data:Buffer.from([137,80,78,71,13,10,26,10,0]).toString('base64')}}}))
 expect(response.status).toBe(200)
 expect(await response.json()).toMatchObject({lowConfidence:true})
})
