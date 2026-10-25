import { useState } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Pause, Play } from 'lucide-react';
import { teacher } from '@/api';
import { gradeKey, intlLocale, useI18n } from '@/i18n';
import { Button, Card, EmptyState, Muted, QueryState, Row, Select } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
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

  const title = cls.data ? t('tclass.liveTitle', { name: `${t(gradeKey(cls.data.grade))} ${cls.data.group_name}` }) : t('tclass.live');
  return (
    <TeacherFrame surface title={title} subtitle={t('tclass.liveSubtitle')}
      back={{ to: `/docente/clases/${id}`, label: t('tclass.studentBack'), current: title }}
      actions={cls.data && (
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
      )}>
      <QueryState query={cls}>{() => (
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
      )}</QueryState>
    </TeacherFrame>
  );
}
