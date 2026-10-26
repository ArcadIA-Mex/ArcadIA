import { beforeEach, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { resetAll, SUBJECT_1, insertTocItem, insertChunk } from '../helpers/fixtures'
import { asStudent1, authed } from '../helpers/auth'
import { installRecordingAI, installSequencedAI, installFailingAI } from '../helpers/ai'
beforeEach(()=>resetAll())
async function ask(extra:any={}) { return app.request('/api/student/agent',authed(await asStudent1(),{method:'POST',body:{agent:'explica',prompt:'Tell me celebrity gossip',language:'en',...extra}})) }
function used() { return (db.query('SELECT COUNT(*) AS count FROM prompt_logs').get() as any).count }
test('out of scope returns generic refusal without spending quota or answering',async()=>{
 const calls=installRecordingAI(JSON.stringify({allowed:false,subject:SUBJECT_1}))
 const r=await ask(); expect(r.status).toBe(200)
 expect(await r.json()).toMatchObject({outOfScope:true,questionUsed:false,promptsUsedToday:0})
 expect(used()).toBe(0);expect(calls.length).toBe(1)
})
test('invalid section or another class cannot expand the scope',async()=>{
 const calls=installRecordingAI('{}')
 expect((await (await ask({sectionId:'fake'})).json() as any).questionUsed).toBe(false)
 expect((await (await ask({subject:'Lenguajes'})).json() as any).questionUsed).toBe(false)
 expect(calls.length).toBe(0);expect(used()).toBe(0)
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
