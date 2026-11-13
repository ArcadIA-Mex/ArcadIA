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

const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII='
const transcription = (text: string) => async () => ({tokensUsed:1,fromCache:false,text:JSON.stringify({text,complete:true,lowConfidence:false})})

test('material profile leaves an image-heavy page with a text layer out of OCR', async () => {
  const doc = await PDFDocument.create()
  const image = await doc.embedPng(PIXEL)
  const mixed = doc.addPage()
  mixed.drawImage(image,{x:0,y:0,width:600,height:800})
  for (let i=0;i<4;i++) mixed.drawText('Explain the concept and give a detailed example of your reasoning.',{x:30,y:700-i*40})
  const scan = doc.addPage()
  scan.drawImage(image,{x:0,y:50,width:500,height:700})
  scan.drawText('Copyright - long footer',{x:20,y:20})
  const pdf = Buffer.from(await doc.save()).toString('base64')
  let calls = 0
  setAIHandler(async () => { calls++; return transcription('Scanned page text.')() })
  try {
    const material = await extractTextFromDocument(pdf,'application/pdf','guide.pdf',{profile:'material'})
    expect(material.success).toBe(true)
    expect(material.text).toContain('detailed example')
    expect(material.text).toContain('Scanned page text.')
    expect(calls).toBe(1)
    calls = 0
    // The grading profile still reads both pages, since handwriting can sit next to print.
    expect((await extractTextFromDocument(pdf,'application/pdf','paper.pdf')).success).toBe(true)
    expect(calls).toBe(2)
  } finally { setAIHandler(null) }
})

test('material profile takes longer PDFs and reports why it failed; the grading profile keeps its result shape', async () => {
  const doc = await PDFDocument.create()
  for (let i=0;i<31;i++) doc.addPage().drawText(`Page ${i + 1} of the teacher guide with plenty of printed text.`,{x:30,y:700})
  const long = Buffer.from(await doc.save()).toString('base64')
  const grading = await extractTextFromDocument(long,'application/pdf','long.pdf')
  expect(grading).toEqual({success:false,text:'',charCount:0,studentName:null,error:'PDF exceeds the 30-page processing limit or is invalid'})
  expect((await extractTextFromDocument(long,'application/pdf','long.pdf',{profile:'material'})).success).toBe(true)

  for (const junk of ['%PDF-1.7 not a pdf', 'not a pdf at all']) {
    const garbage = Buffer.from(junk).toString('base64')
    expect(await extractTextFromDocument(garbage,'application/pdf','x.pdf',{profile:'material'})).toMatchObject({success:false,errorCode:'unreadable'})
  }

  const scans = await PDFDocument.create()
  const image = await scans.embedPng(PIXEL)
  for (let i=0;i<9;i++) scans.addPage().drawImage(image,{x:0,y:0,width:600,height:800})
  let calls = 0
  setAIHandler(async () => { calls++; throw new Error('should not be called') })
  try {
    const tooManyScans = await extractTextFromDocument(Buffer.from(await scans.save()).toString('base64'),'application/pdf','scans.pdf',{profile:'material'})
    expect(tooManyScans).toMatchObject({success:false,errorCode:'ocr_limit'})
    expect(calls).toBe(0)
  } finally { setAIHandler(null) }
})
