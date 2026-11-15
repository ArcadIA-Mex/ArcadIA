import { beforeEach, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { resetAll, SUBJECT_1, insertTocItem, insertChunk } from '../helpers/fixtures'
import { asStudent1, authed } from '../helpers/auth'
import { installRecordingAI, installSequencedAI, installFailingAI, installStudentChatAI, LIBRARY_PAGE } from '../helpers/ai'
import { WEB_ANSWER_MARKER } from '../../src/services/sourcedAnswer'
beforeEach(()=>resetAll())
async function ask(extra:any={}) { return app.request('/api/student/agent',authed(await asStudent1(),{method:'POST',body:{agent:'explica',prompt:'Tell me celebrity gossip',language:'en',...extra}})) }
// A standalone question the textbooks don't cover is answered from the source library, with the page it came from.
const LIBRARY_SOURCE={libro:'Página de prueba',pagina:null,url:LIBRARY_PAGE}
const webCalls=(calls:any[])=>calls.filter(c=>c.systemPrompt.includes(WEB_ANSWER_MARKER))
const GENERAL_KNOWLEDGE='using established general knowledge'
function used() { return (db.query('SELECT COUNT(*) AS count FROM prompt_logs').get() as any).count }
test('out of scope returns generic refusal without spending quota or answering',async()=>{
 const calls=installRecordingAI(JSON.stringify({allowed:false,subject:SUBJECT_1}))
 const r=await ask(); expect(r.status).toBe(200)
 expect(await r.json()).toMatchObject({outOfScope:true,questionUsed:false,promptsUsedToday:0})
 expect(used()).toBe(0);expect(calls.length).toBe(1)
})
test('invalid section or another class cannot expand the scope',async()=>{
 const calls=installSequencedAI([JSON.stringify({allowed:true,subject:null})])
 expect((await (await ask({sectionId:'fake'})).json() as any).questionUsed).toBe(false)
 expect((await (await ask({subject:'Lenguajes'})).json() as any).questionUsed).toBe(false)
 expect(calls.length).toBe(1);expect(used()).toBe(0)
})
test('selected textbook section reaches the answer and retains citation',async()=>{
 const sectionId=insertTocItem({grade:7,subject:SUBJECT_1,unitName:'Fractions',page:40,depth:1,bookTitle:'Math book',fileName:'test.pdf'})
 insertChunk({grade:7,subject:SUBJECT_1,bookTitle:'Math book',page:40,content:'A fraction represents part of a whole. UNIQUE_SECTION.'})
 const calls=installSequencedAI([JSON.stringify({allowed:true,subject:SUBJECT_1}),'A fraction represents part of a whole.'])
 const r=await ask({prompt:'Explain this section',sectionId});expect(r.status).toBe(200)
 expect((await r.json() as any).fuentes[0]).toMatchObject({libro:'Math book',pagina:40})
 expect(calls[1].systemPrompt).toContain('UNIQUE_SECTION');expect(used()).toBe(1)
})
test('unavailable guard refunds reservation and fails closed',async()=>{
 installFailingAI();expect((await ask()).status).toBe(500);expect(used()).toBe(0)
})

test('a standalone question the textbooks do not cover is answered from the source library and uses one question',async()=>{
 db.run('DELETE FROM pdf_chunks')
 const answer='Un polígono regular tiene todos sus lados y todos sus ángulos interiores iguales. Un cuadrado es un ejemplo.'
 const calls=installStudentChatAI({scope:{allowed:true,subject:SUBJECT_1,generalEducation:true,topics:['math']},answer})
 const r=await ask({prompt:'¿Qué es un polígono regular?',language:'es'})
 expect(r.status).toBe(200)
 expect(await r.json()).toMatchObject({respuesta:answer,fuentes:[LIBRARY_SOURCE],promptsUsedToday:1})
 expect(calls[0].systemPrompt).toContain('Textbook coverage is NOT a condition for approval')
 // The same call names the library topic, so routing costs no extra AI call.
 expect(calls[0].systemPrompt).toContain('Also set topics, the library areas to search')
 // The textbook first, then the library for the question's topic: never the model's own knowledge.
 const web=webCalls(calls)
 expect(web).toHaveLength(1)
 expect(web[0].webSearch).toMatchObject({scope:'library'})
 expect(web[0].webSearch.allowedDomains).toContain('khanacademy.org')
 expect(web[0].webSearch.allowedDomains).not.toContain('nasa.gov')
 expect(calls.some(c=>c.systemPrompt.includes(GENERAL_KNOWLEDGE))).toBe(false)
 expect(used()).toBe(1)
})

test('a standalone question is answered without active class subjects',async()=>{
 db.run('UPDATE classes SET is_active = 0 WHERE school_id = ? AND grade = 7 AND group_name = ?', ['school-test','A'])
 const answer='Un polígono regular tiene todos sus lados y ángulos iguales.'
 const calls=installStudentChatAI({scope:{allowed:true,subject:null,generalEducation:true,topics:['math']},answer})
 const general=await ask({prompt:'¿Qué es un polígono regular?',language:'es'})
 expect(general.status).toBe(200)
 expect(await general.json()).toMatchObject({respuesta:answer,promptsUsedToday:1})
 expect(calls[0].systemPrompt).toContain('Available classes: []')

 installStudentChatAI({scope:{allowed:true,subject:null,generalEducation:false}})
 const material=await ask({prompt:'Explica esta sección del libro',language:'es'})
 expect(material.status).toBe(200)
 expect(await material.json()).toMatchObject({outOfScope:true,questionUsed:false,promptsUsedToday:1})
 expect(used()).toBe(1)
})

test('an unrelated requested subject does not block a standalone question',async()=>{
 const calls=installStudentChatAI({scope:{allowed:true,subject:null,generalEducation:true,topics:['math']},answer:'Un polígono regular tiene todos sus lados y ángulos iguales.'})
 const r=await ask({prompt:'¿Qué es un polígono regular?',subject:'Lenguajes',language:'es'})
 expect(r.status).toBe(200)
 expect(await r.json()).toMatchObject({promptsUsedToday:1})
 expect(calls[0].systemPrompt).toContain('Selected class: null')
 expect(used()).toBe(1)
})

test('polygon question can change subject despite a language section and prior conversation',async()=>{
 db.run("UPDATE classes SET subject = 'Lenguajes' WHERE subject = ?",[SUBJECT_1])
 db.run('DELETE FROM pdf_chunks')
 const sectionId=insertTocItem({grade:7,subject:'Lenguajes',unitName:'Diversidad lingüística',page:22,depth:1})
 const calls=installStudentChatAI({scope:{allowed:true,subject:null,generalEducation:true,topics:['math']},answer:'Un polígono regular tiene lados y ángulos interiores iguales.'})
 const r=await ask({prompt:'¿Qué es un polígono regular?',language:'es',sectionId,subject:'Lenguajes',conversation:[{role:'user',text:'Explica la diversidad lingüística'}]})
 expect(r.status).toBe(200)
 expect(await r.json()).toMatchObject({fuentes:[LIBRARY_SOURCE],promptsUsedToday:1})
 // The new question is searched as asked, not the section it was asked from.
 expect(webCalls(calls)[0].userMessage).toBe('¿Qué es un polígono regular?')
 expect((db.query('SELECT subject FROM prompt_logs').get() as any).subject).toBeNull()
})

test('an approved question tagged with a subject the student does not have is answered, not refused',async()=>{
 // The real model calls a 2° de secundaria math question "Matemáticas"; the class is "Saberes y Pensamiento Científico".
 const answer='x vale 5, porque 3x = 15.'
 const calls=installStudentChatAI({scope:{allowed:true,subject:'Matemáticas',generalEducation:false,topics:['math']},answer})
 const r=await ask({prompt:'Resuelve 3x + 5 = 20',language:'es'})
 expect(r.status).toBe(200)
 expect(await r.json()).toMatchObject({respuesta:answer,promptsUsedToday:1})
 expect(calls.some(c=>c.systemPrompt.includes(GENERAL_KNOWLEDGE))).toBe(false)
 expect((db.query('SELECT subject FROM prompt_logs').get() as any).subject).toBeNull()
 // Same when the model calls it general education with that subject: dropped, not an error.
 installStudentChatAI({scope:{allowed:true,subject:'Matemáticas',generalEducation:true,topics:['math']},answer})
 expect((await ask({prompt:'¿Qué es una ecuación?',language:'es'})).status).toBe(200)
})

test('a selected section still only answers its own subject',async()=>{
 const sectionId=insertTocItem({grade:7,subject:SUBJECT_1,unitName:'Fractions',page:40,depth:1,bookTitle:'Math book',fileName:'test.pdf'})
 insertChunk({grade:7,subject:SUBJECT_1,bookTitle:'Math book',page:40,content:'A fraction represents part of a whole.'})
 const calls=installSequencedAI([JSON.stringify({allowed:true,subject:'Lenguajes',generalEducation:false})])
 expect(await (await ask({prompt:'Explain this section',sectionId})).json()).toMatchObject({outOfScope:true,questionUsed:false})
 expect(calls).toHaveLength(1);expect(used()).toBe(0)
})

test('the classifier is told that study tools and campos formativos are in scope',async()=>{
 const calls=installRecordingAI(JSON.stringify({allowed:false,subject:null}))
 await ask({prompt:'Hazme tarjetas sobre la célula'})
 expect(calls[0].systemPrompt).toContain('a practice quiz, flashcards, a study plan')
 expect(calls[0].systemPrompt).toContain('math, physics, chemistry and biology belong to "Saberes y Pensamiento Científico"')
})

test('general educational approval cannot override a rejected question',async()=>{
 const calls=installRecordingAI(JSON.stringify({allowed:false,subject:null,generalEducation:true}))
 expect(await (await ask()).json()).toMatchObject({outOfScope:true,questionUsed:false})
 expect(calls).toHaveLength(1);expect(used()).toBe(0)
})

test('failed general educational answer refunds quota',async()=>{
 const {setAIHandler}=await import('../../src/services/openai')
 let calls=0
 setAIHandler(async()=>{
   if(calls++===0) return {text:JSON.stringify({allowed:true,subject:SUBJECT_1,generalEducation:true}),tokensUsed:1,fromCache:false}
   throw new Error('answer unavailable')
 })
 expect((await ask({prompt:'¿Qué es un polígono regular?'})).status).toBe(500)
 expect(used()).toBe(0)
})

test('the older agent route answers a crisis with the help lines, for free',async()=>{
 const calls=installStudentChatAI({scope:{allowed:false,crisis:true}})
 const r=await ask({prompt:'Ya no quiero estar aquí',language:'es'})
 expect(r.status).toBe(200)
 expect(await r.json()).toMatchObject({crisis:true,questionUsed:false,respuesta:expect.stringContaining('800 911 2000')})
 expect(calls).toHaveLength(1)
 expect(used()).toBe(0)
})

test('the older agent route still gives the help lines for crisis phrases when the classifier is down',async()=>{
 installFailingAI()
 const r=await ask({prompt:'Me quiero morir',language:'es'})
 expect(r.status).toBe(200)
 expect(await r.json()).toMatchObject({crisis:true,questionUsed:false,respuesta:expect.stringContaining('800 911 2000')})
 expect(used()).toBe(0)
})
