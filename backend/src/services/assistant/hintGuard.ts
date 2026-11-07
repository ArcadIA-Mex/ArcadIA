import { db } from '../../db/runtime'
import type { JWTPayload } from '../../utils/jwt'
import { normalizeText, type OpenWorkMatch } from './openWork'

/**
 * The correct answer of one matched question.
 *
 * Server-side only. It is loaded after generation to check the reply and is
 * never put in a prompt, a log line or a response.
 */
export interface AnswerKey {
  answer: string
  question: string
  options: string[]
}

const ANSWER_FIELD = { quiz: 'respuesta', assignment: 'answer' } as const

/**
 * Read the stored answers of the matched questions, scoped like the loader.
 * Open questions and comprehension work have no stored answer and add no key.
 */
export async function loadAnswerKeys(user: JWTPayload, matches: OpenWorkMatch[]): Promise<AnswerKey[]> {
  const keys: AnswerKey[] = []
  for (const { item, questionIndexes } of matches) {
    if (!questionIndexes.length) continue
    const table = item.kind === 'quiz' ? 'published_quizzes' : 'published_assignments'
    const row = (await db.query(`SELECT questions FROM ${table} WHERE id = ? AND school_id = ? AND grade = ? AND group_name = ?`)
      .get(item.id, user.schoolId, user.grade, user.groupName)) as { questions?: unknown } | null
    let stored: unknown
    try { stored = JSON.parse(String(row?.questions ?? '')) } catch { continue }
    if (!Array.isArray(stored)) continue
    for (const index of questionIndexes) {
      const question = item.questions[index]
      const entry = question ? stored[question.position] : null
      if (!entry || typeof entry !== 'object') continue
      const value = (entry as Record<string, unknown>)[ANSWER_FIELD[item.kind]]
      const answer = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
      if (answer) keys.push({ answer, question: question.text, options: question.options })
    }
  }
  return keys
}

// ── Leak check ───────────────────────────────────────────────────────────────

const NUMBER = /-?\d+(?:[.,]\d+)?(?:\/\d+(?:[.,]\d+)?)?/g
const UNITS = /\b(?:grados|degrees|cm|mm|km|m|kg|g|ml|l|s|h|min|pesos|unidades|units|metros|centimetros|litros)\b/g

const NUMBER_WORDS = [
  ['cero', 'zero'], ['uno', 'una', 'one'], ['dos', 'two'], ['tres', 'three'], ['cuatro', 'four'],
  ['cinco', 'five'], ['seis', 'six'], ['siete', 'seven'], ['ocho', 'eight'], ['nueve', 'nine'],
  ['diez', 'ten'], ['once', 'eleven'], ['doce', 'twelve'], ['trece', 'thirteen'], ['catorce', 'fourteen'],
  ['quince', 'fifteen'], ['dieciseis', 'sixteen'], ['diecisiete', 'seventeen'], ['dieciocho', 'eighteen'],
  ['diecinueve', 'nineteen'], ['veinte', 'twenty'],
]

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')

/** A number as a pattern: "2.5" also matches "2,5", and 0 to 20 also match their words. */
function numberPattern(value: string): string {
  const negative = value.startsWith('-')
  const body = negative ? value.slice(1) : value
  const digits = (negative ? '-' : '') + body.split('/').map((part) => part.split(/[.,]/).map(escape).join('[.,]')).join('/')
  const alternatives = [`(?<![\\d.,/])${digits}(?![\\d/]|[.,]\\d)`]
  const integer = Number(body)
  if (!negative && /^\d+$/.test(body) && integer <= 20) {
    alternatives.push(...NUMBER_WORDS[integer].map((word) => `\\b${word}\\b`))
  }
  return `(?:${alternatives.join('|')})`
}

