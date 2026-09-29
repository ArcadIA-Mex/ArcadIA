import { Link } from 'react-router';
import { useI18n } from '@/i18n';
import { IconBox, PageHeader, Stack } from '@/ui';
import styles from './agents.module.css';
import { AgentIcon } from './AgentIcon';
import { AGENT_KEYS, AGENT_TINT } from './catalog';

export function AgentsPage() {
  const { t } = useI18n();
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
      </div>
    </Stack>
  );
}
