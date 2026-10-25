import { useState } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { AgentOptions } from '@/api';
import { student } from '@/api';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { IconBox, Row, Select, TextField } from '@/ui';
import { StudentFrame } from '@/features/work/StudentFrame';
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
  const [params] = useSearchParams();
  // Links from the subject page and dashboard carry the subject and topic.
  const [subject, setSubject] = useState(() => params.get('subject') ?? '');
  const [topic, setTopic] = useState(() => params.get('topic') ?? '');
  const [tipo, setTipo] = useState<(typeof TIPOS)[number]>('resumen');
  const [sesiones, setSesiones] = useState('3');

  if (!isAgent(agent)) return <Navigate to="/estudiante/agentes" replace />;
  const subjects = [...new Set([...(books.data?.map((b) => b.subject) ?? []), ...(subject ? [subject] : [])])];

  const options: AgentOptions = {
    subject: subject || undefined,
    topic: topic.trim() || undefined,
    ...(agent === 'resumia' ? { tipo } : {}),
    ...(agent === 'planifica' ? { sesiones: Number(sesiones) } : {}),
  };

  return (
    <StudentFrame title={t(`agents.${agent}`)} subtitle={t(`agentInfo.${agent}.desc`)} back={{ to: '/estudiante/agentes', label: t('chat.back') }} surface>
      <Row gap={4} align="center">
        <IconBox tint={AGENT_TINT[agent]} large>
          <AgentIcon agent={agent} size={24} />
        </IconBox>
      </Row>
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
    </StudentFrame>
  );
}
