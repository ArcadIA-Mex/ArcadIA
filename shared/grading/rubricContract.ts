export interface RubricPlan {
  version: 1
  source: string
  maxScore: number
  mode: 'points' | 'weighted' | 'levels' | 'holistic'
  criteria: Array<{ id: string; label: string; source: string; maxPoints: number | null; levels: Array<{ label: string; description: string; points: number | null }> }>
  rules: Array<{ id: string; source: string; condition: string; kind: 'cap' | 'penalty'; points: number }>
  questions: string[]
}
export const object = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value)
export const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0
const normalizeExcerpt = (value: string) => value.normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase()
const excerptMatches = (source: string, excerpt: string) => source.includes(excerpt) || normalizeExcerpt(source).includes(normalizeExcerpt(excerpt))
export const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 30000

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

export function validateRubricPlan(value: unknown, source: string, maxScore: number, confirmed = true): RubricPlan {
  if (!object(value)) throw new Error('Rubric plan must be a JSON object')
  if (value.version !== 1) throw new Error('Rubric plan version must be 1')
  if (value.source !== source) throw new Error('Rubric plan source does not match the submitted rubric')
  if (value.maxScore !== maxScore) throw new Error('Rubric plan maximum does not match the assignment')
  if (!['points', 'weighted', 'levels', 'holistic'].includes(value.mode)) throw new Error('Rubric plan mode must be points, weighted, levels, or holistic')
  if (!Array.isArray(value.criteria) || value.criteria.length > 30) throw new Error('Rubric plan criteria must be an array with at most 30 entries')
  if (!Array.isArray(value.rules) || value.rules.length > 20) throw new Error('Rubric plan rules must be an array with at most 20 entries; use [] when absent')
  if (!Array.isArray(value.questions) || !value.questions.every(text)) throw new Error('Rubric plan questions must be an array of nonempty strings; use [] when absent')
  if (confirmed && value.questions.length) throw new Error('Resolve rubric questions before confirmation')
  const ids = new Set<string>()
  for (const criterion of value.criteria) {
    if (!object(criterion) || !text(criterion.id) || ids.has(criterion.id) || !text(criterion.label) || !text(criterion.source)
      || !excerptMatches(source, criterion.source) || !(criterion.maxPoints === null || finite(criterion.maxPoints))
      || !Array.isArray(criterion.levels) || criterion.levels.length > 20) throw new Error('Invalid rubric criterion')
    ids.add(criterion.id)
    const labels = new Set<string>()
    for (const level of criterion.levels) {
      if (!object(level) || !text(level.label) || labels.has(level.label) || !text(level.description)
        || !(level.points === null || finite(level.points))) throw new Error('Invalid performance level')
      labels.add(level.label)
      if (level.points !== null && criterion.maxPoints !== null && level.points > criterion.maxPoints) throw new Error('Level exceeds criterion maximum')
    }
    if (confirmed && value.mode !== 'holistic' && (!finite(criterion.maxPoints) || criterion.maxPoints === 0)) throw new Error('Criterion maximum required')
    if (confirmed && value.mode === 'levels' && (!criterion.levels.length || criterion.levels.some((l: any) => l.points === null))) throw new Error('Confirm a numeric mapping before automatic grading')
  }
  if (confirmed && value.mode !== 'holistic') {
    const total = value.criteria.reduce((sum: number, c: any) => sum + c.maxPoints, 0)
    if (Math.abs(total - (value.mode === 'weighted' ? 100 : maxScore)) > 0.001) throw new Error('Rubric totals do not match; do not silently normalize')
  }
  const ruleIds = new Set<string>()
  for (const rule of value.rules) {
    if (!object(rule) || !text(rule.id) || ruleIds.has(rule.id) || !text(rule.source) || !excerptMatches(source, rule.source)
      || !text(rule.condition) || !['cap', 'penalty'].includes(rule.kind) || !finite(rule.points) || rule.points > maxScore) throw new Error('Invalid rubric scoring rule')
    ruleIds.add(rule.id)
  }
  const plan: RubricPlan = {
    version:1, source, maxScore, mode:value.mode,
    criteria:value.criteria.map(c => ({
      id:c.id, label:c.label, source:c.source, maxPoints:c.maxPoints,
      levels:c.levels.map((l:RubricPlan['criteria'][number]['levels'][number]) => ({label:l.label, description:l.description, points:l.points})),
    })),
    rules:value.rules.map(r => ({id:r.id, source:r.source, condition:r.condition, kind:r.kind, points:r.points})),
    questions:value.questions,
  }
  if (utf8Length(JSON.stringify(plan)) > MAX_PLAN_BYTES) throw new Error('Rubric plan is too large')
  return plan
}


