import { beforeEach, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { resetAll, IDS, SUBJECT_1, insertTocItem, insertChunk } from '../helpers/fixtures'
import { asStudent1, asStudent2, asTeacher1, authed } from '../helpers/auth'
import { installSequencedAI, installRecordingAI, installFailingAI } from '../helpers/ai'

beforeEach(()=>resetAll())
async function ask(token:string,extra:any={},role='student') {
 return app.request(`/api/${role}/agent`,authed(token,{method:'POST',body:{agent:'explica',prompt:'¿Qué es un polígono regular?',language:'es',chatId:'saved-chat',...extra}}))
}
async function history(token:string,offset=0) {return (await app.request(`/api/chats?offset=${offset}`,authed(token))).json() as Promise<{items:any[];nextOffset:number|null}>}
const approved=JSON.stringify({allowed:true,subject:SUBJECT_1,generalEducation:true})

test('full answers and sources survive a new account session and follow-ups restore saved context',async()=>{
 const sectionId=insertTocItem({grade:7,subject:SUBJECT_1,unitName:'Fractions',page:40,depth:1,bookTitle:'Math book',fileName:'test.pdf'})
 insertChunk({grade:7,subject:SUBJECT_1,bookTitle:'Math book',page:40,content:'A fraction represents part of a whole.'})
 const answer='A complete explanation. '.repeat(40)
 installSequencedAI([JSON.stringify({allowed:true,subject:SUBJECT_1}),answer])
 const first=await ask(await asStudent1(),{sectionId,prompt:'Explain this section'})
 expect(first.status).toBe(200)
 expect((await first.json() as any).chat.messages[1].text).toBe(answer)
 const chats=await history(await asStudent1())
 expect(chats.items).toHaveLength(1)
 expect(chats.items[0].sectionId).toBe(sectionId)
 const detail=await (await app.request('/api/chats/saved-chat',authed(await asStudent1()))).json() as any
 expect(detail.messages[1]).toMatchObject({text:answer,sources:[{libro:'Math book',materia:SUBJECT_1,pagina:40}]})
 const calls=installSequencedAI([approved,'Another explanation'])
 expect((await ask(await asStudent1(),{prompt:'Give me an example',conversation:[]})).status).toBe(200)
 expect(JSON.parse(calls[0].userMessage).history[1].text).toBe(answer)
 expect(((await (await app.request('/api/chats/saved-chat',authed(await asStudent1()))).json()) as any).messages).toHaveLength(4)
})

test('other accounts cannot list or append to a conversation',async()=>{
 installSequencedAI([approved,'Answer'])
 await ask(await asStudent1())
 expect((await history(await asStudent2())).items).toEqual([])
 const calls=installRecordingAI('must not be called')
 expect((await ask(await asStudent2())).status).toBe(404)
 expect(calls).toHaveLength(0)
 expect(((await (await app.request('/api/chats/saved-chat',authed(await asStudent1()))).json()) as any).messages).toHaveLength(2)
})

test('teacher chats are saved to the teacher account',async()=>{
 installRecordingAI('Teacher answer')
 const token=await asTeacher1()
 const result=await ask(token,{classId:IDS.class1},'teacher')
 expect(result.status).toBe(200)
 expect((await history(token)).items[0]).toMatchObject({classId:IDS.class1})
 expect((await (await app.request('/api/chats/saved-chat',authed(token))).json() as any).messages).toMatchObject([{role:'user'},{role:'assistant',text:'Teacher answer'}])
 expect((await history(await asStudent1())).items).toEqual([])
})

test('refusals are saved without consuming quota; failed generation creates no exchange',async()=>{
 installRecordingAI(JSON.stringify({allowed:false,subject:null,generalEducation:false}))
 const token=await asStudent1()
 expect((await ask(token)).status).toBe(200)
 expect(((await (await app.request('/api/chats/saved-chat',authed(token))).json()) as any).messages).toHaveLength(2)
 expect((db.query('SELECT COUNT(*) AS n FROM prompt_logs').get() as any).n).toBe(0)
 installFailingAI()
 expect((await ask(token,{chatId:'failed-chat'})).status).toBe(500)
 expect((await history(token)).items).toHaveLength(1)
})

test('history requires authentication and invalid chat IDs fail before generation',async()=>{
 expect((await app.request('/api/chats')).status).toBe(401)
 const calls=installRecordingAI('unused')
 expect((await ask(await asStudent1(),{chatId:{id:'bad'}})).status).toBe(400)
 expect(calls).toHaveLength(0)
})

test('concurrent completed replies append without replacing earlier exchanges',async()=>{
 const {saveChat}=await import('../../src/services/chatHistory')
 const {SCHOOL_ID}=await import('../helpers/fixtures')
 const owner={sub:IDS.student1,schoolId:SCHOOL_ID} as any
 await Promise.all(['first','second'].map(prompt=>saveChat({chatId:'parallel-chat',agent:'explica',prompt,contextKey:'book-practice'},owner,{respuesta:`Answer ${prompt}`,fuentes:[]})))
 const chats=await history(await asStudent1())
 expect(chats.items).toHaveLength(1)
 expect(chats.items[0].contextKey).toBe('book-practice')
 const saved=await (await app.request('/api/chats/parallel-chat',authed(await asStudent1()))).json() as any
 expect(saved.messages.map((m:any)=>m.text)).toEqual(['first','Answer first','second','Answer second'])
})

test('chat list is paginated metadata; selected threads and context lookup are owner scoped',async()=>{
 const {saveChat}=await import('../../src/services/chatHistory')
 const {SCHOOL_ID}=await import('../helpers/fixtures')
 const owner={sub:IDS.student1,schoolId:SCHOOL_ID} as any
 for(let i=0;i<27;i++) await saveChat({chatId:`page-${i}`,agent:'explica',contextKey:i===3?'unique-book-context':undefined,prompt:`Question ${i}`},owner,{respuesta:'A '.repeat(100),fuentes:[]})
 const token=await asStudent1()
 const first=await (await app.request('/api/chats?offset=0',authed(token))).json() as any
 expect(first.items).toHaveLength(25)
 expect(first.items[0].messages).toBeUndefined()
 expect(first.nextOffset).toBe(25)
 const second=await (await app.request(`/api/chats?offset=${first.nextOffset}`,authed(token))).json() as any
 expect(second.items).toHaveLength(2)
 expect(second.nextOffset).toBeNull()
 const context=await (await app.request('/api/chats/context?key=unique-book-context',authed(token))).json() as any
 expect(context.id).toBe('page-3')
 expect((await app.request('/api/chats/page-3',authed(await asStudent2()))).status).toBe(404)
 expect((await app.request('/api/chats?offset=-1',authed(token))).status).toBe(400)
})

test('each conversation retains at most 100 recent messages',async()=>{
 const {saveChat,CHAT_MESSAGE_LIMIT}=await import('../../src/services/chatHistory')
 const {SCHOOL_ID}=await import('../helpers/fixtures')
 const owner={sub:IDS.student1,schoolId:SCHOOL_ID} as any
 for(let i=0;i<55;i++) await saveChat({chatId:'bounded-chat',agent:'explica',prompt:`Question ${i}`},owner,{respuesta:`Answer ${i}`})
 const saved=await (await app.request('/api/chats/bounded-chat',authed(await asStudent1()))).json() as any
 expect(saved.messages).toHaveLength(CHAT_MESSAGE_LIMIT)
 expect(saved.messages[0].text).toBe('Question 5')
 expect(saved.messages.at(-1).text).toBe('Answer 54')
})

test('saved conversations accept changed and cleared textbook references', async () => {
 const { restoreChat, saveChat } = await import('../../src/services/chatHistory')
 const { SCHOOL_ID } = await import('../helpers/fixtures')
 const user = {sub:IDS.student1,schoolId:SCHOOL_ID,role:'estudiante' as const}
 await saveChat({chatId:'reference-change',prompt:'First',agent:'explica',subject:SUBJECT_1,book:'Book A',sectionId:'section-a'},user,{respuesta:'Answer'})
 const changed:any={chatId:'reference-change',prompt:'Next',agent:'explica',book:'Book B',sectionId:'section-b'}
 await restoreChat(changed,user)
 expect(changed.book).toBe('Book B')
 expect(changed.sectionId).toBe('section-b')
 await saveChat(changed,user,{respuesta:'Next answer'})
 const cleared:any={chatId:'reference-change',prompt:'Clear',agent:'explica',book:'',sectionId:''}
 await restoreChat(cleared,user)
 await saveChat(cleared,user,{respuesta:'Cleared'})
 const restored:any={chatId:'reference-change'}
 await restoreChat(restored,user)
 expect(restored.book).toBeUndefined()
 expect(restored.sectionId).toBeUndefined()
 expect(restored.conversation).toHaveLength(6)
})
