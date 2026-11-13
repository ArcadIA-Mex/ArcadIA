import { beforeEach, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { resetAll, SUBJECT_1, insertTocItem, insertChunk } from '../helpers/fixtures'
import { asStudent1, authed } from '../helpers/auth'
import { installRecordingAI, installSequencedAI, installFailingAI } from '../helpers/ai'
beforeEach(()=>resetAll())
async function ask(extra:any={}) { return app.request('/api/student/agent',authed(await asStudent1(),{method:'POST',body:{agent:'explica',prompt:'Tell me celebrity gossip',language:'en',...extra}})) }
const EXTERNAL_ES={libro:'Conocimiento general de la IA (no viene de tus libros)',pagina:null,externa:true}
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

test('regular polygon question is answered without textbook coverage and uses one question',async()=>{
 db.run('DELETE FROM pdf_chunks')
 const answer='Un polígono regular tiene todos sus lados y todos sus ángulos interiores iguales. Un cuadrado es un ejemplo.'
 const calls=installSequencedAI([JSON.stringify({allowed:true,subject:SUBJECT_1,generalEducation:true}),answer])
 const r=await ask({prompt:'¿Qué es un polígono regular?',language:'es'})
 expect(r.status).toBe(200)
 expect(await r.json()).toMatchObject({respuesta:answer,fuentes:[EXTERNAL_ES],promptsUsedToday:1})
 expect(calls).toHaveLength(2)
 expect(calls[0].systemPrompt).toContain('Textbook coverage is NOT a condition for approval')
 expect(calls[1].systemPrompt).toContain('using established general knowledge')
 expect(calls[1].systemPrompt).toContain('do not invent book titles')
 expect(used()).toBe(1)
})

test('general education is available without active class subjects',async()=>{
 db.run('UPDATE classes SET is_active = 0 WHERE school_id = ? AND grade = 7 AND group_name = ?', ['school-test','A'])
 const answer='Un polígono regular tiene todos sus lados y ángulos iguales.'
 const calls=installSequencedAI([
   JSON.stringify({allowed:true,subject:null,generalEducation:true}),
   answer,
   JSON.stringify({allowed:true,subject:null,generalEducation:false}),
 ])
 const general=await ask({prompt:'¿Qué es un polígono regular?',language:'es'})
 expect(general.status).toBe(200)
 expect(await general.json()).toMatchObject({respuesta:answer,fuentes:[EXTERNAL_ES],promptsUsedToday:1})

 const material=await ask({prompt:'Explica esta sección del libro',language:'es'})
 expect(material.status).toBe(200)
 expect(await material.json()).toMatchObject({outOfScope:true,questionUsed:false,promptsUsedToday:1})
 expect(calls).toHaveLength(3)
 expect(calls[0].systemPrompt).toContain('Available classes: []')
 expect(used()).toBe(1)
})

test('an unrelated requested subject does not block a general educational question',async()=>{
 const calls=installSequencedAI([
   JSON.stringify({allowed:true,subject:null,generalEducation:true}),
   'Un polígono regular tiene todos sus lados y ángulos iguales.',
 ])
 const r=await ask({prompt:'¿Qué es un polígono regular?',subject:'Lenguajes',language:'es'})
 expect(r.status).toBe(200)
 expect(await r.json()).toMatchObject({fuentes:[EXTERNAL_ES],promptsUsedToday:1})
 expect(calls).toHaveLength(2)
 expect(calls[0].systemPrompt).toContain('Selected class: null')
 expect(used()).toBe(1)
})

test('polygon question can change subject despite a language section and prior conversation',async()=>{
 db.run("UPDATE classes SET subject = 'Lenguajes' WHERE subject = ?",[SUBJECT_1])
 const sectionId=insertTocItem({grade:7,subject:'Lenguajes',unitName:'Diversidad lingüística',page:22,depth:1})
 const calls=installSequencedAI([JSON.stringify({allowed:true,subject:null,generalEducation:true}),'Un polígono regular tiene lados y ángulos interiores iguales.'])
 const r=await ask({prompt:'¿Qué es un polígono regular?',language:'es',sectionId,subject:'Lenguajes',conversation:[{role:'user',text:'Explica la diversidad lingüística'}]})
 expect(r.status).toBe(200)
 expect(await r.json()).toMatchObject({fuentes:[EXTERNAL_ES],promptsUsedToday:1})
 expect(calls).toHaveLength(2)
 expect(JSON.parse(calls[1].userMessage).question).toBe('¿Qué es un polígono regular?')
 expect((db.query('SELECT subject FROM prompt_logs').get() as any).subject).toBeNull()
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

test('general educational answer in English is labelled as AI general knowledge',async()=>{
 installSequencedAI([JSON.stringify({allowed:true,subject:null,generalEducation:true}),'A regular polygon has equal sides and angles.'])
 const r=await ask({prompt:'What is a regular polygon?',language:'en',chatId:'external-chat'})
 expect(r.status).toBe(200)
 const body=await r.json() as any
 expect(body.fuentes).toEqual([{libro:'AI general knowledge (not from your textbooks)',materia:'',pagina:null,externa:true}])
 expect(body.chat.messages.at(-1).sources).toEqual(body.fuentes)
})

test('with external sources off, a general question with no matching class is refused without spending quota',async()=>{
 const calls=installSequencedAI([JSON.stringify({allowed:true,subject:null,generalEducation:true})])
 const r=await ask({prompt:'¿Qué es un polígono regular?',language:'es',allowExternal:false})
 expect(r.status).toBe(200)
 const body=await r.json() as any
 expect(body).toMatchObject({outOfScope:true,externalBlocked:true,questionUsed:false,promptsUsedToday:0})
 expect(body.respuesta).toContain('Permitir fuentes externas')
 expect(calls).toHaveLength(1);expect(used()).toBe(0)
})

test('with external sources off, a general question in a class subject is answered only from the textbook',async()=>{
 insertChunk({grade:7,subject:SUBJECT_1,bookTitle:'Math book',page:12,content:'Un polígono regular tiene todos sus lados iguales. UNIQUE_POLYGON.'})
 const calls=installSequencedAI([JSON.stringify({allowed:true,subject:SUBJECT_1,generalEducation:true}),'Según tu libro, un polígono regular tiene todos sus lados iguales.'])
 const r=await ask({prompt:'¿Qué es un polígono regular?',language:'es',allowExternal:false})
 expect(r.status).toBe(200)
 const body=await r.json() as any
 expect(body.externalBlocked).toBeUndefined()
 expect(body.fuentes.some((f:any)=>f.externa)).toBe(false)
 expect(calls.some(c=>c.systemPrompt.includes('using established general knowledge'))).toBe(false)
 expect(used()).toBe(1)
})

test('with external sources on, a general question still gets the AI general knowledge answer',async()=>{
 installSequencedAI([JSON.stringify({allowed:true,subject:null,generalEducation:true}),'Un polígono regular tiene lados iguales.'])
 const r=await ask({prompt:'¿Qué es un polígono regular?',language:'es',allowExternal:true})
 expect(await r.json()).toMatchObject({fuentes:[EXTERNAL_ES],promptsUsedToday:1})
})
