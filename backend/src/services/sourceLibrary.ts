import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { errorName, log } from '../utils/logger'

/**
 * The source of truth library: websites the student chatbot may cite as verified sources.
 *
 * It lives in `backend/source-library/`, one file per topic, each written like a .gitignore:
 * one domain per line, `#` comments, blank lines ignored. A domain covers its subdomains and may
 * be listed under several topics. `general.txt` is searched with every topic.
 *
 * The scope check names the question's topics (usually one, at most two); the library tier then
 * searches only `libraryDomainsFor(topics)`. Anything outside the whole library is shown as unverified.
 */
export const SOURCE_LIBRARY_DIR = join(import.meta.dir, '../../source-library')

/** Each topic is a file in SOURCE_LIBRARY_DIR. `general` is added to every search. */
export const LIBRARY_TOPICS = [
  'general', 'math', 'science', 'health', 'history', 'society', 'spanish', 'english', 'technology', 'arts', 'humanities',
] as const
export type LibraryTopic = (typeof LIBRARY_TOPICS)[number]

/** A bare hostname: lowercase labels joined by dots, ending in a letters-only TLD. */
const DOMAIN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

export interface SkippedLine {
  line: number
  reason: 'invalid' | 'duplicate'
}

export interface ParsedSourceList {
  domains: string[]
  skipped: SkippedLine[]
}

/** Reads one topic file's text. Bad or repeated lines are skipped, never fatal: the rest still loads. */
export function parseSourceList(text: string): ParsedSourceList {
  const domains: string[] = []
  const skipped: SkippedLine[] = []
  const seen = new Set<string>()
  text.split(/\r?\n/).forEach((raw, index) => {
    const entry = raw.replace(/#.*$/, '').trim().toLowerCase()
    if (!entry) return
    const line = index + 1
    if (!DOMAIN.test(entry)) { skipped.push({ line, reason: 'invalid' }); return }
    if (seen.has(entry)) { skipped.push({ line, reason: 'duplicate' }); return }
    seen.add(entry)
    domains.push(entry)
  })
  return { domains, skipped }
}

export type SourceLibrary = Record<LibraryTopic, string[]>

let cached: SourceLibrary | null = null
/** Built once with the library: every domain, and the search list per topic combination. */
let cachedAll: string[] | null = null
const cachedSearches = new Map<string, string[]>()

/**
 * Every topic's domains, read once per process. A missing or unreadable topic file leaves that
 * topic empty (logged), so the other topics still work and nothing fails an answer.
 */
export function sourceLibrary(): SourceLibrary {
  if (cached) return cached
  const library = {} as SourceLibrary
  let skippedTotal = 0
  for (const topic of LIBRARY_TOPICS) {
    let text: string
    try {
      text = readFileSync(join(SOURCE_LIBRARY_DIR, `${topic}.txt`), 'utf8')
    } catch (error) {
      log.error('source_library.unreadable', { topic, errorClass: errorName(error) })
      library[topic] = []
      continue
    }
    const parsed = parseSourceList(text)
    for (const skip of parsed.skipped) log.warn('source_library.line_skipped', { topic, line: skip.line, reason: skip.reason })
    skippedTotal += parsed.skipped.length
    library[topic] = parsed.domains
  }
  cachedAll = collapse(LIBRARY_TOPICS.flatMap(topic => library[topic]))
  log.info('source_library.loaded', {
    topics: LIBRARY_TOPICS.length,
    domains: cachedAll.length,
    skipped: skippedTotal,
    ...Object.fromEntries(LIBRARY_TOPICS.map(topic => [topic, library[topic].length])),
  })
  cached = library
  return cached
}

/** Sites the open-web search never uses (`backend/source-blocklist.txt`). */
export const SOURCE_BLOCKLIST_PATH = join(import.meta.dir, '../../source-blocklist.txt')
let cachedBlocked: string[] | null = null

/**
 * The blocklist, read once per process. Unreadable means empty (logged): the open web then runs
 * without exclusions rather than failing every answer.
 */
export function blockedDomains(): string[] {
  if (cachedBlocked) return cachedBlocked
  try {
    const parsed = parseSourceList(readFileSync(SOURCE_BLOCKLIST_PATH, 'utf8'))
    for (const skip of parsed.skipped) log.warn('source_library.line_skipped', { topic: 'blocklist', line: skip.line, reason: skip.reason })
    cachedBlocked = parsed.domains
  } catch (error) {
    log.error('source_library.unreadable', { topic: 'blocklist', errorClass: errorName(error) })
    cachedBlocked = []
  }
  return cachedBlocked
}

/** True when the URL's host is a blocked site or one of its subdomains. */
export function isBlockedDomain(urlOrHost: string): boolean {
  return isLibraryDomain(urlOrHost, blockedDomains())
}

/** For tests: forget the cached library so the next call reads the files again. */
export function __resetSourceLibrary(): void {
  cached = null
  cachedAll = null
  cachedSearches.clear()
  cachedBlocked = null
}

export function isLibraryTopic(value: unknown): value is LibraryTopic {
  return typeof value === 'string' && (LIBRARY_TOPICS as readonly string[]).includes(value)
}

/**
 * Drops repeats and any domain already covered by a parent in the same list
 * (es.khanacademy.org when khanacademy.org is there), keeping the first-seen order.
 */
function collapse(domains: string[]): string[] {
  const unique = [...new Set(domains)]
  return unique.filter(domain => !unique.some(parent => parent !== domain && domain.endsWith(`.${parent}`)))
}

/** Every domain in the library, across all topics. The loaded library's list is built once. */
export function allLibraryDomains(library?: SourceLibrary): string[] {
  if (library) return collapse(LIBRARY_TOPICS.flatMap(topic => library[topic]))
  sourceLibrary()
  return cachedAll!
}

/** Most topics one question can search: one by default, a second only when the question needs both. */
export const MAX_QUESTION_TOPICS = 2

/**
 * A question's library topics from untrusted input: the scope check's reply, where the model may
 * still answer with a single topic instead of a list. Accepts one topic or a list. Keeps known topics only, once each,
 * in order, without `general` (always searched anyway), at most MAX_QUESTION_TOPICS.
 */
export function libraryTopicsFrom(value: unknown): LibraryTopic[] {
  const list = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]
  const topics: LibraryTopic[] = []
  for (const item of list) {
    if (topics.length === MAX_QUESTION_TOPICS) break
    if (isLibraryTopic(item) && item !== 'general' && !topics.includes(item)) topics.push(item)
  }
  return topics
}