/** Single-letter variables of an equation, such as the x in "3x+5=20". */
function variablesOf(...texts: string[]): string[] {
  const found = new Set<string>()
  for (const text of texts) {
    for (const m of text.matchAll(/\d([a-z])(?![a-z])/g)) found.add(m[1])
    for (const m of text.matchAll(/(?<![a-z])([a-z])(?=[=+\-*/^<>])/g)) found.add(m[1])
    for (const m of text.matchAll(/[=+\-*/^(<>]([a-z])(?![a-z])/g)) found.add(m[1])
  }
  return found.size ? [...found] : ['x']
}

const ANSWER_WORDS = '(?:respuesta|resultado|solucion|opcion correcta|answer|result|solution|correct option)'
const ANSWER_LINK = '(?:\\s(?:correcta|final|correct))?(?:\\s(?:es|seria|sera|is|would be)\\s|:|=|\\s)'

function containsPhrase(text: string, phrase: string): boolean {
  return new RegExp(`(?<![a-z0-9])${escape(phrase)}(?![a-z0-9])`).test(text)
}

function isNumeric(answer: string): boolean {
  const numbers = answer.match(NUMBER)
  const rest = answer.replace(NUMBER, ' ').replace(/\b[a-z]\b/g, ' ').replace(UNITS, ' ').replace(/[=()<>,;:+*^%\s-]/g, '')
  return !!numbers && rest.length <= 3
}

/** The reply with the question and its equations taken out, so restating them is not a leak. */
function withoutQuestion(reply: string, question: string): string {
  let text = reply
  const segments = [question, ...(question.match(/[a-z0-9.,=+\-*/^()<>]*=[a-z0-9.,=+\-*/^()<>]*/g) ?? [])]
  for (const segment of segments) if (segment.length >= 3) text = text.split(segment).join(' ')
  return text
}

/** "x = 5", "x vale 5", "el resultado es 5", "15/3 = 5", "la respuesta es fotosíntesis". */
function statesAnswer(text: string, answer: string, question: string): boolean {
  if (!isNumeric(answer)) {
    return answer.length >= 3 && new RegExp(`\\b${ANSWER_WORDS}${ANSWER_LINK}${escape(answer)}(?![a-z0-9])`).test(text)
  }
  const vars = variablesOf(question, answer).map(escape).join('|')
  return (answer.match(NUMBER) ?? []).some((number) => {
    const n = numberPattern(number)
    return new RegExp(`=${n}`).test(text)
      || new RegExp(`\\b(?:${vars})\\s(?:es igual a|es|vale|equals|is)\\s${n}`).test(text)
      || new RegExp(`\\b${ANSWER_WORDS}${ANSWER_LINK}${n}`).test(text)
  })
}

/**
 * The answer shows up anywhere in the reply. Only checked when the answer is
 * not part of the question, and for numbers only when they have 2+ digits:
 * a lone "2" also shows up in "Paso 2" and would flag almost every hint.
 */
function mentionsAnswer(text: string, answer: string, question: string): boolean {
  if (!isNumeric(answer)) return answer.length >= 3 && !containsPhrase(question, answer) && containsPhrase(text, answer)
  return (answer.match(NUMBER) ?? []).some((number) => {
    const pattern = new RegExp(numberPattern(number))
    return number.replace(/\D/g, '').length >= 2 && !pattern.test(question) && pattern.test(text)
  })
}

function leaksKey(reply: string, key: AnswerKey): boolean {
  let answer = normalizeText(key.answer)
  if (!answer) return false
  const question = normalizeText(key.question)
  const options = key.options.map(normalizeText).filter(Boolean)
  let text = withoutQuestion(reply, question)

  // A letter answer ("b") points at an option. Check the letter, then the option text.
  const letter = /^([a-e])\)?$/.exec(answer)?.[1]
  if (letter) {
    const named = new RegExp(`\\b(?:opcion|inciso|respuesta|option|answer)(?:\\s(?:correcta|correct))?(?:\\s(?:es|is))?(?:\\s(?:la|el))?[\\s:]\\(?${letter}\\b`)
    if (named.test(text)) return true
    const option = options[letter.charCodeAt(0) - 97]
    if (!option) return false
    answer = option
  }

  // "¿Es x = 3, x = 5, x = 7 o x = 15?" names the answer without singling it out.
  // Drop the first mention of each option, so only a second mention counts.
  if (options.length >= 2 && options.every((option) => containsPhrase(text, option))) {
    for (const option of options) text = text.replace(new RegExp(`(?<![a-z0-9])${escape(option)}(?![a-z0-9])`), ' ')
  }
  return statesAnswer(text, answer, question) || mentionsAnswer(text, answer, question)
}

/**
 * Does the reply give away the answer to any of these questions?
 *
 * A number from the question is not a leak by itself: the 5 in "3x + 5 = 20"
 * can be mentioned, "x = 5" cannot. Restating the question is fine, and so is
 * listing every option. Anything else that names the answer is a leak.
 */
export function leaksAnswer(reply: string, keys: AnswerKey[]): boolean {
  const normalizedReply = normalizeText(reply)
  return keys.some((key) => leaksKey(normalizedReply, key))
}
