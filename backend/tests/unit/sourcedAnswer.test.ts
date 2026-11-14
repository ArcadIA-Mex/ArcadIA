import { describe, expect, test } from 'bun:test'
import { splitConfidence, textbookVerdict } from '../../src/services/agents/shared'
import { webSource } from '../../src/services/sourcedAnswer'

describe('splitConfidence', () => {
  test('splits the last CONFIANZA line off the answer', () => {
    expect(splitConfidence('La fotosíntesis convierte luz en energía.\nCONFIANZA: 85')).toEqual({ text: 'La fotosíntesis convierte luz en energía.', confidence: 85 })
  })

  test('accepts the usual model variations: bold, percent, lowercase, English, trailing period', () => {
    expect(splitConfidence('Texto.\n\n**CONFIANZA:** 70%').confidence).toBe(70)
    expect(splitConfidence('Texto.\nconfianza: 0.').confidence).toBe(0)
    expect(splitConfidence('Text.\nConfidence: 100').confidence).toBe(100)
    expect(splitConfidence('Texto.\nCONFIANZA: 250').confidence).toBe(100)
  })

  test('without the line the confidence is unknown and the text is kept whole', () => {
    expect(splitConfidence('Solo la respuesta.')).toEqual({ text: 'Solo la respuesta.', confidence: null })
    // Only a final line counts: a number earlier in the answer is left alone.
    expect(splitConfidence('CONFIANZA: 80\nY luego más texto.').confidence).toBeNull()
  })
})

describe('textbookVerdict', () => {
  test('found: passages, a confidence above 0, and a real answer', () => {
    expect(textbookVerdict({ text: 'Un triángulo tiene tres lados.', confidence: 60 }, 3)).toBe('found')
  })

  test('not found: no passages, an empty answer, a confidence of 0, or the agents\' "no encontré" reply', () => {
    expect(textbookVerdict({ text: 'Respuesta.', confidence: 90 }, 0)).toBe('not_found')
    expect(textbookVerdict({ text: '', confidence: 90 }, 3)).toBe('not_found')
    expect(textbookVerdict({ text: 'Respuesta.', confidence: 0 }, 3)).toBe('not_found')
    expect(textbookVerdict({ text: 'No encontré información sobre este tema en los libros disponibles para tu grado.', confidence: 40 }, 3)).toBe('not_found')
    expect(textbookVerdict({ text: 'No encontré suficiente información sobre este tema.', confidence: null }, 3)).toBe('not_found')
  })

  test('unsure: everything looks answered but the confidence line is missing', () => {
    expect(textbookVerdict({ text: 'Un triángulo tiene tres lados.', confidence: null }, 3)).toBe('unsure')
  })
})

describe('webSource', () => {
  test('a page from the library is verified, whichever search found it', () => {
    expect(webSource({ url: 'https://ciencia.nasa.gov/fotosintesis', title: 'Fotosíntesis' })).toEqual({ libro: 'Fotosíntesis', pagina: null, url: 'https://ciencia.nasa.gov/fotosintesis' })
  })

  test('a page outside the library is marked external, and an untitled page is named by its site', () => {
    expect(webSource({ url: 'https://www.example.org/apuntes', title: '' })).toEqual({ libro: 'example.org', pagina: null, url: 'https://www.example.org/apuntes', externa: true })
  })

  test('a lookalike of a library site is not verified', () => {
    expect(webSource({ url: 'https://notnasa.gov/x', title: 'X' }).externa).toBe(true)
  })
})
