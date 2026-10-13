import type { AgentName } from '@/api';
import type { Tint } from '@/ui';

export const AGENT_KEYS: AgentName[] = ['explica', 'resumia', 'destaca', 'planifica', 'busca'];

/** Tints follow the Figma "Siete formas de aprender" tool cards. */
export const AGENT_TINT: Record<AgentName, Tint> = {
  explica: 'yellow',
  resumia: 'sage',
  destaca: 'lavender',
  planifica: 'cream',
  busca: 'mint',
};

export function isAgent(v: string | undefined): v is AgentName {
  return !!v && (AGENT_KEYS as string[]).includes(v);
}

/** Starter prompts for a unit (ported from Expo's generatePresets). */
export function presetsFor(agent: AgentName, unit: string): string[] {
  const map: Record<AgentName, string[]> = {
    explica: [`Explica ${unit}`, `¿Qué significa ${unit}?`, `Ejemplo de ${unit}`],
    resumia: [`Ideas principales de ${unit}`, `Puntos clave de ${unit}`, `Resumen de ${unit}`],
    destaca: [`Conceptos clave de ${unit}`, `Términos importantes de ${unit}`, `Lo esencial de ${unit}`],
    planifica: [`Plan de repaso: ${unit}`, `Tarjetas de estudio: ${unit}`, `¿Cómo estudiar ${unit}?`],
    busca: [unit, `¿Qué dice el libro sobre ${unit}?`, `Definición de ${unit}`],
  };
  return map[agent];
}
