/**
 * How the app names a class: "2° de secundaria · B · Matemáticas". Grades are stored as 6 to 8
 * for secundaria and 10 to 12 for preparatoria, so the raw number is never shown to a teacher.
 * Mirrors `gradeNames` in the web dictionaries.
 */
const GRADE_NAMES = {
  es: { 6: '1° de secundaria', 7: '2° de secundaria', 8: '3° de secundaria', 10: '4° semestre', 11: '5° semestre', 12: '6° semestre' },
  en: { 6: '7th grade', 7: '8th grade', 8: '9th grade', 10: '10th grade', 11: '11th grade', 12: '12th grade' },
} as const satisfies Record<'es' | 'en', Record<number, string>>

export function gradeName(grade: number, language: 'es' | 'en' = 'es'): string {
  return (GRADE_NAMES[language] as Record<number, string>)[grade] ?? `${grade}°`
}

export function classLabel(cls: { grade: number; group_name: string; subject: string }, language: 'es' | 'en' = 'es'): string {
  return `${gradeName(cls.grade, language)} · ${cls.group_name} · ${cls.subject}`
}
