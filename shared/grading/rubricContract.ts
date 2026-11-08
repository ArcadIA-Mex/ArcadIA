export type RubricMode = 'points' | 'weighted' | 'levels' | 'holistic'
export type RuleKind = 'cap' | 'penalty'

export interface RubricLevel { label: string; description: string; points: number | null }
export interface RubricCriterion { id: string; label: string; source: string; maxPoints: number | null; levels: RubricLevel[] }
export interface RubricRule { id: string; source: string; condition: string; kind: RuleKind; points: number }

export interface RubricPlan {
  version: 1
  source: string
  maxScore: number
  mode: RubricMode
  criteria: RubricCriterion[]
  rules: RubricRule[]
  questions: string[]
}

/** Parsed JSON whose fields are not checked yet. Narrow each field before using it. */
export type JsonObject = Record<string, unknown>

export const object = (value: unknown): value is JsonObject => !!value && typeof value === 'object' && !Array.isArray(value)
export const array = (value: unknown): value is unknown[] => Array.isArray(value)
export const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0
export const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 30000
const pointsOrNull = (value: unknown): value is number | null => value === null || finite(value)

const MODES: readonly RubricMode[] = ['points', 'weighted', 'levels', 'holistic']
const RULE_KINDS: readonly RuleKind[] = ['cap', 'penalty']
const isMode = (value: unknown): value is RubricMode => MODES.some(mode => mode === value)
const isRuleKind = (value: unknown): value is RuleKind => RULE_KINDS.some(kind => kind === value)

const normalizeExcerpt = (value: string) => value.normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase()
const excerptMatches = (source: string, excerpt: string) => source.includes(excerpt) || normalizeExcerpt(source).includes(normalizeExcerpt(excerpt))

export const MAX_PLAN_BYTES = 256_000

/** UTF-8 byte length without TextEncoder, so this file needs no runtime globals. Lone surrogates count as U+FFFD (3 bytes), like TextEncoder. */
export function utf8Length(value: string) {
  let bytes = 0
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4
  }
  return bytes
}

function parseLevel(value: unknown, seenLabels: Set<string>, maxPoints: number | null): RubricLevel {
  if (!object(value)) throw new Error('Invalid performance level')
  const { label, description, points } = value
  if (!text(label) || seenLabels.has(label) || !text(description) || !pointsOrNull(points)) throw new Error('Invalid performance level')
  seenLabels.add(label)
  if (points !== null && maxPoints !== null && points > maxPoints) throw new Error('Level exceeds criterion maximum')
  return { label, description, points }
}

function parseCriterion(value: unknown, source: string, seenIds: Set<string>): RubricCriterion {
  if (!object(value)) throw new Error('Invalid rubric criterion')
  const { id, label, source: excerpt, maxPoints, levels } = value
  if (!text(id) || seenIds.has(id) || !text(label) || !text(excerpt) || !excerptMatches(source, excerpt)
    || !pointsOrNull(maxPoints) || !array(levels) || levels.length > 20) throw new Error('Invalid rubric criterion')
  seenIds.add(id)
  const seenLabels = new Set<string>()
  return { id, label, source: excerpt, maxPoints, levels: levels.map(level => parseLevel(level, seenLabels, maxPoints)) }
}

function parseRule(value: unknown, source: string, maxScore: number, seenIds: Set<string>): RubricRule {
  if (!object(value)) throw new Error('Invalid rubric scoring rule')
  const { id, source: excerpt, condition, kind, points } = value
  if (!text(id) || seenIds.has(id) || !text(excerpt) || !excerptMatches(source, excerpt)
    || !text(condition) || !isRuleKind(kind) || !finite(points) || points > maxScore) throw new Error('Invalid rubric scoring rule')
  seenIds.add(id)
  return { id, source: excerpt, condition, kind, points }
}

/**
 * Checks an untrusted rubric plan (from the AI or the client) and returns a clean copy with only known fields.
 * `confirmed` adds the rules a plan must meet before it can grade: no open questions, numeric maximums and matching totals.
 */
export function validateRubricPlan(value: unknown, source: string, maxScore: number, confirmed = true): RubricPlan {
  if (!object(value)) throw new Error('Rubric plan must be a JSON object')
  const { version, mode, criteria, rules, questions } = value
  if (version !== 1) throw new Error('Rubric plan version must be 1')
  if (value.source !== source) throw new Error('Rubric plan source does not match the submitted rubric')
  if (value.maxScore !== maxScore) throw new Error('Rubric plan maximum does not match the assignment')
  if (!isMode(mode)) throw new Error('Rubric plan mode must be points, weighted, levels, or holistic')
  if (!array(criteria) || criteria.length > 30) throw new Error('Rubric plan criteria must be an array with at most 30 entries')
  if (!array(rules) || rules.length > 20) throw new Error('Rubric plan rules must be an array with at most 20 entries; use [] when absent')
  if (!array(questions) || !questions.every(text)) throw new Error('Rubric plan questions must be an array of nonempty strings; use [] when absent')
  if (confirmed && questions.length) throw new Error('Resolve rubric questions before confirmation')

  const criterionIds = new Set<string>()
  const parsedCriteria = criteria.map(criterion => {
    const parsed = parseCriterion(criterion, source, criterionIds)
    if (confirmed && mode !== 'holistic' && (!finite(parsed.maxPoints) || parsed.maxPoints === 0)) throw new Error('Criterion maximum required')
    if (confirmed && mode === 'levels' && (!parsed.levels.length || parsed.levels.some(level => level.points === null))) {
      throw new Error('Confirm a numeric mapping before automatic grading')
    }
    return parsed
  })
  if (confirmed && mode !== 'holistic') {
    const total = parsedCriteria.reduce((sum, criterion) => sum + (criterion.maxPoints ?? 0), 0)
    if (Math.abs(total - (mode === 'weighted' ? 100 : maxScore)) > 0.001) throw new Error('Rubric totals do not match; do not silently normalize')
  }
  const ruleIds = new Set<string>()
  const parsedRules = rules.map(rule => parseRule(rule, source, maxScore, ruleIds))

  const plan: RubricPlan = { version: 1, source, maxScore, mode, criteria: parsedCriteria, rules: parsedRules, questions }
  if (utf8Length(JSON.stringify(plan)) > MAX_PLAN_BYTES) throw new Error('Rubric plan is too large')
  return plan
}
