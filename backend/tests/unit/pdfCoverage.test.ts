import {expect,test} from 'bun:test'
import {PDFDocument} from 'pdf-lib'
import {extractTextFromDocument} from '../../src/services/documentParser'
import {setAIHandler} from '../../src/services/openai'

test('blank sheet and readable lines stay local; only a scan with a footer goes to OCR', async () => {
  const doc = await PDFDocument.create()
  doc.addPage()
  const readable = doc.addPage()
  readable.drawText('First readable line',{x:50,y:700})
  readable.drawText('Second readable line',{x:50,y:650})
  const scan = doc.addPage()
  const image = await doc.embedPng('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=')
  scan.drawImage(image,{x:0,y:50,width:500,height:700})
  scan.drawText('Copyright - long footer',{x:20,y:20})
  let calls = 0
  setAIHandler(async opts => {
    calls++
    const payload = await PDFDocument.load(Buffer.from(opts.pdf!.base64,'base64'))
    expect(payload.getPageCount()).toBe(1)
    return {text:JSON.stringify({text:'Handwritten essay',complete:true,lowConfidence:true}),tokensUsed:1,fromCache:false}
  })
  try {
    const result = await extractTextFromDocument(Buffer.from(await doc.save()).toString('base64'),'application/pdf','paper.pdf')
    expect(result).toMatchObject({success:true,lowConfidence:true,text:'First readable line\nSecond readable line\n\nHandwritten essay'})
    expect(calls).toBe(1)
  } finally { setAIHandler(null) }
})

test('printed questions do not hide image answers and oversized PDFs never invoke OCR', async () => {
  const doc=await PDFDocument.create();const page=doc.addPage()
  for(let i=0;i<4;i++)page.drawText('Explain the concept and give a detailed example of your reasoning.',{x:30,y:700-i*40})
  const image=await doc.embedPng('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=')
  page.drawImage(image,{x:30,y:200,width:400,height:200})
  let calls=0
  setAIHandler(async()=>{calls++;return {tokensUsed:1,fromCache:false,text:JSON.stringify({text:'Questions and handwritten answers.',complete:true,lowConfidence:false})}})
  try {
    expect((await extractTextFromDocument(Buffer.from(await doc.save()).toString('base64'),'application/pdf','mixed.pdf')).text).toContain('handwritten answers')
    expect(calls).toBe(1)
    for(let i=1;i<31;i++)doc.addPage()
    expect((await extractTextFromDocument(Buffer.from(await doc.save()).toString('base64'),'application/pdf','large.pdf')).success).toBe(false)
    expect(calls).toBe(1)
  } finally {setAIHandler(null)}
})
