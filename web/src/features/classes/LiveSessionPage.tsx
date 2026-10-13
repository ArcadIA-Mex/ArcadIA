import { useState } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Pause, Play } from 'lucide-react';
import { teacher } from '@/api';
import { gradeKey, intlLocale, useI18n } from '@/i18n';
import { BackLink, Button, Card, EmptyState, Muted, PageHeader, QueryState, Row, Select, Stack } from '@/ui';
import { PromptFeed } from './PromptFeed';

const AGENTS = ['explica', 'resumia', 'destaca', 'planifica', 'busca'] as const;

/** Live feed of a class's questions during a lesson; polls every 15 seconds. */
export function LiveSessionPage() {
  const { id = '' } = useParams();
  const { t, locale } = useI18n();
  const [agent, setAgent] = useState('');
  const [paused, setPaused] = useState(false);
  const cls = useQuery({ queryKey: ['teacher', 'class', id], queryFn: () => teacher.classById(id) });
  const feed = useQuery({
    queryKey: ['teacher', 'monitor', id, agent],
    queryFn: () => teacher.monitor({ grade: cls.data!.grade, group: cls.data!.group_name, agent: agent || undefined, limit: 40 }),
    enabled: !!cls.data,
    refetchInterval: paused ? false : 15_000,
  });

  return (
    <Stack>
      <BackLink to={`/docente/clases/${id}`}>{t('tclass.studentBack')}</BackLink>
      <QueryState query={cls}>
        {(c) => (
          <>
            <PageHeader
              title={t('tclass.liveTitle', { name: `${t(gradeKey(c.grade))} ${c.group_name}` })}
              subtitle={t('tclass.liveSubtitle')}
              actions={
                <Row gap={3} align="flex-end">
                  <Select
                    label={t('tclass.agentFilter')}
                    value={agent}
                    onChange={(e) => setAgent(e.target.value)}
                    options={[{ value: '', label: t('tclass.allAgents') }, ...AGENTS.map((a) => ({ value: a, label: t(`agents.${a}`) }))]}
                  />
                  <Button variant="secondary" icon={paused ? <Play size={16} /> : <Pause size={16} />} onClick={() => setPaused((p) => !p)}>
                    {paused ? t('tclass.resume') : t('tclass.pause')}
                  </Button>
                </Row>
              }
            />
            <QueryState query={feed}>
              {(rows) =>
                rows.length === 0 ? (
                  <EmptyState title={t('tclass.liveEmpty')} />
                ) : (
                  <Card>
                    <Muted aria-live="polite">
                      {t('tclass.updated', {
                        time: new Intl.DateTimeFormat(intlLocale(locale), { timeStyle: 'medium' }).format(feed.dataUpdatedAt),
                      })}
                    </Muted>
                    <PromptFeed label={t('tclass.live')} prompts={rows} showAnswer />
                  </Card>
                )
              }
            </QueryState>
          </>
        )}
      </QueryState>
    </Stack>
  );
}
