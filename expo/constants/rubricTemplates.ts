/**
 * Quick-start rubric templates for "Calificar con IA".
 *
 * The rubric box was otherwise a blank textarea — a teacher grading for the
 * first time has to invent grading language from scratch before the AI will
 * do anything. Tapping a chip fills in a ready-made rubric they can then
 * tweak, the same "chip → prompt box" pattern already used for AI question
 * generation in Exportar/Tareas.
 */
export interface RubricTemplate {
  label: string;
  text: string;
}

export const RUBRIC_QUICK_PROMPTS: RubricTemplate[] = [
  {
    label: 'Comprensión lectora',
    text: 'Idea principal identificada correctamente: 40pts. Detalles de apoyo del texto: 30pts. Redacción clara y ortografía: 30pts. Si la respuesta no cita ni hace referencia al texto, máximo 20pts en total.',
  },
  {
    label: 'Ensayo / desarrollo',
    text: 'Argumento o postura clara: 30pts. Evidencia y ejemplos concretos: 40pts. Organización y redacción: 30pts. Resta puntos si el texto es demasiado breve para desarrollar el tema.',
  },
  {
    label: 'Preguntas abiertas',
    text: 'Exactitud del contenido según el libro: 60pts. Explicación completa y bien justificada: 40pts. Una respuesta correcta pero sin explicar solo obtiene el puntaje de exactitud.',
  },
  {
    label: 'Estricta (todo o nada)',
    text: 'Otorga el puntaje completo únicamente si la respuesta es correcta y está completamente justificada. Si falta un paso, una fuente o una parte de la respuesta, otorga 0 en esa parte. No hay crédito por esfuerzo.',
  },
  {
    label: 'Flexible (crédito parcial)',
    text: 'Otorga crédito parcial proporcional al esfuerzo y la corrección de la respuesta, aunque no esté completa. Una respuesta en blanco o "no sé" siempre es 0. Prioriza reconocer comprensión parcial sobre penalizar errores menores de redacción.',
  },
  {
    label: 'Ortografía y gramática',
    text: 'Contenido y respuesta correcta: 70pts. Ortografía: 15pts (resta 2pts por error, mínimo 0). Gramática y puntuación: 15pts.',
  },
];
