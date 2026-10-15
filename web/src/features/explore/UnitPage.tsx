import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import type { AgentName } from '@/api';
import { AgentChat } from '@/features/agents/AgentChat';
import { AGENT_KEYS, presetsFor } from '@/features/agents/catalog';
import { useI18n } from '@/i18n';
import { BackLink, Card, CardHeader, PageHeader, Select, Stack } from '@/ui';

/** A textbook unit with an agent chat scoped to it (ported from Expo explorar/recurso). */
export function UnitPage() {
  const { book = '', unitId = '' } = useParams();
  const [params] = useSearchParams();
  const { t, locale } = useI18n();
  const bookTitle = decodeURIComponent(book);
  const unitName = params.get('nombre') ?? decodeURIComponent(unitId);
  const subject = params.get('materia') ?? undefined;
  const [agent, setAgent] = useState<AgentName>('explica');

  return (
    <Stack>
      <BackLink to={`/estudiante/explorar/libro/${encodeURIComponent(bookTitle)}`}>{t('explore.bookBack')}</BackLink>
      <PageHeader overline={bookTitle} title={unitName} />
      <Card>
        <CardHeader
          title={t('explore.askAbout')}
          action={
            <Select
              label={t('explore.agent')}
              hideLabel
              value={agent}
              onChange={(e) => setAgent(e.target.value as AgentName)}
              options={AGENT_KEYS.map((a) => ({ value: a, label: t(`agents.${a}`) }))}
            />
          }
        />
        <AgentChat
          key={agent}
          agent={agent}
          options={{ subject: subject || undefined, topic: unitName }}
          storageKey={`arcadia.chat.unit.${unitId}.${agent}`}
          presets={presetsFor(agent, unitName, locale)}
        />
      </Card>
    </Stack>
  );
}
