/**
 * Whether a piece of text names a school subject, the way teachers and students write it.
 * In secundaria the subjects are SEP campos formativos ("Saberes y Pensamiento Científico"),
 * but people say "matemáticas" or "física". Used to pick a class from a teacher's message
 * and to tell a study plan "para mi examen de matemáticas" is about the whole subject.
 */

export const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Words people use for a subject that the campo formativo name doesn't contain. */
const SUBJECT_ALIASES: Record<string, string[]> = {
  'saberes y pensamiento cientifico': ['matematicas', 'mate', 'ciencias', 'fisica', 'quimica', 'biologia'],
  'lenguajes': ['espanol', 'ingles', 'artes', 'lengua', 'literatura'],
  'etica naturaleza y sociedades': ['historia', 'geografia', 'civica', 'cienciassociales'],
  'de lo humano y lo comunitario': ['lo humano', 'tecnologia', 'educacionfisica', 'tutoria', 'socioemocional'],
}

/**
 * Words of a subject's name that don't name it on their own: generic school words, and words
 * that are common in topics ("la naturaleza de la luz", "el cuerpo humano").
 */
const NOT_A_MENTION = new Set([
  'clase', 'grupo', 'grado', 'semestre', 'secundaria', 'preparatoria',
  'naturaleza', 'sociedades', 'sociedad', 'pensamiento', 'cientifico', 'comunitario', 'humano',
])

/** Lowercase, no accents, words separated by single spaces, two-word subjects joined. */
export const words = (text: string) => normalize(text)
  .replace(/educacion fisica/g, 'educacionfisica').replace(/ciencias sociales/g, 'cienciassociales')
  .replace(/[^a-z0-9°]+/g, ' ').trim()

/** True when `text` names `subject`: its full name, a distinctive word of it, or a usual word for it. */
export function namesSubject(text: string, subject: string): boolean {
  const padded = ` ${words(text)} `
  const has = (phrase: string) => padded.includes(` ${phrase} `)
  const name = words(subject)
  const own = name.split(' ').filter(word => word.length >= 4 && !NOT_A_MENTION.has(word))
  return has(name) || own.some(has) || (SUBJECT_ALIASES[name] ?? []).some(has)
}
