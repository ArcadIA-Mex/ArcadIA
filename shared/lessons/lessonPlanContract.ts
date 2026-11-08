import { parseSources, type DraftSource } from '../assessments/draftContract'

/**
 * Lesson plans: a teacher's plan for one class session, in the SEP sequence of inicio,
 * desarrollo and cierre. Generated from the textbook and then edited by the teacher.
 * Plans are private to the teacher; students never read them.
 */

export const LESSON_SECTION_KEYS = ['inicio', 'desarrollo', 'cierre'] as const
export type LessonSectionKey = typeof LESSON_SECTION_KEYS[number]

export const LESSON_LIMITS = {
  bytes: 128_000,
  minMinutes: 30,
  maxMinutes: 120,
  titleChars: 200,
  topicChars: 300,
  textChars: 4_000,
  activities: 12,
  materials: 20,
  materialChars: 300,
} as const

/**
 * A textbook passage a section was written from, the same shape as an assessment draft's
 * sources. It is built from the chunk row, never from model output. A section with no
 * sources was not grounded in the book and the editor marks it "sin fuente".
 */
export type LessonSource = DraftSource

export interface LessonSection {
  minutes: number
  activities: string[]
  fuentes: LessonSource[]
}

export interface LessonPlanContent {
  version: 1
  objective: string
  sections: Record<LessonSectionKey, LessonSection>
  materials: string[]
  /** How the teacher checks what students learned. */
  assessment: string
}

/** A saved plan. `minutes` always equals the sum of the section minutes. */
export interface LessonPlan {
  id: string
  classId: string
  /** Of the plan's class, for labels. */
  grade: number
  groupName: string
  subject: string
  title: string
  topic: string
  unitId: string | null
  minutes: number
  /** `YYYY-MM-DD`, or null when the teacher hasn't picked a day. */
  lessonDate: string | null
  revision: number
  content: LessonPlanContent
  createdAt: number
  updatedAt: number
}

/** The list endpoint leaves out the content. */
export type LessonPlanSummary = Omit<LessonPlan, 'content'>

export interface LessonPlanListResponse { lessons: LessonPlanSummary[] }

/** Body of `POST /api/teacher/lessons`. Needs a unit, a topic or both. */
export interface LessonPlanRequest {
  classId: string
  unitId?: string | null
  topic?: string
  minutes: number
  lessonDate?: string | null
  language?: 'es' | 'en'
}

/** Body of `PUT /api/teacher/lessons/:id`. Fields left out keep their saved value. */
export interface LessonPlanUpdate {
  revision: number
  content: LessonPlanContent
  minutes?: number
  title?: string
  lessonDate?: string | null
}

export const isLessonMinutes = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= LESSON_LIMITS.minMinutes && (value as number) <= LESSON_LIMITS.maxMinutes

export const sectionMinutesTotal = (content: Pick<LessonPlanContent, 'sections'>) =>
  LESSON_SECTION_KEYS.reduce((sum, key) => sum + content.sections[key].minutes, 0)

/** A real calendar day written as `YYYY-MM-DD`. */
export function isLessonDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/**
 * Splits a lesson's minutes across inicio, desarrollo and cierre, keeping the proposed
 * proportions when there are any. The result always adds up to `total`, and every section
 * gets at least one minute. Desarrollo takes the rounding difference.
 */
export function fitSectionMinutes(proposed: Partial<Record<LessonSectionKey, unknown>>, total: number): Record<LessonSectionKey, number> {
  const weights = LESSON_SECTION_KEYS.map(key => {
    const value = Number(proposed[key])
    return Number.isFinite(value) && value > 0 ? value : 0
  })
  const sum = weights.reduce((a, b) => a + b, 0)
  // Without usable proposals: about a fifth to open, two thirds to develop, the rest to close.
  const shares = sum > 0 ? weights.map(w => w / sum) : [0.2, 0.65, 0.15]
  const minutes = shares.map(share => Math.max(1, Math.round(share * total)))
  minutes[1] = Math.max(1, total - minutes[0]! - minutes[2]!)
  // A tiny desarrollo share can still overshoot after the minimum of one; take it back from the larger ends.
  let over = minutes.reduce((a, b) => a + b, 0) - total
  for (const i of [0, 2]) {
    const take = Math.min(over, minutes[i]! - 1)
    minutes[i]! -= take
    over -= take
  }
  return { inicio: minutes[0]!, desarrollo: minutes[1]!, cierre: minutes[2]! }
}

type JsonObject = Record<string, unknown>
const object = (value: unknown): JsonObject | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : null
const text = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.length <= max ? value : null
const texts = (value: unknown, maxItems: number, maxChars: number): string[] | null =>
  Array.isArray(value) && value.length <= maxItems && value.every(item => typeof item === 'string' && item.length <= maxChars)
    ? value as string[] : null

function parseSection(value: unknown, lessonMinutes: number): LessonSection | null {
  const section = object(value)
  if (!section) return null
  const minutes = section.minutes
  if (!Number.isInteger(minutes) || (minutes as number) < 1 || (minutes as number) > lessonMinutes) return null
  const activities = texts(section.activities, LESSON_LIMITS.activities, LESSON_LIMITS.textChars)
  const fuentes = parseSources(section.fuentes ?? [])
  if (!activities || !fuentes) return null
  return { minutes: minutes as number, activities, fuentes }
}

/**
 * Checks untrusted lesson plan content and returns a copy with only the known fields, or
 * null. Text may be empty while a teacher edits, but the structure must be whole and the
 * three section minutes must add up to `minutes`, the lesson length.
 */
export function parseLessonPlanContent(value: unknown, minutes: number): LessonPlanContent | null {
  if (!isLessonMinutes(minutes)) return null
  const content = object(value)
  const sections = object(content?.sections)
  if (!content || content.version !== 1 || !sections) return null
  const objective = text(content.objective ?? '', LESSON_LIMITS.textChars)
  const assessment = text(content.assessment ?? '', LESSON_LIMITS.textChars)
  const materials = texts(content.materials ?? [], LESSON_LIMITS.materials, LESSON_LIMITS.materialChars)
  if (objective === null || assessment === null || !materials) return null
  const parsed = {} as Record<LessonSectionKey, LessonSection>
  for (const key of LESSON_SECTION_KEYS) {
    const section = parseSection(sections[key], minutes)
    if (!section) return null
    parsed[key] = section
  }
  if (sectionMinutesTotal({ sections: parsed }) !== minutes) return null
  return { version: 1, objective, sections: parsed, materials, assessment }
}
