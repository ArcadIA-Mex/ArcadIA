import { createElement } from 'react';
import type { AgentName } from '@/api';
import { AGENT_ICONS } from '@/ui/icons';

export function AgentIcon({ agent, size = 20 }: { agent: AgentName; size?: number }) {
  return createElement(AGENT_ICONS[agent], { size, 'aria-hidden': true });
}