/**
 * The domains to search for a question: its topics' own (one or two) plus `general`. Unknown or
 * missing topics search `general` only.
 */
export function libraryDomainsFor(topics: unknown, library?: SourceLibrary): string[] {
  const chosen = libraryTopicsFrom(topics)
  const build = (from: SourceLibrary) => collapse([...chosen.flatMap(topic => from[topic]), ...from.general])
  if (library) return build(library)
  // The loaded library never changes, so each topic combination is merged once.
  const key = chosen.join(',')
  let domains = cachedSearches.get(key)
  if (!domains) cachedSearches.set(key, domains = build(sourceLibrary()))
  return domains
}

/** The hostname of a URL or bare host, lowercase and without a trailing dot. Null when unparsable. */
export function hostOf(urlOrHost: string): string | null {
  const value = urlOrHost.trim()
  if (!value) return null
  try {
    return new URL(value.includes('://') ? value : `https://${value}`).hostname.toLowerCase().replace(/\.$/, '') || null
  } catch {
    return null
  }
}

/**
 * True when the URL's host is a library domain (any topic) or one of its subdomains. A source
 * from any topic counts as verified, even when it came up under another topic's search.
 */
export function isLibraryDomain(urlOrHost: string, domains: string[] = allLibraryDomains()): boolean {
  const host = hostOf(urlOrHost)
  if (!host) return false
  return domains.some(domain => host === domain || host.endsWith(`.${domain}`))
}
