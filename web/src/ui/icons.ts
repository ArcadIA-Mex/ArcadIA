import type { LucideIcon } from 'lucide-react';
import { Calendar, FileText, MessageCircleMore, Search, Star } from 'lucide-react';

export type AgentKey = 'explica' | 'resumia' | 'destaca' | 'planifica' | 'busca';

/** Lucide icon per live agent. */
export const AGENT_ICONS: Record<AgentKey, LucideIcon> = {
  explica: MessageCircleMore,
  resumia: FileText,
  destaca: Star,
  planifica: Calendar,
  busca: Search,
};
