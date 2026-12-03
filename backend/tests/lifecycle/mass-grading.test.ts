import { beforeEach, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { resetAll, IDS } from '../helpers/fixtures'
import { asTeacher1, asTeacher2, authed } from '../helpers/auth'
import { setAIHandler } from '../../src/services/openai'
import { processMassGrading, matchStudentName } from '../../src/services/massGrading'
import { processPendingFileGrades, startSubmissionGradingWorker } from '../../src/services/submissionGradingQueue'
beforeEach(resetAll)
const file={filename:'paper.png',file_data:Buffer.from([137,80,78,71,13,10,26,10,0]).toString('base64')}
async function setup() {
 const token=await asTeacher1()
 const response=await app.request('/api/teacher/assignments',authed(token,{method:'POST',body:{classId:IDS.class1,title:'Batch',instructions:'Review',assignmentType:'upload',rubric:'Reward reasoning',maxScore:100}}))
 expect(response.status).toBe(201)
 const id=(await response.json() as any).id
 return {token,id,upload:(paperId:string)=>app.request(`/api/teacher/mass-grading/${id}/files`,authed(token,{method:'POST',body:{id:paperId,file}}))}
}
test('uploads are idempotent, isolated by teacher and capped at 45',async()=>{
 const {token,id,upload}=await setup()
 for(let n=0;n<45;n++)expect((await upload(`paper-identifier-${n}`)).status).toBe(201)
 expect((await upload('paper-identifier-0')).status).toBe(200)
 expect((await upload('paper-identifier-overflow')).status).toBe(400)
 expect((await app.request(`/api/teacher/mass-grading/${id}`,authed(await asTeacher2()))).status).toBe(404)
 const progress=await (await app.request(`/api/teacher/mass-grading/${id}`,authed(token))).json() as any
 expect(progress.documents).toHaveLength(45)
 expect(progress.unassigned).toHaveLength(2)
 expect(JSON.stringify(progress)).not.toContain('file_data')
})
test('confident names become private drafts; uncertain names require manual matching',async()=>{
 const {token,id,upload}=await setup()
 let confident=true
 setAIHandler(async opts=>({tokensUsed:1,fromCache:false,text:opts.image?'Nombre: Ana Prueba\nA sufficiently long response.\nConfianza: ALTA':opts.systemPrompt.startsWith('Read only')?JSON.stringify({name:'Ana Prueba',confident}):JSON.stringify({score:85,feedback:'Good reasoning'})}))
 await upload('paper-identifier-1');await processMassGrading();await processPendingFileGrades()
 const sub=db.query('SELECT * FROM assignment_submissions WHERE assignment_id = ?').get(id) as any
 expect(sub.student_id).toBe(IDS.student1);expect(sub.ai_score).toBe(85);expect(sub.released).toBe(0)
 confident=false
 await upload('paper-identifier-2');await processMassGrading()
 expect((db.query('SELECT status FROM bulk_grading_documents WHERE id = ?').get('paper-identifier-2') as any).status).toBe('error')
 const match=(studentId:string)=>app.request('/api/teacher/mass-grading/papers/paper-identifier-2/match',authed(token,{method:'POST',body:{studentId}}))
 expect((await match(IDS.student3)).status).toBe(409)
 expect((await match(IDS.student1)).status).toBe(409)
 expect((await match(IDS.student2)).status).toBe(200)
 await processPendingFileGrades()
 const second=db.query('SELECT * FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?').get(id,IDS.student2) as any
 expect(second.ai_score).toBe(85);expect(second.released).toBe(0)
 expect((await match(IDS.student2)).status).toBe(409)
})
test('duplicate names never overwrite work and batch assignments can be deleted',async()=>{
 const {token,id,upload}=await setup()
 setAIHandler(async opts=>({tokensUsed:1,fromCache:false,text:opts.image?'Nombre: Ana Prueba\nA sufficiently long response.\nConfianza: ALTA':opts.systemPrompt.startsWith('Read only')?JSON.stringify({name:'Ana Prueba',confident:true}):JSON.stringify({score:85,feedback:'Good reasoning'})}))
 await upload('paper-identifier-1');await processMassGrading()
 await upload('paper-identifier-2');await processMassGrading()
 expect((db.query('SELECT COUNT(*) AS n FROM assignment_submissions WHERE assignment_id = ?').get(id) as any).n).toBe(1)
 expect((db.query('SELECT status FROM bulk_grading_documents WHERE id = ?').get('paper-identifier-2') as any).status).toBe('error')
 expect((await app.request('/api/teacher/mass-grading/papers/paper-identifier-2/file',authed(await asTeacher2()))).status).toBe(404)
 expect((await app.request(`/api/teacher/assignments/${id}/hide`,authed(token,{method:'POST'}))).status).toBe(200)
 expect(db.query('SELECT id FROM bulk_grading_documents').all()).toHaveLength(0)
})

test('manual reassignment discards a previous identity grade and queues a fresh draft', async () => {
  const { token, id, upload } = await setup()
  setAIHandler(async opts => ({ tokensUsed: 1, fromCache: false, text: opts.image
    ? 'Nombre: Ana Prueba\nA sufficiently long response.\nConfianza: ALTA'
    : opts.systemPrompt.startsWith('Read only')
      ? JSON.stringify({ name: 'Ana Prueba', confident: true })
      : JSON.stringify({ score: 85, feedback: 'Feedback for Ana' }) }))
  await upload('paper-identifier-first')
  await processMassGrading()
  await upload('paper-identifier-second')
  await processMassGrading()
  db.run("UPDATE bulk_grading_documents SET ai_score = 85, ai_feedback = 'Legacy feedback for Ana' WHERE id = ?", ['paper-identifier-second'])
  const response = await app.request('/api/teacher/mass-grading/papers/paper-identifier-second/match', authed(token, {
    method: 'POST', body: { studentId: IDS.student2 },
  }))
  expect(response.status).toBe(200)
  const submission = db.query('SELECT status, ai_score, ai_feedback FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?').get(id, IDS.student2) as any
  expect(submission.status).toBe('pending')
  expect(submission.ai_score).toBeNull()
  expect(submission.ai_feedback).toBeNull()
})

test('unexpected matching failures reach the server error handler', async () => {
  const { token, upload } = await setup()
  await upload('paper-identifier-corrupt')
  db.run("UPDATE bulk_grading_documents SET status = 'error', content_text = ? WHERE id = ?", ['invalid-json', 'paper-identifier-corrupt'])
  const response = await app.request('/api/teacher/mass-grading/papers/paper-identifier-corrupt/match', authed(token, {
    method: 'POST', body: { studentId: IDS.student1 },
  }))
  expect(response.status).toBe(500)
  const body = await response.json() as { error: string }
  expect(body.error).toBe('Error interno del servidor')
})

test('grading failures do not undo a confident match or leave the student unassigned', async () => {
  const { token, id, upload } = await setup()
  let gradingCalls = 0
  setAIHandler(async opts => {
    if (opts.image) return { text: 'Nombre: Ana Prueba\nA sufficiently long response.\nConfianza: ALTA', tokensUsed: 1, fromCache: false }
    if (opts.systemPrompt.startsWith('Read only')) return { text: JSON.stringify({name:'Ana Prueba',confident:true}), tokensUsed:1, fromCache:false }
    gradingCalls++
    throw new Error('Rubric grading unavailable')
  })
  await upload('paper-identifier-grade-fails')
  await processMassGrading()
  expect(gradingCalls).toBe(0)
  await processPendingFileGrades()
  expect(gradingCalls).toBe(1)
  const progress = await (await app.request(`/api/teacher/mass-grading/${id}`, authed(token))).json() as any
  expect(progress.documents[0]).toMatchObject({status:'graded',student_name:IDS.student1,error_message:null})
  expect(progress.unassigned.some((student: any) => student.id === IDS.student1)).toBe(false)
  const submission = db.query('SELECT status, grading_error, released FROM assignment_submissions WHERE assignment_id = ?').get(id) as any
  expect(submission.status).toBe('pending')
  expect(submission.grading_error).toBeTruthy()
  expect(submission.released).toBe(0)
})

for (const name of [null, 'Unreadable Name']) {
  test(`missing or misspelled identity requires review: ${name}`, async () => {
    const { id, upload } = await setup()
    setAIHandler(async opts => ({ text: opts.image
      ? 'A sufficiently long response.\nConfianza: ALTA'
      : JSON.stringify({name, confident: name !== null}), tokensUsed:1, fromCache:false }))
    await upload('paper-identifier-review')
    await processMassGrading()
    const paper = db.query('SELECT status, student_name FROM bulk_grading_documents WHERE id = ?').get('paper-identifier-review') as any
    expect(paper.status).toBe('error')
    expect(paper.student_name).toBeNull()
    expect(db.query('SELECT id FROM assignment_submissions WHERE assignment_id = ?').all(id)).toHaveLength(0)
  })
}

test('retry isolates teachers and requeues failed matching without changing assigned papers', async () => {
  const { token, id, upload } = await setup()
  await upload('paper-identifier-retry')
  await upload('paper-identifier-assigned')
  db.run("UPDATE bulk_grading_documents SET status = 'error', error_message = 'Temporary failure' WHERE id = ?", ['paper-identifier-retry'])
  db.run("UPDATE bulk_grading_documents SET status = 'graded', student_name = ? WHERE id = ?", [IDS.student1, 'paper-identifier-assigned'])
  const retry = (auth: string) => app.request(`/api/teacher/mass-grading/${id}/retry`, authed(auth, {method:'POST'}))
  expect((await retry(await asTeacher2())).status).toBe(404)
  const response = await retry(token)
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({queued:1})
  expect(db.query('SELECT status, error_message FROM bulk_grading_documents WHERE id = ?').get('paper-identifier-retry')).toMatchObject({status:'pending',error_message:null})
  expect(db.query('SELECT status FROM bulk_grading_documents WHERE id = ?').get('paper-identifier-assigned')).toMatchObject({status:'graded'})
  expect(await (await retry(token)).json()).toEqual({queued:0})
})


test('matching progresses while a grading job is still waiting on AI', async () => {
  const { upload } = await setup()
  let release!: () => void
  const gradingWait = new Promise<void>(resolve => { release = resolve })
  let gradingStarted = false
  let gradingFinished = false
  setAIHandler(async opts => {
    if (opts.image) return {text:'Nombre: Ana Prueba\nA sufficiently long response.\nConfianza: ALTA',tokensUsed:1,fromCache:false}
    if (opts.systemPrompt.startsWith('Read only')) return {text:JSON.stringify({name:'Ana Prueba',confident:true}),tokensUsed:1,fromCache:false}
    gradingStarted = true
    await gradingWait
    gradingFinished = true
    return {text:JSON.stringify({score:85,feedback:'Good'}),tokensUsed:1,fromCache:false}
  })
  await upload('paper-identifier-initial')
  await processMassGrading()
  const stop = startSubmissionGradingWorker()
  try {
    for (let n=0; n<100 && !gradingStarted; n++) await Bun.sleep(10)
    expect(gradingStarted).toBe(true)
    await upload('paper-identifier-next')
    // A duplicate identity ends in manual review, but must leave the pending queue.
    for (let n=0; n<650; n++) {
      if ((db.query('SELECT status FROM bulk_grading_documents WHERE id = ?').get('paper-identifier-next') as any).status === 'error') break
      await Bun.sleep(10)
    }
    expect(gradingFinished).toBe(false)
    expect(db.query('SELECT status FROM bulk_grading_documents WHERE id = ?').get('paper-identifier-next')).toMatchObject({status:'error'})
  } finally {
    stop()
    release()
    await Bun.sleep(30)
  }
}, 10000)


test('minor handwriting errors match only a clearly separated roster identity', () => {
  const regina = {id:'regina', nombre:'Regina', apellido:'Delgado Ruiz'}
  const other = {id:'other', nombre:'Leonardo', apellido:'Herrera Silva'}
  expect(matchStudentName('Reginna Delgado Ruiz', [regina, other])).toEqual(regina)
  expect(matchStudentName('Reginna', [regina, other])).toEqual(regina)
  expect(matchStudentName('Régina Delgado Ruiz', [regina, other])).toEqual(regina)
  expect(matchStudentName('', [regina])).toBeNull()
  expect(matchStudentName('Unknown Student', [regina])).toBeNull()
  expect(matchStudentName('Reginna', [regina, {...other, nombre:'Regina'}])).toBeNull()
  expect(matchStudentName('Reginna', [regina, {...other, nombre:'Regine'}])).toBeNull()
  expect(matchStudentName('Regina Delgado Ruiz', [regina, {...regina,id:'duplicate'}])).toBeNull()
})

test('a misspelled full name stays teacher-only until confirmed and can be corrected', async () => {
  const {id, token, upload} = await setup()
  setAIHandler(async opts => ({text:opts.image
    ? 'Nombre: Ana Pruebo\nA sufficiently long response.\nConfianza: ALTA'
    : JSON.stringify({name:'Ana Pruebo',confident:true}),tokensUsed:1,fromCache:false}))
  await upload('paper-identifier-typo')
  await processMassGrading()
  expect(db.query('SELECT id FROM assignment_submissions WHERE assignment_id = ?').get(id)).toBeNull()
  const match = (studentId:string) => app.request('/api/teacher/mass-grading/papers/paper-identifier-typo/match',authed(token,{method:'POST',body:{studentId}}))
  expect((await match(IDS.student2)).status).toBe(200)
  expect((await match(IDS.student1)).status).toBe(200)
  expect(db.query('SELECT student_id FROM assignment_submissions WHERE assignment_id = ?').get(id)).toMatchObject({student_id:IDS.student1})
})

test('grading retry is teacher-scoped and leaves active or published work untouched', async () => {
  const {token,id,upload} = await setup()
  setAIHandler(async opts => {
    if (opts.image) return {text:'Nombre: Ana Prueba\nA sufficiently long response.\nConfianza: ALTA',tokensUsed:1,fromCache:false}
    if (opts.systemPrompt.startsWith('Read only')) return {text:JSON.stringify({name:'Ana Prueba',confident:true}),tokensUsed:1,fromCache:false}
    throw new Error('Unavailable')
  })
  await upload('paper-identifier-regrade')
  await processMassGrading()
  await processPendingFileGrades()
  const sub = db.query('SELECT id FROM assignment_submissions WHERE assignment_id = ?').get(id) as any
  const retry = (auth:string) => app.request(`/api/teacher/mass-grading/${id}/retry-grading`,authed(auth,{method:'POST',body:{submissionId:sub.id}}))
  expect((await retry(await asTeacher2())).status).toBe(404)
  db.run("UPDATE assignment_submissions SET grading_token = 'active' WHERE id = ?",[sub.id])
  expect(await (await retry(token)).json()).toEqual({queued:0})
  db.run("UPDATE assignment_submissions SET grading_token = NULL, released = 1 WHERE id = ?",[sub.id])
  expect(await (await retry(token)).json()).toEqual({queued:0})
  db.run("UPDATE assignment_submissions SET released = 0 WHERE id = ?",[sub.id])
  expect(await (await retry(token)).json()).toEqual({queued:1})
  expect(db.query('SELECT grading_attempts, grading_error FROM assignment_submissions WHERE id = ?').get(sub.id)).toMatchObject({grading_attempts:0,grading_error:null})
})

test('teachers can regrade an individual draft and release only selected ready grades', async () => {
  const {token,id} = await setup()
  for (const [paper,student] of [['draft-a',IDS.student1],['draft-b',IDS.student2]]) {
    db.run("INSERT INTO assignment_submissions (id,assignment_id,student_id,content,status,ai_score,ai_feedback) VALUES (?,?,?,'','graded',82.5,'Reviewed')",[paper,id,student])
    // File papers always have an upload; regrade and retry only apply to those.
    db.run("INSERT INTO assignment_files (submission_id,filename,mime_type,size_bytes,file_data) VALUES (?,'paper.png','image/png',1,'AA==')",[paper])
  }
  const release = (auth:string, ids:string[]) => app.request(`/api/teacher/assignments/${id}/release-selected`,authed(auth,{method:'POST',body:{submissionIds:ids}}))
  const regrade = (paper:string, guidance:unknown = '') => app.request(`/api/teacher/mass-grading/${id}/papers/${paper}/regrade`,authed(token,{method:'POST',body:{guidance}}))
  expect(await (await release(await asTeacher2(),['draft-a'])).json()).toEqual({published:0})
  expect(await (await release(token,['draft-a'])).json()).toEqual({published:1})
  expect(db.query('SELECT score, released FROM assignment_submissions WHERE id = ?').get('draft-a')).toMatchObject({score:82.5,released:1})
  expect((await regrade('draft-a')).status).toBe(409)
  db.run("UPDATE assignment_submissions SET grading_audit = 'original evidence' WHERE id = 'draft-b'")
  expect((await regrade('draft-b','x'.repeat(2001))).status).toBe(400)
  expect((await regrade('draft-b', {bad:true})).status).toBe(400)
  expect((await regrade('draft-b','Check the strategic example more closely.')).status).toBe(200)
  expect(db.query("SELECT regrade_guidance FROM assignment_submissions WHERE id='draft-b'").get()).toMatchObject({regrade_guidance:'Check the strategic example more closely.'})
  expect(db.query("SELECT ai_score,ai_feedback,grading_audit FROM assignment_submissions WHERE id='draft-b'").get()).toMatchObject({ai_score:82.5,ai_feedback:'Reviewed',grading_audit:'original evidence'})
  expect(await (await release(token,['draft-b'])).json()).toEqual({published:0})
})

test('expired final claim becomes explicitly failed and retryable', async () => {
  const {id,token} = await setup()
  db.run(`INSERT INTO assignment_submissions (id,assignment_id,student_id,content,status,grading_attempts,grading_token,grading_started_at)
    VALUES ('expired-paper',?,?,'','pending',3,'dead',1)`,[id,IDS.student1])
  db.run("INSERT INTO assignment_files (submission_id,filename,mime_type,size_bytes,file_data) VALUES ('expired-paper','paper.png','image/png',1,'AA==')")
  await processPendingFileGrades()
  expect(db.query('SELECT grading_token,grading_error FROM assignment_submissions WHERE id = ?').get('expired-paper')).toMatchObject({grading_token:null,grading_error:expect.any(String)})
  const response = await app.request(`/api/teacher/mass-grading/${id}/retry-grading`,authed(token,{method:'POST',body:{}}))
  expect(await response.json()).toEqual({queued:1})
})

test('uncertain OCR on a manually matched image requires teacher review', async () => {
  const {id,token,upload} = await setup()
  setAIHandler(async opts => {
    if (!opts.image) throw new Error('Low-confidence transcript must not be graded')
    return {text:'Confianza: ALTA\nUncertain handwriting in this paper.\nConfianza: BAJA',tokensUsed:1,fromCache:false}
  })
  await upload('paper-uncertain-ocr')
  await processMassGrading()
  const matched = await app.request('/api/teacher/mass-grading/papers/paper-uncertain-ocr/match',authed(token,{method:'POST',body:{studentId:IDS.student1}}))
  expect(matched.status).toBe(200)
  await processPendingFileGrades()
  expect(db.query('SELECT grading_error, ai_score, grading_attempts FROM assignment_submissions WHERE assignment_id = ?').get(id)).toMatchObject({
    grading_error:'grade_uncertain_ocr',ai_score:null,grading_attempts:3,
  })
})

test('selected release preserves the manual score and feedback',async () => {
  const {id,token} = await setup()
  db.run(`INSERT INTO assignment_submissions (id,assignment_id,student_id,content,status,grading_method,score,feedback)
    VALUES ('manual-draft',?,?,'','graded','manual',84.5,'Teacher feedback')`,[id,IDS.student1])
  const response = await app.request(`/api/teacher/assignments/${id}/release-selected`,authed(token,{method:'POST',body:{submissionIds:['manual-draft']}}))
  expect(await response.json()).toEqual({published:1})
  expect(db.query("SELECT grading_method,score,feedback,released FROM assignment_submissions WHERE id='manual-draft'").get()).toMatchObject({
    grading_method:'manual',score:84.5,feedback:'Teacher feedback',released:1,
  })
})

test('grade status follows matching into grading and excludes ineligible submissions',async () => {
  const {id,token,upload} = await setup()
  const status = async () => (await app.request(`/api/teacher/mass-grading/${id}/grade-status`,authed(token))).json() as Promise<any>
  await upload('status-paper-identifier')
  expect(await status()).toMatchObject({matchingActive:true,submissions:[]})
  setAIHandler(async opts => ({text:opts.image ? 'Nombre: Ana Prueba\nA sufficiently long response.\nConfianza: ALTA' : JSON.stringify({name:'Ana Prueba',confident:true}),tokensUsed:1,fromCache:false}))
  await processMassGrading()
  const progress = await status()
  expect(progress.matchingActive).toBe(false)
  expect(progress.submissions).toHaveLength(1)
  expect(progress.submissions[0]).toMatchObject({status:'pending',active:0})
  expect(progress.submissions[0]).not.toHaveProperty('content')
  db.run("UPDATE published_assignments SET rubric = '' WHERE id = ?",[id])
  expect((await status()).submissions).toEqual([])
})

test('matched scan reuses one original and one OCR transcript for grading and preview', async () => {
  const {id,upload} = await setup()
  let ocrCalls = 0
  setAIHandler(async opts => {
    if (opts.image) {
      ocrCalls++
      return {text:'Ana Prueba\nAn essay with enough text to grade.\nConfianza: ALTA',tokensUsed:1,fromCache:false}
    }
    return {text:JSON.stringify(opts.systemPrompt.startsWith('Read only') ? {name:'Ana Prueba',confident:true} : {score:80,feedback:'Good'}),tokensUsed:1,fromCache:false}
  })
  await upload('scan-transcript-reuse')
  await processMassGrading()
  await processPendingFileGrades()
  expect(ocrCalls).toBe(1)
  const row = db.query('SELECT s.id,f.file_data,s.ai_score FROM assignment_submissions s JOIN assignment_files f ON f.submission_id=s.id WHERE assignment_id=?').get(id) as any
  expect(row).toMatchObject({file_data:'',ai_score:80})
  const {asStudent1,asStudent2} = await import('../helpers/auth')
  const url = `/api/student/submissions/${row.id}/file`
  expect((await app.request(url,authed(await asStudent2()))).status).toBe(404)
  expect(await (await app.request(url,authed(await asStudent1()))).json()).toMatchObject({file_data:file.file_data})
})

test('worker loads saved regrade guidance as teacher context', async () => {
  const {token,id,upload}=await setup()
  const contexts:any[]=[]
  setAIHandler(async opts=>{
    if(opts.image) return {tokensUsed:1,fromCache:false,text:'Nombre: Ana Prueba\nA sufficiently long response.\nConfianza: ALTA'}
    if(opts.systemPrompt.startsWith('Read only')) return {tokensUsed:1,fromCache:false,text:JSON.stringify({name:'Ana Prueba',confident:true})}
    contexts.push(JSON.parse(opts.userMessage).teacher_context)
    return {tokensUsed:1,fromCache:false,text:JSON.stringify({score:85,feedback:'Good reasoning'})}
  })
  await upload('paper-guidance-test');await processMassGrading();await processPendingFileGrades()
  const sub=db.query('SELECT id FROM assignment_submissions WHERE assignment_id = ?').get(id) as any
  expect((await app.request(`/api/teacher/mass-grading/${id}/papers/${sub.id}/regrade`,authed(token,{method:'POST',body:{guidance:'Check the example.'}}))).status).toBe(200)
  await processPendingFileGrades()
  expect(contexts.at(-1)).toMatchObject({regradeGuidance:'Check the example.',rubric:'Reward reasoning'})
})

test('pending regrades cannot release old AI proposals; explicit manual override is available',async()=>{
 const {id,token}=await setup()
 db.run("INSERT INTO assignment_submissions (id,assignment_id,student_id,content,status,ai_score,grading_token) VALUES ('busy',?,?,'','pending',90,'claim')",[id,IDS.student1])
 const confirm=(body:any)=>app.request('/api/teacher/assignments/submissions/busy/confirm',authed(token,{method:'POST',body}))
 expect((await confirm({score:90,rubricVersion:0})).status).toBe(409)
 expect(db.query("SELECT grading_token FROM assignment_submissions WHERE id='busy'").get()).toMatchObject({grading_token:'claim'})
 expect((await confirm({score:75,rubricVersion:0,manualOverride:true})).status).toBe(200)
})
test('removing unmatched papers restores upload capacity and respects ownership',async()=>{
 const {token,upload}=await setup()
 for(let i=0;i<45;i++)await upload(`replace-paper-id-${i}`)
 const remove=(auth:string)=>app.request('/api/teacher/mass-grading/papers/replace-paper-id-0/hide',authed(auth,{method:'POST'}))
 expect((await remove(await asTeacher2())).status).toBe(409)
 expect((await remove(token)).status).toBe(200)
 expect((await upload('replacement-paper-id')).status).toBe(201)
})

test('a hidden paper is kept in hidden_records, and unmatching deletes only the draft grade, with a log line',async()=>{
 const {token,id,upload}=await setup()
 await upload('hidden-paper-id-0001')
 expect((await app.request('/api/teacher/mass-grading/papers/hidden-paper-id-0001/hide',authed(token,{method:'POST'}))).status).toBe(200)
 const archived=db.query("SELECT row_json FROM hidden_records WHERE entity = 'mass_grading_paper' AND record_id = 'hidden-paper-id-0001'").get() as any
 expect(JSON.parse(archived.row_json).id).toBe('hidden-paper-id-0001')

 const {__setLogSink}=await import('../../src/utils/logger')
 const entries:any[]=[];process.env.LOG_LEVEL='debug';__setLogSink(e=>entries.push(e))
 try{
  await upload('matched-paper-id-0001')
  db.run("UPDATE bulk_grading_documents SET status = 'error' WHERE id = 'matched-paper-id-0001'")
  expect((await app.request('/api/teacher/mass-grading/papers/matched-paper-id-0001/match',authed(token,{method:'POST',body:{studentId:IDS.student1}}))).status).toBe(200)
  expect((await app.request('/api/teacher/mass-grading/papers/matched-paper-id-0001/unmatch',authed(token,{method:'POST'}))).status).toBe(200)
  expect(db.query('SELECT id FROM assignment_submissions WHERE assignment_id = ?').all(id)).toEqual([])
  expect((db.query("SELECT status FROM bulk_grading_documents WHERE id = 'matched-paper-id-0001'").get() as any).status).toBe('error')
  expect(entries.filter(e=>e.event==='grading.mass.unmatched')).toEqual([expect.objectContaining({level:'info',documentId:'matched-paper-id-0001',assignmentId:id,teacherId:IDS.teacher1})])
 }finally{__setLogSink(null);delete process.env.LOG_LEVEL}
})

test('uncertain cached OCR is review-required and excluded from retries',async()=>{
 const {token,id}=await setup()
 db.run("INSERT INTO assignment_submissions (id,assignment_id,student_id,content,status,grading_error,grading_attempts) VALUES ('uncertain',?,?,'','pending','grade_uncertain_ocr',3)",[id,IDS.student1])
 db.run("INSERT INTO assignment_files (submission_id,filename,mime_type,size_bytes,file_data) VALUES ('uncertain','paper.png','image/png',1,'AA==')")
 const response=await app.request(`/api/teacher/mass-grading/${id}/retry-grading`,authed(token,{method:'POST',body:{}}))
 expect(await response.json()).toEqual({queued:0})
 const progress=await (await app.request(`/api/teacher/mass-grading/${id}/grade-status`,authed(token))).json() as any
 expect(progress.submissions[0]).toMatchObject({reviewRequired:true,canRetry:false})
})
