import type { MessageKey } from '@/i18n';

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

/** The five agents of the old student chat, still in links from the subject page and elsewhere. */
export const LEGACY_AGENTS = ['explica', 'resumia', 'destaca', 'planifica', 'busca', 'evalua'] as const;
export type LegacyAgent = typeof LEGACY_AGENTS[number];

/** The subject page links with English names for the same agents. */
const ALIASES: Record<string, LegacyAgent> = { explain: 'explica', summarize: 'resumia', highlight: 'destaca', search: 'busca', plan: 'planifica', practice: 'evalua' };

export const isLegacyAgent = (value: string | null | undefined): value is LegacyAgent =>
  !!value && (LEGACY_AGENTS as readonly string[]).includes(value);

const legacyAgent = (value: string | null | undefined): LegacyAgent | null =>
  isLegacyAgent(value) ? value : value ? ALIASES[value] ?? null : null;

/**
 * The message an old link starts the assistant with: `/estudiante/agentes/:agent` or
 * `?agent=&topic=`. Prefilled, never sent, so the student can finish or change it.
 * Null when the link names neither an agent nor a topic.
 */
export function starterPrompt(t: Translate, agent: string | null | undefined, topic: string | null | undefined): string | null {
  const subject = topic?.trim() ?? '';
  const name = legacyAgent(agent);
  if (!name) return subject ? t('studentAssistant.legacy.explica', { topic: subject }) : null;
  return t(`studentAssistant.legacy.${name}`, { topic: subject || t('studentAssistant.legacy.thisTopic') });
}
