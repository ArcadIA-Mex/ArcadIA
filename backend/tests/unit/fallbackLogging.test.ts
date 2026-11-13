/**
 * Fallbacks that keep a feature running on degraded output must leave one
 * warning behind, so "the analysis is empty" can be told apart from "no data".
 */
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { __resetAIState } from '../../src/services/openai'
import { labelConceptsBatch } from '../../src/services/pedagogy'
import { translateToSpanish } from '../../src/services/queryExpander'
import { __setLogSink, type LogEntry } from '../../src/utils/logger'
import { installFailingAI, installFixedAI } from '../helpers/ai'

let entries: LogEntry[] = []
beforeEach(() => {
  process.env.LOG_LEVEL = 'debug'
  entries = []
  __setLogSink((e) => entries.push(e))
})
afterEach(() => {
  __setLogSink(null)
  delete process.env.LOG_LEVEL
  __resetAIState()
})

const prompts = [{ shortId: 'p0', subject: 'Matemáticas', prompt: 'qué es una fracción' }]

test('unparseable concept labels log one warning with the parse error class, no reply text', async () => {
  installFixedAI('[not valid json "student words"]')
  const labels = await labelConceptsBatch(prompts)
  expect(labels.size).toBe(0)
  expect(entries).toHaveLength(1)
  expect(entries[0]).toMatchObject({ level: 'warn', event: 'pedagogy.labels_empty', prompts: 1, reason: 'unparseable_reply', errorClass: 'SyntaxError' })
  expect(JSON.stringify(entries)).not.toContain('student words')
})

test('a reply with no labels at all is reported as such', async () => {
  installFixedAI('Lo siento, no puedo.')
  await labelConceptsBatch(prompts)
  expect(entries[0]).toMatchObject({ event: 'pedagogy.labels_empty', reason: 'no_labels_in_reply' })
})

test('valid labels log nothing', async () => {
  installFixedAI('[{"id":"p0","concept":"fracciones"}]')
  expect((await labelConceptsBatch(prompts)).get('p0')).toBe('fracciones')
  expect(entries).toEqual([])
})

test('a failed translation falls back to the original text and says so', async () => {
  installFailingAI()
  expect(await translateToSpanish('how does photosynthesis work')).toBe('how does photosynthesis work')
  expect(entries).toEqual([expect.objectContaining({ level: 'warn', event: 'search.expand_fallback', kind: 'translate', errorClass: 'Error' })])
})
