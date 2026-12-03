// Run only against a fresh, explicitly selected, disposable local database.
import assert from 'node:assert/strict'
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const url = new URL(process.env.ARCADIA_TEST_DATABASE_URL ?? '')
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/.test(url.pathname) || url.search || url.hash) {
  throw new Error('A local disposable _test database without URL options is required.')
}
process.env.DATABASE_URL = url.toString()
process.env.DATABASE_ENGINE = 'postgres'
process.env.NODE_ENV = 'test'
await import('../setup')
process.env.DATABASE_ENGINE = 'postgres'
const { createPostgres } = await import('../../src/db/postgres')
const { applyMigrations, loadMigrations, migrationDirectory } = await import('../../src/db/migrations')
const pg = createPostgres(url.toString())
const [{ occupied }] = await pg`SELECT count(*)::int AS occupied FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'`
if (occupied) { await pg.close(); throw new Error('Refusing to change a nonempty test database.') }
const migrations = await loadMigrations()
let runtime: typeof import('../../src/db/runtime') | undefined
try {
  await applyMigrations(pg, migrations.slice(0,1))
  runtime = await import('../../src/db/runtime')
  await assert.rejects(runtime.initializeDatabase(), /migrations are pending/)
  const [{ applied }] = await pg`SELECT count(*)::int AS applied FROM arcadia_schema_migrations`
  assert.equal(applied,1,'Startup must not apply a pending migration')
  await applyMigrations(pg, migrations)
  const [{ total }] = await pg`SELECT count(*)::int AS total FROM arcadia_schema_migrations`
  assert.equal(total, migrations.length, 'Every discovered migration must be applied')
  const columns = await pg`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public' AND ((table_name='assignment_submissions' AND column_name='regrade_guidance') OR (table_name='bulk_grading_documents' AND column_name='heartbeat_at'))`
  assert.equal(columns.length, 2, 'Worker guidance and heartbeat columns must exist after migration')
  await runtime.initializeDatabase()
  const { app, bootstrap } = await import('../../src/index')
  await bootstrap()
  const [{ empty }] = await pg`SELECT count(*)::int AS empty FROM toc_items`
  assert.equal(empty, 0, 'PostgreSQL startup must not import or replace curriculum')
  const fixtures = await import('../helpers/fixtures')
  fixtures.seedTestData()
  fixtures.seedCurriculum()
  const { db: sqlite } = await import('../../src/db/client')
  // Copy synthetic fixtures only, never a retained SQLite database.
  for (const table of ['schools','users','classes','toc_items','pdf_chunks']) {
    const rows = sqlite.query(`SELECT * FROM ${table}`).all() as Record<string, any>[]
    for (const row of rows) {
      const cols = Object.keys(row)
      await pg.unsafe(`INSERT INTO public.${table} (${cols.map(c => `"${c}"`).join(',')}) VALUES (${cols.map((_,i)=>`$${i+1}`).join(',')})`, Object.values(row))
    }
  }
  const { hashPassword } = await import('../../src/utils/crypto')
  await pg`UPDATE users SET password_hash=${await hashPassword('test-password-123')}`
  const { signAccessToken } = await import('../../src/utils/jwt')
  const { IDS, SCHOOL_ID, SUBJECT_1 } = fixtures
  const tokens = {
    teacher: await signAccessToken({sub:IDS.teacher1, role:'docente', schoolId:SCHOOL_ID}),
    student: await signAccessToken({sub:IDS.student1, role:'estudiante', schoolId:SCHOOL_ID,grade:7,groupName:'A'}),
    outsider: await signAccessToken({sub:IDS.student3, role:'estudiante', schoolId:SCHOOL_ID,grade:8,groupName:'B'}),
    admin: await signAccessToken({sub:IDS.admin, role:'admin',schoolId:SCHOOL_ID}),
  }
  let requests=0
  async function request(role: keyof typeof tokens, path: string, method='GET', body?: any, expected=200) {
    const response = await app.request(path,{method,headers:{Authorization:`Bearer ${tokens[role]}`,'Content-Type':'application/json','X-Forwarded-For':`127.0.1.${++requests}`},body:body===undefined?undefined:JSON.stringify(body)})
    const data=await response.json() as any
    assert.equal(response.status,expected,`${method} ${path}: ${JSON.stringify(data)}`)
    return data
  }
  // Content-free usage ingestion, deduplication, tenant boundaries, and expiry on PostgreSQL.
  const usageEvent = { id: crypto.randomUUID(), feature: 'trends', action: 'view' }
  assert.deepEqual(await request('teacher', '/api/usage/events', 'POST', { events: [usageEvent] }), { accepted: 1 })
  assert.deepEqual(await request('teacher', '/api/usage/events', 'POST', { events: [usageEvent] }), { accepted: 0 })
  await request('student', '/api/usage/events', 'POST', { events: [usageEvent] }, 403)
  await request('teacher', '/api/usage/events', 'POST', { events: [{ ...usageEvent, content: 'must reject' }] }, 400)
  await pg`INSERT INTO schools (id, name, code) VALUES ('usage-other', 'Other', 'USAGEOTHER')`
  await pg`INSERT INTO feature_usage_events VALUES ('usage-other', ${usageEvent.id}, 'docente', 'trends', 'view', 'ui', extract(epoch FROM now())::bigint)`
  const usageReport = await request('admin', '/api/admin/feature-usage?days=7')
  assert.deepEqual(usageReport.summary, [{ feature: 'trends', action: 'view', origin: 'ui', count: 1 }])
  assert.equal(usageReport.daily.reduce((sum: number, row: any) => sum + row.count, 0), 1)
  assert.equal(JSON.stringify(usageReport).includes(usageEvent.id), false)
  const { purgeExpiredFeatureUsage, usageCutoff } = await import('../../src/services/featureUsage')
  await pg`INSERT INTO feature_usage_events VALUES (${SCHOOL_ID}, ${crypto.randomUUID()}, 'docente', 'trends', 'view', 'ui', ${usageCutoff()})`
  await purgeExpiredFeatureUsage()
  const [{ expired }] = await pg`SELECT count(*)::int AS expired FROM feature_usage_events WHERE created_at <= ${usageCutoff()}`
  assert.equal(expired, 0)
  const login=await request('student','/api/auth/login','POST',{email:'student1@test.com',password:'test-password-123'})
  assert.ok(login.token); assert.equal(login.user.grade,7); assert.equal('password_hash' in login.user,false)
  await request('student','/api/auth/me')
  await request('student','/api/auth/change-password','POST',{currentPassword:'test-password-123',newPassword:'replacement-test-password'})
  await request('student','/api/student/work','GET',undefined,401)
  tokens.student = await signAccessToken({sub:IDS.student1,role:'estudiante',schoolId:SCHOOL_ID,grade:7,groupName:'A'})
  // Private chat files: inline extraction, dedupe, preview only, owner scoping and delete.
  const fileText = 'Guía de la unidad 3 sobre ecosistemas y cadenas alimenticias. '.repeat(30).trim()
  const fileBody = (clientUploadId: string, text = fileText) => ({clientUploadId,file:{filename:'guia.txt',mime_type:'text/plain',file_data:Buffer.from(text).toString('base64')}})
  const storedFile = await request('teacher','/api/teacher/files','POST',fileBody('pg-upload-0000000001'),201)
  assert.equal(storedFile.status,'ready')
  assert.equal((await request('teacher','/api/teacher/files','POST',fileBody('pg-upload-0000000001'))).id,storedFile.id)
  assert.equal((await request('teacher','/api/teacher/files','POST',fileBody('pg-upload-0000000002'))).id,storedFile.id)
  await request('teacher','/api/teacher/files','POST',fileBody('pg-upload-0000000001','Otro texto distinto.'),409)
  const listedFiles = await request('teacher','/api/teacher/files')
  assert.deepEqual(listedFiles.files.map((file: any) => file.id),[storedFile.id])
  const fileDetail = await request('teacher',`/api/teacher/files/${storedFile.id}`)
  assert.equal(fileDetail.preview,fileText.slice(0,600))
  assert.equal(JSON.stringify([storedFile,listedFiles,fileDetail]).includes('text_content'),false)
  await request('student',`/api/teacher/files/${storedFile.id}`,'GET',undefined,403)
  const [{ text_content: storedText }] = await pg`SELECT text_content FROM user_files WHERE id=${storedFile.id}`
  assert.equal(storedText,fileText)
  await request('teacher',`/api/teacher/files/${storedFile.id}/hide`,'POST')
  await request('teacher',`/api/teacher/files/${storedFile.id}`,'GET',undefined,404)
  console.log('PostgreSQL user files passed')
  for(const path of ['classes','monitor','trends','concepts','quiz-history','assignments','pedagogy','class-stats?grade=7&group=A','class-activity?grade=7&group=A',`classes/${IDS.class1}`,`student/${IDS.student1}`,`student/${IDS.student1}/prompts`,'students/7/A',`class-notes/${IDS.class1}`,`curriculum?classId=${IDS.class1}`]) {
    await request('teacher','/api/teacher/'+path)
  }
  for(const path of ['limits','books','history','stats','schedule','work','quiz-history',`toc/${encodeURIComponent(SUBJECT_1)}`]) await request('student','/api/student/'+path)
  for(const path of ['users','invite-codes','analytics','teacher-stats','classes','rag-status','limits']) await request('admin','/api/admin/'+path)
  // Group limits moved from teachers to admins; the old teacher endpoint is admin-only now.
  await request('student','/api/admin/users','GET',undefined,403)
  await pg`INSERT INTO prompt_limits(id,school_id,grade,group_name,daily_limit) VALUES ('default',${SCHOOL_ID},7,NULL,30),('specific',${SCHOOL_ID},7,'A',5)`
  const limits=await request('student','/api/student/limits')
  assert.equal(limits.dailyLimit,5,'Specific group limits take precedence over nullable defaults')
  const { searchChunksForSubject } = await import('../../src/services/rag')
  const found=await searchChunksForSubject('fracciones',7,SUBJECT_1)
  assert.ok(found.length>0,'PostgreSQL full-text search returns the seeded subject')
  assert.ok(found.every(c=>c.grade===7&&c.subject===SUBJECT_1))
  await request('admin','/api/admin/rebuild-fts','POST',{})
  await request('teacher',`/api/teacher/class-notes/${IDS.class1}`,'PUT',{note_date:'2026-09-28',content:'PostgreSQL note'},201)
  const notes=await request('teacher',`/api/teacher/class-notes/${IDS.class1}`)
  assert.equal(notes[0].content,'PostgreSQL note')
  await request('teacher','/api/teacher/concepts','PUT',{grade:7,group_name:'A',subject:SUBJECT_1,concepts:['fracciones']})
  const quiz=await request('teacher','/api/teacher/quizzes/publish','POST',{classId:IDS.class1,questions:[{pregunta:'2 + 2',opciones:['3','4','5','6'],respuesta:'4'}]},201)
  await request('student',`/api/student/quizzes/${quiz.id}`)
  await request('outsider',`/api/student/quizzes/${quiz.id}`,'GET',undefined,404)
  await request('student',`/api/student/quizzes/${quiz.id}/submit`,'POST',{answers:['4']})
  await request('teacher','/api/teacher/quiz-history')
  const { installDefaultAI } = await import('../helpers/ai')
  installDefaultAI()
  await request('student','/api/student/agent','POST',{agent:'destaca',prompt:'Explica las fracciones',subject:SUBJECT_1})
  const stats=await request('student','/api/student/stats')
  assert.ok(stats)
  // Mi estudio on Postgres: one reserved prompt per item, revision compare-and-swap, attempts, privacy, idempotency.
  const study = (await request('student','/api/student/study','POST',{kind:'practice_quiz',subject:SUBJECT_1,topic:'Triángulos y ángulos'},201)).item
  assert.ok(study.content.questions.length > 0)
  const [{ planifica }] = await pg`SELECT count(*)::int AS planifica FROM prompt_logs WHERE user_id=${IDS.student1} AND agent='planifica'`
  assert.equal(planifica, 1)
  assert.equal((await request('student','/api/student/study')).items[0].id, study.id)
  await request('outsider',`/api/student/study/${study.id}`,'GET',undefined,404)
  await request('teacher',`/api/student/study/${study.id}`,'GET',undefined,403)
  await request('student',`/api/student/study/${study.id}`,'PUT',{revision:1,content:study.content,title:'Práctica'})
  await request('student',`/api/student/study/${study.id}`,'PUT',{revision:1,content:study.content},409)
  const tried = await request('student',`/api/student/study/${study.id}/attempt`,'POST',{answers:study.content.questions.map((q: any) => q.answer)})
  assert.equal(tried.lastAttempt.score, study.content.questions.length)
  await request('student',`/api/student/study/${study.id}/hide`,'POST')
  const { setAIHandler } = await import('../../src/services/openai')
  const { defaultReply } = await import('../helpers/ai')
  const { FLASHCARDS_MARKER, createStudyItem } = await import('../../src/services/studyItems')
  const deck = JSON.stringify({ titulo: 'Tarjetas', tarjetas: [{ frente: '¿Qué es un triángulo rectángulo?', reverso: 'Tiene un ángulo de 90 grados.', fuentes: ['F1'] }] })
  setAIHandler(async opts => ({ text: opts.systemPrompt.includes(FLASHCARDS_MARKER) ? deck : defaultReply(opts), tokensUsed: 1, fromCache: false }))
  const studyOwner = { sub: IDS.student1, role: 'estudiante' as const, schoolId: SCHOOL_ID, grade: 7, groupName: 'A' }
  const deckInput = { kind: 'flashcards', subject: SUBJECT_1, topic: 'Triángulos y ángulos' }
  const [deckA, deckB] = await Promise.all([1, 2].map(() => createStudyItem(studyOwner, deckInput, { sourceActionId: 'pg-study-action' })))
  assert.equal(deckA!.id, deckB!.id)
  const [{ decks }] = await pg`SELECT count(*)::int AS decks FROM student_study_items WHERE source_action_id='pg-study-action'`
  assert.equal(decks, 1)
  installDefaultAI()
  console.log('PostgreSQL study items passed')
  // Student assistant on Postgres: one prompt per turn under the turn's id, the context column, and idempotency.
  const studentAsk = { clientMessageId: 'pg-student-assistant-1', chatId: 'pg-student-chat', message: 'Explica los triángulos', subject: SUBJECT_1, language: 'es' }
  const studentTurn = (await request('student', '/api/student/assistant', 'POST', studentAsk)).turn
  assert.equal(studentTurn.status, 'done')
  assert.equal(studentTurn.actions[0].status, 'completed')
  assert.equal(studentTurn.context.subject, SUBJECT_1)
  assert.equal((await request('student', '/api/student/assistant', 'POST', studentAsk)).turn.id, studentTurn.id)
  const [{ turnLogs }] = await pg`SELECT count(*)::int AS "turnLogs" FROM prompt_logs WHERE id = ${studentTurn.id} AND agent = 'explica' AND subject = ${SUBJECT_1}`
  assert.equal(turnLogs, 1)
  await request('teacher', `/api/student/assistant/turns/${studentTurn.id}`, 'GET', undefined, 403)
  console.log('PostgreSQL student assistant passed')
  const upload = await request('teacher', '/api/teacher/assignments', 'POST', {
    classId: IDS.class1, title: 'Retry regression', instructions: 'Explain fractions',
    assignmentType: 'upload', rubric: 'Reward reasoning', maxScore: 100,
  }, 201)
  await pg`INSERT INTO assignment_submissions (id, assignment_id, student_id, content, status, grading_error)
    VALUES ('retry-one', ${upload.id}, ${IDS.student1}, '', 'pending', 'failed'),
           ('retry-two', ${upload.id}, ${IDS.student2}, '', 'pending', 'failed')`
  // Retry needs the paper file, the same as the grading worker.
  await pg`INSERT INTO assignment_files (submission_id, filename, mime_type, size_bytes, file_data)
    VALUES ('retry-one', 'paper.png', 'image/png', 1, 'AA=='), ('retry-two', 'paper.png', 'image/png', 1, 'AA==')`
  const retryPath = `/api/teacher/mass-grading/${upload.id}/retry-grading`
  assert.equal((await request('teacher', retryPath, 'POST', { submissionId: 'retry-one' })).queued, 1)
  assert.equal((await request('teacher', retryPath, 'POST', {})).queued, 1)
  assert.equal((await request('teacher', retryPath, 'POST', {})).queued, 0)
  // Assistant on Postgres: a quiz request saves one draft, a repeat returns the same turn, and a draft publishes once.
  const ask = { clientMessageId: 'pg-assistant-1', chatId: 'pg-assistant-chat', message: 'Haz un cuestionario de triángulos', classId: IDS.class1, language: 'es' }
  const turn = (await request('teacher', '/api/teacher/assistant', 'POST', ask)).turn
  assert.equal(turn.status, 'done')
  assert.equal(turn.actions[0].status, 'completed')
  assert.equal((await request('teacher', '/api/teacher/assistant', 'POST', ask)).turn.id, turn.id)
  assert.equal((await request('teacher', `/api/teacher/assistant/turns?chatId=${ask.chatId}`)).turns.length, 1)
  const draftId = turn.actions[0].result.resource.id
  const draft = await request('teacher', `/api/teacher/drafts/${draftId}`)
  assert.equal(draft.origin, 'assistant')
  await request('teacher', `/api/teacher/drafts/${draftId}`, 'PUT', { revision: draft.revision, content: { ...draft.content, title: 'Triángulos revisado' } })
  await request('teacher', `/api/teacher/drafts/${draftId}`, 'PUT', { revision: draft.revision, content: draft.content }, 409)
  const fromDraft = { classId: IDS.class1, questions: draft.content.questions, draftId }
  await request('teacher', '/api/teacher/quizzes/publish', 'POST', fromDraft, 201)
  await request('teacher', '/api/teacher/quizzes/publish', 'POST', fromDraft, 409)
  await request('teacher', `/api/teacher/assignments/${upload.id}/hide`, 'POST')
  const assignment=await request('teacher','/api/teacher/assignments','POST',{classId:IDS.class1,instructions:'Explain fractions',assignmentType:'comprehension',maxScore:20},201)
  await request('outsider',`/api/student/assignments/${assignment.id}`,'GET',undefined,404)
  await request('student',`/api/student/assignments/${assignment.id}/submit`,'POST',{content:'Una fracción representa partes de un todo.'},201)
  const [submission]=await pg`SELECT id FROM assignment_submissions WHERE assignment_id=${assignment.id}`
  await request('teacher',`/api/teacher/assignments/${assignment.id}/submissions`)
  await request('teacher',`/api/teacher/assignments/submissions/${submission.id}`,'PATCH',{score:18,feedback:'Bien'})
  const detail=await request('student',`/api/student/assignments/${assignment.id}`)
  assert.equal(detail.score,18)
  await request('teacher',`/api/teacher/assignments/${assignment.id}/csv`)
  const invitations=await request('admin','/api/admin/invite-codes','POST',{role:'estudiante',grade:7,group_name:'A'},201)
  const code=invitations.codes[0]
  const registrations=await Promise.all(['one','two'].map(async suffix=> {
    const r=await app.request('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json','X-Forwarded-For':`registration-${suffix}`},body:JSON.stringify({code,email:`${suffix}@test.invalid`,password:'test-password-123',nombre:'Test',apellido:'Registration'})})
    return r.status
  }))
  assert.deepEqual(registrations.sort(),[201,400], 'An invitation can only be consumed once')
  const files=await request('teacher',`/api/teacher/class-notes/${IDS.class1}/files`,'POST',{note_date:'2026-09-28',filename:'note.txt',mime_type:'text/plain',file_data:'VGVzdA=='},201)
  const file=await request('teacher',`/api/teacher/class-note-files/${files.id}`)
  assert.equal(file.file_data,'VGVzdA==')
  await request('teacher',`/api/teacher/class-note-files/${files.id}/hide`,'POST')
  await request('teacher',`/api/teacher/assignments/${assignment.id}/hide`,'POST')
  // Hide then restore on PostgreSQL: one archive row per live row, the graded submission comes
  // back as it was, and a clash refuses inside an aborted transaction without changing anything.
  const { restoreHiddenRecord, RestoreError } = await import('../../src/services/hiddenRecords')
  const archivedRows = await pg`SELECT table_name, row_order FROM hidden_records WHERE entity='assignment' AND record_id=${assignment.id} ORDER BY row_order`
  assert.deepEqual(archivedRows.map((row: any) => [Number(row.row_order), row.table_name]), [[0, 'published_assignments'], [1, 'assignment_submissions']])
  await request('student',`/api/student/assignments/${assignment.id}`,'GET',undefined,404)
  const restored = await restoreHiddenRecord('assignment', assignment.id, 'pg-test')
  assert.deepEqual(restored.childRows, { assignment_submissions: 1 })
  assert.equal((await request('student',`/api/student/assignments/${assignment.id}`)).score, 18)
  const [{ left }] = await pg`SELECT count(*)::int AS left FROM hidden_records WHERE record_id=${assignment.id}`
  assert.equal(left, 0, 'A restore removes its archive rows')
  await request('teacher',`/api/teacher/assignments/${assignment.id}/hide`,'POST')
  const [archivedNote] = await pg`SELECT row_json FROM hidden_records WHERE entity='class_note_file' AND record_id=${files.id}`
  const clash = JSON.parse(archivedNote.row_json)
  await pg`INSERT INTO class_note_files ${pg(clash)}`
  await assert.rejects(restoreHiddenRecord('class_note_file', files.id, 'pg-test'), (error: unknown) => error instanceof RestoreError && error.reason === 'conflict')
  const [{ kept }] = await pg`SELECT count(*)::int AS kept FROM hidden_records WHERE record_id=${files.id}`
  assert.equal(kept, 1, 'A refused restore keeps the archive')
  await pg`DELETE FROM class_note_files WHERE id=${files.id}`
  await request('teacher',`/api/teacher/quizzes/${quiz.id}/hide`,'POST')
  // SQLite accepts fractional maxima and question points; PostgreSQL must preserve both.
  const fractional = await request('teacher', '/api/teacher/assignments', 'POST', {
    classId: IDS.class1, instructions: 'Fractional score regression', assignmentType: 'qa',
    maxScore: 20.5, autoRelease: true,
    questions: [{ type: 'true_false', text: 'True?', answer: 'true', points: 2.5 }],
  }, 201)
  await request('student', `/api/student/assignments/${fractional.id}/submit`, 'POST', { answers: ['true'] }, 201)
  const fractionalDetail = await request('student', `/api/student/assignments/${fractional.id}`)
  assert.equal(fractionalDetail.max_score, 20.5)
  assert.equal(fractionalDetail.score, null)
  const [fractionalGrade] = await pg`SELECT ai_score FROM assignment_submissions WHERE assignment_id=${fractional.id}`
  assert.equal(fractionalGrade.ai_score, 2.5)
  const fractionalDown = await readFile(join(migrationDirectory, '003_fractional_scores.down.sql'), 'utf8')
  await assert.rejects(pg.begin(tx => tx.unsafe(fractionalDown).simple()), /without data loss/)
  const unchangedFraction = await request('student', `/api/student/assignments/${fractional.id}`)
  assert.equal(unchangedFraction.score, null)
  await request('teacher', `/api/teacher/assignments/${fractional.id}/hide`, 'POST')
  // Fractional numeric values survive the archive's JSON and come back as numbers.
  await restoreHiddenRecord('assignment', fractional.id, 'pg-test')
  assert.equal((await request('student', `/api/student/assignments/${fractional.id}`)).max_score, 20.5)
  const [restoredGrade] = await pg`SELECT ai_score FROM assignment_submissions WHERE assignment_id=${fractional.id}`
  assert.equal(restoredGrade.ai_score, 2.5)
  await request('teacher', `/api/teacher/assignments/${fractional.id}/hide`, 'POST')
  // Exercise the same import safeguards against PostgreSQL, preserving seeded rows.
  const indexDirectory = await mkdtemp(join(tmpdir(), 'arcadia-pg-index-safety-'))
  const originalIndexPath = process.env.INDEX_GRADE7_PATH
  process.env.INDEX_GRADE7_PATH = indexDirectory
  try {
    const { importAllIndices } = await import('../../src/services/indexImport')
    const before = await runtime.db.query('SELECT * FROM toc_items ORDER BY id').all()
    await assert.rejects(importAllIndices([7]), /No curriculum JSON/)
    assert.deepEqual(await runtime.db.query('SELECT * FROM toc_items ORDER BY id').all(), before)
    const indexFile = join(indexDirectory, 'replacement.json')
    await writeFile(indexFile, JSON.stringify({ book: { subjects: [{ name: 'Matemáticas', units: [] }] } }))
    await assert.rejects(importAllIndices([7]), /no usable units/)
    assert.deepEqual(await runtime.db.query('SELECT * FROM toc_items ORDER BY id').all(), before)
    await writeFile(indexFile, JSON.stringify({ book: { subjects: [{ name: 'Matemáticas', units: [{ title: 'Reject me', page: 10 }] }] } }))
    await assert.rejects(runtime.withTransaction(async () => {
      await runtime!.db.run("ALTER TABLE toc_items ADD CONSTRAINT reject_index_test CHECK (unit_name <> 'Reject me')")
      await importAllIndices([7])
    }))
    assert.deepEqual(await runtime.db.query('SELECT * FROM toc_items ORDER BY id').all(), before)
    const rollbackImport = new Error('test import rollback')
    await assert.rejects(runtime.withTransaction(async () => {
      assert.equal(await importAllIndices([7]), 2)
      assert.equal((await runtime!.db.query('SELECT COUNT(*) AS count FROM toc_items WHERE grade=7').get()).count, 2)
      throw rollbackImport
    }), error => error === rollbackImport)
    assert.deepEqual(await runtime.db.query('SELECT * FROM toc_items ORDER BY id').all(), before)
  } finally {
    if (originalIndexPath === undefined) delete process.env.INDEX_GRADE7_PATH
    else process.env.INDEX_GRADE7_PATH = originalIndexPath
    await rm(indexDirectory, { recursive: true, force: true })
  }
  // Transaction rollback preserves existing data and leaves no partial insert.
  await assert.rejects(runtime.withTransaction(async()=>{
    await runtime!.db.run('INSERT INTO schools (id,name,code) VALUES (?,?,?)',['rollback','rollback','rollback'])
    throw new Error('rollback-test')
  }))
  assert.equal(await runtime.db.query('SELECT id FROM schools WHERE id=?').get('rollback'),null)
  // A bound hostile value remains data; failed writes expose no SQL or values.
  const hostile="'); DROP TABLE users; --"
  assert.equal((await runtime.db.query('SELECT ? AS value').get(hostile)).value,hostile)
  await assert.rejects(runtime.db.run('INSERT INTO schools(id,name,code) VALUES(?,?,?)',[null,'secret-sentinel-value','secret-code']), error => !String(error).includes('secret-sentinel-value'))
  // Exercise PostgreSQL setup inserts and reruns without replacing existing records.
  const { setupStaging, demoEmail } = await import('../../src/services/stagingSetup')
  const beforeSetup = (await runtime.db.query('SELECT COUNT(*) AS count FROM users').get()).count
  const firstSetup = await setupStaging('postgres-demo-password')
  assert.equal(firstSetup.accounts.length, 13)
  assert.equal((await runtime.db.query('SELECT COUNT(*) AS count FROM users').get()).count, beforeSetup + 13)
  const demoAdmin = await runtime.db.query('SELECT password_hash FROM users WHERE email = ?').get(demoEmail('admin'))
  const contentBefore = await runtime.db.query('SELECT grade, COUNT(*) AS count FROM pdf_chunks GROUP BY grade ORDER BY grade').all()
  assert.equal(contentBefore.length, 6)
  assert.equal((await app.request('/ready')).status, 200)
  await setupStaging('different-demo-password')
  assert.deepEqual(await runtime.db.query('SELECT grade, COUNT(*) AS count FROM pdf_chunks GROUP BY grade ORDER BY grade').all(), contentBefore)
  assert.equal((await runtime.db.query('SELECT password_hash FROM users WHERE email = ?').get(demoEmail('admin'))).password_hash, demoAdmin.password_hash)
  console.log(`PostgreSQL API workflows passed (${requests} HTTP requests)`)
} finally {
  await runtime?.closeDatabase()
  for(const migration of [...migrations].reverse()) {
    await pg.unsafe(await readFile(join(migrationDirectory,migration.name.replace('.up.sql','.down.sql')),'utf8')).simple()
  }
  await pg`DROP TABLE public.arcadia_schema_migrations`
  await pg.close({timeout:5})
}
