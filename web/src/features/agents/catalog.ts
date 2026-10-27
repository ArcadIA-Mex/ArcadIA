import type { AgentName } from '@/api';
import type { Locale } from '@/i18n';

/** Starter prompts for a unit (ported from Expo's generatePresets). */
export function presetsFor(agent: AgentName, unit: string, locale: Locale = 'es'): string[] {
  const map: Record<AgentName, string[]> = {
    explica: [`Explica ${unit}`, `¿Qué significa ${unit}?`, `Ejemplo de ${unit}`],
    resumia: [`Ideas principales de ${unit}`, `Puntos clave de ${unit}`, `Resumen de ${unit}`],
    destaca: [`Conceptos clave de ${unit}`, `Términos importantes de ${unit}`, `Lo esencial de ${unit}`],
    planifica: [`Plan de repaso: ${unit}`, `Tarjetas de estudio: ${unit}`, `¿Cómo estudiar ${unit}?`],
    busca: [unit, `¿Qué dice el libro sobre ${unit}?`, `Definición de ${unit}`],
  };
  const english: Record<AgentName, string[]> = {
    explica: [`Explain ${unit}`, `What does ${unit} mean?`, `Example of ${unit}`],
    resumia: [`Main ideas of ${unit}`, `Key points of ${unit}`, `Summary of ${unit}`],
    destaca: [`Key concepts of ${unit}`, `Important terms in ${unit}`, `Essentials of ${unit}`],
    planifica: [`Review plan: ${unit}`, `Flashcards: ${unit}`, `How should I study ${unit}?`],
    busca: [unit, `What does the textbook say about ${unit}?`, `Definition of ${unit}`],
  };
  return locale === 'en' ? english[agent] : map[agent];
}
