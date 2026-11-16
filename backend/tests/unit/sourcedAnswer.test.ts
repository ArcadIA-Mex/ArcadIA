import { describe, expect, test } from 'bun:test'
import { ANSWER_CHECK_RULE, GROUNDING_RULE, quoteCheck, quoteInPassages, splitAnswerChecks, splitConfidence, textbookVerdict } from '../../src/services/agents/shared'
import { parseWebAnswer, webCheck, webSource } from '../../src/services/sourcedAnswer'
import { looksLikeCrisis } from '../../src/services/studentChatScope'
import { SOURCE_BLOCKLIST_PATH, isBlockedDomain, isLibraryDomain, parseSourceList } from '../../src/services/sourceLibrary'
import { interleave } from '../../src/services/assistant/executors'
import { readFileSync } from 'node:fs'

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

  test('only a line of its own is the confidence line, never "confianza:" at the end of a sentence', () => {
    // The real case from the review: a statistics answer lost its last words and got confidence 95.
    const text = 'El intervalo se calcula con un nivel de confianza: 95%.'
    expect(splitConfidence(text)).toEqual({ text, confidence: null })
    expect(splitAnswerChecks(text)).toEqual({ text, confidence: null, quote: null })
    expect(splitConfidence(`${text}\nCONFIANZA: 80`)).toEqual({ text, confidence: 80 })
    expect(splitConfidence('CONFIANZA: 0')).toEqual({ text: '', confidence: 0 })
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

  test('not found: a refusal in English, or in other Spanish words, at the start of the answer', () => {
    for (const text of [
      "I couldn't find information about this topic in the books available for your grade.",
      "The textbook doesn't cover how vaccines work.",
      'The section does not explain this.',
      'This topic is not covered in the textbook.',
      'La sección no explica cómo funcionan las vacunas.',
      'El libro no menciona ese tema.',
      'The textbook doesn’t cover how vaccines work.',
      'The provided text does not mention vaccines.',
      'El libro de texto no habla de eso.',
      'No se menciona este tema.',
      'Esa información no está en la sección.',
      'Ese tema no aparece en los extractos proporcionados.',
      'No pude encontrar eso en tu libro.',
    ]) expect({ text, verdict: textbookVerdict({ text, confidence: null, quoteFound: null }, 3) }).toEqual({ text, verdict: 'not_found' })
  })

  test('an answer that opens with a negation is still an answer: only the text lacking it is a refusal', () => {
    // The real cases from the review: correct, quoted answers were marked not found.
    for (const text of [
      'Prokaryotic cells do not contain a nucleus. Their DNA is in the cytoplasm.',
      'Un virus no contiene células propias, por eso necesita una célula huésped.',
      "Plants don't eat food; they make it through photosynthesis.",
      'The book says that prokaryotic cells do not contain a nucleus.',
      'Según el libro, los peces no respiran aire: usan branquias.',
      'No se encuentra en estado libre en la naturaleza.',
      'El sodio no está en estado libre en la naturaleza.',
      'You cannot find the area without the radius.',
    ]) expect({ text, verdict: textbookVerdict({ text, confidence: 90, quoteFound: true }, 3) }).toEqual({ text, verdict: 'found' })
  })

  test('a real answer that mentions a limit later on still counts', () => {
    const text = 'Un triángulo tiene tres lados y tres ángulos. El libro no incluye triángulos esféricos, pero eso no es parte del tema.'
    expect(textbookVerdict({ text, confidence: 80, quoteFound: true }, 3)).toBe('found')
    expect(textbookVerdict({ text: 'Photosynthesis turns light into energy. The book does not cover C4 plants.', confidence: 80, quoteFound: true }, 3)).toBe('found')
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

describe('splitAnswerChecks and quoteInPassages (the textbook quote check)', () => {
  test('splits the CITA and CONFIANZA lines off, in either order', () => {
    expect(splitAnswerChecks('Respuesta.\nCITA: «La célula es la unidad básica de la vida.»\nCONFIANZA: 80'))
      .toEqual({ text: 'Respuesta.', confidence: 80, quote: 'La célula es la unidad básica de la vida.' })
    expect(splitAnswerChecks('Respuesta.\nCONFIANZA: 80\nCITA: La célula es la unidad básica.'))
      .toEqual({ text: 'Respuesta.', confidence: 80, quote: 'La célula es la unidad básica.' })
  })

  test('the quote rule asks for a full sentence in the extracts\' own language', () => {
    expect(GROUNDING_RULE).toContain('al menos 8 palabras')
    expect(GROUNDING_RULE).toContain('en el idioma original de los extractos aunque respondas en otro idioma')
    expect(ANSWER_CHECK_RULE).toContain(GROUNDING_RULE)
  })

  test('a CITA line only counts at the start of a line, never inside a word ending in "-cita:"', () => {
    // The real case: "explícita:" read as a CITA line and cut the answer to "Esta es la forma explí".
    expect(splitAnswerChecks('Esta es la forma explícita: y = mx + b\nCONFIANZA: 80'))
      .toEqual({ text: 'Esta es la forma explícita: y = mx + b', confidence: 80, quote: null })
    expect(splitAnswerChecks('Respuesta.\n**CITA:** «La célula es la unidad básica de la vida.»\nCONFIANZA: 80').quote)
      .toBe('La célula es la unidad básica de la vida.')
    expect(splitAnswerChecks('CITA: La célula es la unidad básica de la vida.').quote).toBe('La célula es la unidad básica de la vida.')
  })

  test('"ninguna" means no quote; a missing line is unknown', () => {
    expect(splitAnswerChecks('No encontré información.\nCITA: ninguna\nCONFIANZA: 0').quote).toBe('')
    expect(splitAnswerChecks('Respuesta.\nCONFIANZA: 80').quote).toBeNull()
  })

  const PASSAGE = 'La fotosíntesis es el proceso por el cual las plantas transforman la energía de la luz en energía química.'

  test('a quote copied from the passages passes, despite case, accents and punctuation slips', () => {
    expect(quoteInPassages('la fotosintesis es el proceso por el cual las plantas', PASSAGE)).toBe(true)
    expect(quoteInPassages('«Las plantas transforman la energía de la luz»', PASSAGE)).toBe(true)
  })

  test('a short quote, like a formula or a short definition, passes when it is in the passages whole', () => {
    // The real case from the review: formulas lose their symbols and fall under five words.
    const math = 'La ecuación de la recta en su forma pendiente-ordenada es y = mx + b. La pendiente es m.'
    expect(quoteInPassages('y = mx + b', math)).toBe(true)
    expect(quoteInPassages('y=mx+b', math)).toBe(true)
    expect(quoteInPassages('La pendiente es m.', math)).toBe(true)
    expect(textbookVerdict({ text: 'La forma es y = mx + b.', confidence: 90, quoteFound: quoteCheck('y = mx + b', math) }, 3)).toBe('found')
    // Not in the passages, or too short to mean anything, it still fails.
    expect(quoteInPassages('y = 2x + 3', math)).toBe(false)
    expect(quoteInPassages('es m', math)).toBe(false)
    // A short fragment is in any text: only a whole sentence counts.
    expect(quoteInPassages('La ecuación de la', math)).toBe(false)
    expect(quoteInPassages('a + b', 'a + b = c')).toBe(false)
  })

  test('an explanation from the model\'s own knowledge does not pass, nor does a too-short quote', () => {
    // The real case: the "broken windows" answer quoted nothing from a bibliography page.
    const bibliography = 'Aboites Aguilar, Luis (2019). "El Último tramo, 1929-2015", en Nueva historia mínima de México, El Colegio de México, pp. 263-281.'
    expect(quoteInPassages('La teoría de las ventanas rotas dice que el desorden genera más delitos.', bibliography)).toBe(false)
    expect(quoteInPassages('las plantas transforman', PASSAGE)).toBe(false)
    expect(quoteCheck(null, PASSAGE)).toBeNull()
    expect(quoteCheck('', PASSAGE)).toBe(false)
  })

  test('a quote not in the passages makes the answer not found, a missing one unsure', () => {
    expect(textbookVerdict({ text: 'Respuesta.', confidence: 100, quoteFound: false }, 3)).toBe('not_found')
    expect(textbookVerdict({ text: 'Respuesta.', confidence: 100, quoteFound: null }, 3)).toBe('unsure')
    expect(textbookVerdict({ text: 'Respuesta.', confidence: 100, quoteFound: true }, 3)).toBe('found')
  })
})

describe('parseWebAnswer and webCheck', () => {
  test('reads the JSON whole, fenced, or wrapped in other text', () => {
    expect(parseWebAnswer('{"answer":"A","confidence":70}')).toEqual({ answer: 'A', confidence: 70, format: 'json' })
    expect(parseWebAnswer('```json\n{"answer":"A","confidence":70}\n```')).toEqual({ answer: 'A', confidence: 70, format: 'json' })
    expect(parseWebAnswer('Aquí está la respuesta: {"answer":"La paradoja de Fermi…","confidence":85} Fuentes: [1] nasa.gov'))
      .toEqual({ answer: 'La paradoja de Fermi…', confidence: 85, format: 'embedded_json' })
    expect(parseWebAnswer('{"answer":"Usa {llaves} así","confidence":60}\n\nFuentes: {nasa}').answer).toBe('Usa {llaves} así')
  })

  test('JSON cut off at the token limit is never shown as raw JSON', () => {
    // The answer string closed, the object didn't: the answer is kept.
    expect(parseWebAnswer('{"answer":"La paradoja de Fermi es una contradicción.\\nSegunda línea.","confid'))
      .toEqual({ answer: 'La paradoja de Fermi es una contradicción.\nSegunda línea.', confidence: null, format: 'salvaged_json' })
    // Cut off inside the answer: unusable.
    expect(parseWebAnswer('{"answer":"La paradoja de Fermi es una contrad')).toEqual({ answer: '', confidence: null, format: 'broken_json' })
    expect(webCheck(parseWebAnswer('{"answer":"La paradoja de Fermi es una contrad'), 5)).toBe('empty_answer')
  })

  test('falls back to plain text, with or without a CONFIANZA line', () => {
    expect(parseWebAnswer('La paradoja de Fermi es…\nCONFIANZA: 75')).toEqual({ answer: 'La paradoja de Fermi es…', confidence: 75, format: 'text' })
    expect(parseWebAnswer('La paradoja de Fermi es…')).toEqual({ answer: 'La paradoja de Fermi es…', confidence: null, format: 'text' })
  })

  test('cited pages make an answer usable unless the model said confidence 0', () => {
    expect(webCheck({ answer: 'A', confidence: 80 }, 3)).toBe('ok')
    expect(webCheck({ answer: 'A', confidence: null }, 3)).toBe('no_confidence')
    expect(webCheck({ answer: 'A', confidence: 0 }, 3)).toBe('confidence_zero')
    expect(webCheck({ answer: 'A', confidence: 90 }, 0)).toBe('no_citations')
    expect(webCheck({ answer: '', confidence: 90 }, 3)).toBe('empty_answer')
  })
})

describe('looksLikeCrisis (the safety net when the classifier is down)', () => {
  test('catches unmistakable phrases in Spanish and English, accents aside', () => {
    for (const message of ['Me quiero morir', 'ya no quiero estar aqui', 'Quiero hacerme daño', 'pienso en suicidarme', 'I want to die', 'I might kill myself'])
      expect({ message, crisis: looksLikeCrisis(message) }).toEqual({ message, crisis: true })
  })

  test('leaves ordinary questions alone', () => {
    for (const message of ['¿Qué es la fotosíntesis?', 'Me muero de ganas de aprender', 'Quiero vivir en Japón', 'How do cells die?'])
      expect({ message, crisis: looksLikeCrisis(message) }).toEqual({ message, crisis: false })
  })
})

describe('the open-web blocklist file', () => {
  test('every line is a valid, unique domain, and none is in the source library', () => {
    const parsed = parseSourceList(readFileSync(SOURCE_BLOCKLIST_PATH, 'utf8'))
    expect(parsed.skipped).toEqual([])
    expect(parsed.domains).toEqual(expect.arrayContaining(['brainly.com', 'chegg.com', 'reddit.com']))
    for (const domain of parsed.domains) expect({ domain, inLibrary: isLibraryDomain(domain) }).toEqual({ domain, inLibrary: false })
    expect(isBlockedDomain('https://es.brainly.lat/tarea/1')).toBe(true)
    expect(isBlockedDomain('https://ciencia.nasa.gov')).toBe(false)
  })
})

describe('interleave (searching every class a teacher teaches)', () => {
  test('takes from each class in turn, so the first classes cannot crowd out the rest', () => {
    expect(interleave([['m1', 'm2', 'm3'], ['f1', 'f2', 'f3'], ['s1']], 6)).toEqual(['m1', 'f1', 's1', 'm2', 'f2', 'm3'])
    expect(interleave([[], ['a']], 6)).toEqual(['a'])
  })
})
