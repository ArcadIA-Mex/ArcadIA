import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { extractTextFromDocument } from '../../src/services/documentParser'
import { setAIHandler } from '../../src/services/openai'

// Browsers and scanner apps embed TrueType fonts in the PDFs they write. pdf.js 1.10, inside
// pdf-parse, turns embedded fonts into @font-face rules with document.createElement. On the
// server that threw outside any await and exited the whole API process, so a single uploaded
// paper restarted staging over and over. The fixture uses KaTeX Main (SIL OFL 1.1).
test('a paper with an embedded font is read without crashing the process', async () => {
  const pdf = readFileSync(join(import.meta.dir, '../fixtures/embedded-font-paper.pdf')).toString('base64')
  setAIHandler(async () => ({ tokensUsed: 1, fromCache: false, text: JSON.stringify({ text: 'Nombre: Ana Torres', complete: true, lowConfidence: false }) }))
  try {
    const result = await extractTextFromDocument(pdf, 'application/pdf', 'paper.pdf')
    expect(result.success).toBe(true)
    expect(result.text).toContain('Ana Torres')
    // pdf.js delivers font objects after the page callback resolves; the crash surfaced there.
    await new Promise(resolve => setTimeout(resolve, 50))
  } finally { setAIHandler(null) }
})
