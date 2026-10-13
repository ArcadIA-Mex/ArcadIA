import { Link } from 'react-router';
import type { MessageKey } from '@/i18n';
import { formatDateTime, useI18n } from '@/i18n';
import { Badge } from '@/ui';
import styles from './classes.module.css';

export interface FeedPrompt {
  id: string;
  agent: string;
  subject: string | null;
  prompt: string;
  response_preview?: string | null;
  created_at: number;
  nombre?: string;
  apellido?: string;
  studentId?: string;
}

/** A list of student questions to the agents. */
export function PromptFeed({ prompts, label, showAnswer }: { prompts: FeedPrompt[]; label: string; showAnswer?: boolean }) {
  const { t, locale } = useI18n();
  const agentLabel = (agent: string) => {
    const key = `agents.${agent}` as MessageKey;
    const v = t(key);
    return v === key ? agent : v;
  };
  return (
    <ul className={styles.feed} aria-label={label}>
      {prompts.map((p) => (
        <li key={p.id} className={styles.feedItem}>
          <span className={styles.feedHead}>
            {p.nombre &&
              (p.studentId ? (
                <Link to={`/docente/alumnos/${p.studentId}`} className={styles.nameLink}>
                  {p.nombre} {p.apellido}
                </Link>
              ) : (
                <strong>
                  {p.nombre} {p.apellido}
                </strong>
              ))}
            <Badge tone="info">{agentLabel(p.agent)}</Badge>
            {p.subject && <span>{p.subject}</span>}
            <span>{formatDateTime(p.created_at, locale)}</span>
          </span>
          <span className={styles.prompt}>{p.prompt}</span>
          {showAnswer && p.response_preview && (
            <span className={styles.preview}>
              {t('tclass.answer')}: {p.response_preview}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
