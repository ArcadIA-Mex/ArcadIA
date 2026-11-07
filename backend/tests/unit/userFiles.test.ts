import { expect, test } from 'bun:test'
import { chunkText, selectFileContext } from '../../src/services/userFiles'

const paragraph = (topic: string, n: number) =>
  `Párrafo ${n} sobre ${topic}. ` + `Este texto describe ${topic} con ejemplos y actividades para la clase. `.repeat(6).trim()

test('small files go in whole, with one handle each', () => {
  const context = selectFileContext([
    { id: 'a', filename: 'a.txt', text: 'Primera guía de lectura.' },
    { id: 'b', filename: 'b.pdf', text: '  Segunda guía con preguntas.  ' },
    { id: 'c', filename: 'vacio.txt', text: '   ' },
  ], 'cualquier cosa')
  expect(context.passages.map(p => [p.handle, p.fileId, p.ordinal, p.text])).toEqual([
    ['M1', 'a', 1, 'Primera guía de lectura.'],
    ['M2', 'b', 1, 'Segunda guía con preguntas.'],
  ])
  expect(context.handles).toEqual({ M1: { fileId: 'a', filename: 'a.txt', ordinal: 1 }, M2: { fileId: 'b', filename: 'b.pdf', ordinal: 1 } })
  expect(context.truncated).toBe(false)
})

test('large files are chunked, ranked by the query, and returned in document order within the budget', () => {
  const topics = Array.from({ length: 40 }, (_, i) => i === 25 ? 'la fotosíntesis en los cloroplastos' : i === 31 ? 'la respiración celular' : `el tema ${i}`)
  const book = topics.map((topic, i) => paragraph(topic, i)).join('\n\n')
  const other = Array.from({ length: 20 }, (_, i) => paragraph(i === 4 ? 'los cloroplastos de la hoja' : `repaso ${i}`, i)).join('\n\n')
  const context = selectFileContext([
    { id: 'book', filename: 'libro.pdf', text: book },
    { id: 'other', filename: 'repaso.docx', text: other },
  ], 'Haz un cuestionario sobre la fotosintesis y los cloroplastos', { maxChars: 3000 })

  expect(context.truncated).toBe(true)
  expect(context.chars).toBeLessThanOrEqual(3000)
  expect(context.passages.length).toBeGreaterThan(1)
  // The best matches made it in, from both files.
  expect(context.passages.some(p => p.fileId === 'book' && p.text.includes('fotosíntesis en los cloroplastos'))).toBe(true)
  expect(context.passages.some(p => p.fileId === 'other' && p.text.includes('cloroplastos de la hoja'))).toBe(true)
  // Document order: files as given, then position in the file. Handles follow that order.
  const order = context.passages.map(p => [p.fileId === 'book' ? 0 : 1, p.ordinal])
  expect(order).toEqual([...order].sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!))
  expect(context.passages.map(p => p.handle)).toEqual(context.passages.map((_, i) => `M${i + 1}`))
  for (const p of context.passages) expect(context.handles[p.handle]).toEqual({ fileId: p.fileId, filename: p.filename, ordinal: p.ordinal })
})

test('with no matching terms, the opening of every file is kept', () => {
  const big = (name: string) => Array.from({ length: 30 }, (_, i) => paragraph(`${name} ${i}`, i)).join('\n\n')
  const context = selectFileContext([
    { id: 'a', filename: 'a.txt', text: big('álgebra') },
    { id: 'b', filename: 'b.txt', text: big('historia') },
  ], 'zzz', { maxChars: 2500 })
  expect(context.passages.map(p => [p.fileId, p.ordinal])).toEqual([['a', 1], ['b', 1]])
})

test('chunks stay near 1,200 characters, split on paragraphs, and lose no text', () => {
  const text = [
    'Introducción breve.',
    'x'.repeat(50) + ' ' + 'Una oración larga que sigue y sigue. '.repeat(80),
    'Línea uno\nLínea dos\n'.repeat(90),
    'palabra'.repeat(400),
  ].join('\n\n')
  const chunks = chunkText(text)
  expect(chunks.length).toBeGreaterThan(4)
  for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(1200)
  expect(chunks.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''))
  // Short paragraphs are packed together instead of becoming tiny chunks.
  expect(chunkText('Uno.\n\nDos.\n\nTres.')).toEqual(['Uno.\n\nDos.\n\nTres.'])
})
