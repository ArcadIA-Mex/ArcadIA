import { Link } from 'react-router';
import { ClipboardCheck } from 'lucide-react';
import { MVP_MODE } from '@/lib/env';
import { useFeature } from '@/flags';
import flagStyles from '@/flags/flags.module.css';
import { useI18n } from '@/i18n';
import { IconBox, PageHeader, Stack } from '@/ui';
import styles from './agents.module.css';
import { AgentIcon } from './AgentIcon';
import { AGENT_KEYS, AGENT_TINT } from './catalog';

export function AgentsPage() {
  const { t } = useI18n();
  const evalua = useFeature('agent_evalua');
  return (
    <Stack>
      <PageHeader title={t('agentsPage.title')} subtitle={t('agentsPage.subtitle')} />
      <div className={styles.grid}>
        {AGENT_KEYS.map((a) => {
          return (
            <Link key={a} to={`/estudiante/agentes/${a}`} className={styles.tool} aria-label={t('agentsPage.open', { agent: t(`agents.${a}`) })}>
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
            aria-label={evalua.state === 'soon' ? `${t('agents.evalua')}, ${t('soon.badge')}` : t('agentsPage.open', { agent: t('agents.evalua') })}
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
    </Stack>
  );
}
