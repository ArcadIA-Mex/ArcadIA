import { afterEach, describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  LIBRARY_TOPICS,
  SOURCE_LIBRARY_DIR,
  __resetSourceLibrary,
  allLibraryDomains,
  isLibraryDomain,
  libraryDomainsFor,
  libraryTopicsFrom,
  parseSourceList,
  sourceLibrary,
  type SourceLibrary,
} from '../../src/services/sourceLibrary'
import { __setLogSink, type LogEntry } from '../../src/utils/logger'

afterEach(() => {
  __setLogSink(null)
  delete process.env.LOG_LEVEL
  __resetSourceLibrary()
})

describe('parseSourceList', () => {
  test('reads one domain per line, ignoring comments and blank lines', () => {
    const parsed = parseSourceList('# heading\n\nsep.gob.mx\n  NASA.gov  # space agency\n\n# done\n')
    expect(parsed).toEqual({ domains: ['sep.gob.mx', 'nasa.gov'], skipped: [] })
  })

  test('skips URLs, paths and malformed lines by line number, and keeps the rest', () => {
    const parsed = parseSourceList('https://rae.es\nmedlineplus.gov/spanish\nnot a domain\nlocalhost\nrae.es\r\n')
    expect(parsed.domains).toEqual(['rae.es'])
    expect(parsed.skipped).toEqual([
      { line: 1, reason: 'invalid' },
      { line: 2, reason: 'invalid' },
      { line: 3, reason: 'invalid' },
      { line: 4, reason: 'invalid' },
    ])
  })

  test('keeps the first of a repeated domain', () => {
    expect(parseSourceList('who.int\nWHO.int\n')).toEqual({ domains: ['who.int'], skipped: [{ line: 2, reason: 'duplicate' }] })
  })
})

const LIBRARY: SourceLibrary = {
  general: ['britannica.com', 'unam.mx'],
  math: ['khanacademy.org', 'es.khanacademy.org', 'geogebra.org', 'unam.mx'],
  science: ['nasa.gov', 'khanacademy.org'],
  health: [], history: [], society: [], spanish: [], english: [], technology: [], arts: [], humanities: [],
}

describe('libraryTopicsFrom', () => {
  test('keeps one or two known topics, in order, once each', () => {
    expect(libraryTopicsFrom(['science'])).toEqual(['science'])
    expect(libraryTopicsFrom(['science', 'society'])).toEqual(['science', 'society'])
    expect(libraryTopicsFrom(['science', 'science', 'society'])).toEqual(['science', 'society'])
  })

  test('never more than two: the first two valid topics win', () => {
    expect(libraryTopicsFrom(['history', 'science', 'arts'])).toEqual(['history', 'science'])
    expect(libraryTopicsFrom(['astrology', 'history', 'general', 'arts', 'math'])).toEqual(['history', 'arts'])
  })

  test('drops unknown topics and general, which is searched anyway', () => {
    expect(libraryTopicsFrom(['astrology', 'general'])).toEqual([])
    expect(libraryTopicsFrom(['MATH', 3, null])).toEqual([])
  })

  test('accepts the single-topic form of older actions and replies', () => {
    expect(libraryTopicsFrom('history')).toEqual(['history'])
    expect(libraryTopicsFrom(null)).toEqual([])
    expect(libraryTopicsFrom(undefined)).toEqual([])
    expect(libraryTopicsFrom({ topic: 'math' })).toEqual([])
  })
})

describe('libraryDomainsFor', () => {
  test("searches the topic's domains plus general, without repeats or covered subdomains", () => {
    expect(libraryDomainsFor('math', LIBRARY)).toEqual(['khanacademy.org', 'geogebra.org', 'unam.mx', 'britannica.com'])
  })

  test('merges two topics with general, without repeats', () => {
    expect(libraryDomainsFor(['math', 'science'], LIBRARY)).toEqual(['khanacademy.org', 'geogebra.org', 'unam.mx', 'nasa.gov', 'britannica.com'])
  })

  test('falls back to general for an unknown, missing or general topic', () => {
    expect(libraryDomainsFor('astrology', LIBRARY)).toEqual(['britannica.com', 'unam.mx'])
    expect(libraryDomainsFor(undefined, LIBRARY)).toEqual(['britannica.com', 'unam.mx'])
    expect(libraryDomainsFor('general', LIBRARY)).toEqual(['britannica.com', 'unam.mx'])
  })

  test('allLibraryDomains joins every topic once', () => {
    expect(allLibraryDomains(LIBRARY)).toEqual(['britannica.com', 'unam.mx', 'khanacademy.org', 'geogebra.org', 'nasa.gov'])
  })
})

describe('isLibraryDomain', () => {
  const domains = ['sep.gob.mx', 'nasa.gov']

  test('matches the domain itself and its subdomains, from a URL or a bare host', () => {
    expect(isLibraryDomain('https://www.sep.gob.mx/historia', domains)).toBe(true)
    expect(isLibraryDomain('https://conaliteg.sep.gob.mx/2024/P1MLA.htm', domains)).toBe(true)
    expect(isLibraryDomain('ciencia.nasa.gov', domains)).toBe(true)
    expect(isLibraryDomain('HTTPS://NASA.GOV.', domains)).toBe(true)
  })

  test('does not match lookalike or unrelated hosts', () => {
    expect(isLibraryDomain('https://notnasa.gov', domains)).toBe(false)
    expect(isLibraryDomain('https://nasa.gov.example.com', domains)).toBe(false)
    expect(isLibraryDomain('https://example.com/?u=sep.gob.mx', domains)).toBe(false)
    expect(isLibraryDomain('', domains)).toBe(false)
    expect(isLibraryDomain('http://', domains)).toBe(false)
  })
})

describe('the library files', () => {
  test('there is exactly one file per topic', () => {
    const files = readdirSync(SOURCE_LIBRARY_DIR).filter(f => f.endsWith('.txt')).sort()
    expect(files).toEqual(LIBRARY_TOPICS.map(t => `${t}.txt`).sort())
  })

  test('every line of every topic file is a valid, unique domain', () => {
    for (const topic of LIBRARY_TOPICS) {
      const parsed = parseSourceList(readFileSync(join(SOURCE_LIBRARY_DIR, `${topic}.txt`), 'utf8'))
      expect({ topic, skipped: parsed.skipped }).toEqual({ topic, skipped: [] })
      expect(parsed.domains.length).toBeGreaterThan(0)
    }
  })

  test('loads once and logs the size of each topic', () => {
    process.env.LOG_LEVEL = 'debug'
    const entries: LogEntry[] = []
    __setLogSink(e => entries.push(e))
    const library = sourceLibrary()
    expect(sourceLibrary()).toBe(library)
    expect(entries.filter(e => e.event === 'source_library.loaded')).toEqual([
      expect.objectContaining({ level: 'info', topics: LIBRARY_TOPICS.length, skipped: 0, math: library.math.length }),
    ])
    expect(isLibraryDomain('https://dle.rae.es/palabra')).toBe(true)
    // The merged lists are built once per process, not on every question or link.
    expect(allLibraryDomains()).toBe(allLibraryDomains())
    expect(libraryDomainsFor(['science', 'society'])).toBe(libraryDomainsFor(['science', 'society']))
    expect(libraryDomainsFor(['science'])).not.toBe(libraryDomainsFor(['science', 'society']))
    expect(libraryDomainsFor('spanish')).toContain('rae.es')
    expect(libraryDomainsFor('spanish')).not.toContain('nasa.gov')
  })
})
