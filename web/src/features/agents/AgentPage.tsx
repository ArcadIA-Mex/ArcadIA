import { useState } from 'react';
import { Navigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { AgentOptions } from '@/api';
import { student } from '@/api';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { BackLink, IconBox, PageHeader, Row, Select, Stack, TextField } from '@/ui';
import { AgentChat } from './AgentChat';
import styles from './agents.module.css';
import { AgentIcon } from './AgentIcon';
import { AGENT_TINT, isAgent, presetsFor } from './catalog';

const TIPOS = ['resumen', 'ideas_clave', 'antes_examen'] as const;

export function AgentPage() {
  const { user } = useAuth();
  const { agent } = useParams();
  const { t, locale } = useI18n();
  const books = useQuery({ queryKey: ['student', 'books'], queryFn: () => student.books() });
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [tipo, setTipo] = useState<(typeof TIPOS)[number]>('resumen');
  const [sesiones, setSesiones] = useState('3');

  if (!isAgent(agent)) return <Navigate to="/estudiante/agentes" replace />;
  const subjects = [...new Set(books.data?.map((b) => b.subject) ?? [])];

  const options: AgentOptions = {
    subject: subject || undefined,
    topic: topic.trim() || undefined,
    ...(agent === 'resumia' ? { tipo } : {}),
    ...(agent === 'planifica' ? { sesiones: Number(sesiones) } : {}),
  };

  return (
    <Stack>
      <div>
        <BackLink to="/estudiante/agentes">{t('chat.back')}</BackLink>
        <Row gap={4} align="flex-start">
          <IconBox tint={AGENT_TINT[agent]} large>
            <AgentIcon agent={agent} size={24} />
          </IconBox>
          <PageHeader title={t(`agents.${agent}`)} subtitle={t(`agentInfo.${agent}.desc`)} />
        </Row>
      </div>
      <div className={styles.options}>
        <Select
          label={t('chat.subject')}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          options={[{ value: '', label: t('chat.subjectAny') }, ...subjects.map((s) => ({ value: s, label: s }))]}
        />
        <TextField label={t('chat.topic')} placeholder={t('chat.topicPh')} value={topic} onChange={(e) => setTopic(e.target.value)} />
        {agent === 'resumia' && (
          <Select label={t('chat.tipo')} value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)} options={TIPOS.map((v) => ({ value: v, label: t(`chat.tipos.${v}`) }))} />
        )}
        {agent === 'planifica' && (
          <Select label={t('chat.sesiones')} value={sesiones} onChange={(e) => setSesiones(e.target.value)} options={['1', '2', '3', '4', '5'].map((n) => ({ value: n, label: n }))} />
        )}
      </div>
      <AgentChat key={`${user?.id}:${agent}`} agent={agent} options={options} storageKey={`arcadia.chat.${user?.schoolId}.${user?.id}.${agent}`} presets={topic.trim() ? presetsFor(agent, topic.trim(), locale) : []} />
    </Stack>
  );
}
