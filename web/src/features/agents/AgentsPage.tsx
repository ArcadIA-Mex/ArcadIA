import { Link, Navigate, useSearchParams } from 'react-router';
import { ClipboardCheck } from 'lucide-react';
import { MVP_MODE } from '@/lib/env';
import { useFeature } from '@/flags';
import flagStyles from '@/flags/flags.module.css';
import { useI18n } from '@/i18n';
import { IconBox } from '@/ui';
import type { AgentName } from '@/api';
import { StudentFrame } from '@/features/work/StudentFrame';
import styles from './agents.module.css';
import { AgentIcon } from './AgentIcon';
import { AGENT_KEYS, AGENT_TINT } from './catalog';

/** Agent names used by the dashboard and subject-page links (?agent=explain), mapped to the API's agents. */
const LINK_AGENTS: Record<string, AgentName> = { explain: 'explica', summarize: 'resumia', highlight: 'destaca', plan: 'planifica', search: 'busca' };

export function AgentsPage() {
  const { t } = useI18n();
  const evalua = useFeature('agent_evalua');
  const [params] = useSearchParams();
  const linked = LINK_AGENTS[params.get('agent') ?? ''] ?? (AGENT_KEYS as string[]).find((a) => a === params.get('agent'));
  if (linked) {
    const rest = new URLSearchParams(params);
    rest.delete('agent');
    const query = rest.toString();
    return <Navigate to={`/estudiante/agentes/${linked}${query ? `?${query}` : ''}`} replace />;
  }
  return (
    <StudentFrame title={t('agentsPage.title')} subtitle={t('agentsPage.subtitle')}>
      <div className={styles.grid}>
        {AGENT_KEYS.map((a) => {
          return (
            <Link key={a} to={`/estudiante/agentes/${a}`} className={styles.tool}>
              <IconBox tint={AGENT_TINT[a]} large>
                <AgentIcon agent={a} size={24} />
              </IconBox>
              <span className={styles.toolName}>{t(`agents.${a}`)}</span>
              <span className={styles.toolDesc}>{t(`agentInfo.${a}.desc`)}</span>
            </Link>
          );
        })}
        {!MVP_MODE && evalua.state !== 'off' && (
          <Link
            to="/estudiante/agentes/evalua"
            className={styles.tool}
          >
            <IconBox tint="coral" large>
              <ClipboardCheck size={24} aria-hidden />
            </IconBox>
            <span className={styles.toolName}>
              {t('agents.evalua')} {evalua.state === 'soon' && <span className={flagStyles.soonBadge}>{t('soon.badge')}</span>}
            </span>
            <span className={styles.toolDesc}>{t('agentInfo.evalua.desc')}</span>
          </Link>
        )}
      </div>
    </StudentFrame>
  );
}
