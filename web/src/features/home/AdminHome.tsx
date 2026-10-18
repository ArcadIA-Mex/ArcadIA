import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { admin } from '@/api';
import { useAuth } from '@/auth';
import type { MessageKey } from '@/i18n';
import { formatNumber, gradeKey, useI18n } from '@/i18n';
import { Button, ClassroomArt, ErrorState, HeroCard, PageColumns, Skeleton } from '@/ui';
import styles from './Home.module.css';

const DAYS = 30;
const TILE_BG = ['var(--subject-mint)', 'var(--subject-cream)', 'var(--subject-pink)', 'var(--subject-lavender)'];

/** Figma admin home (358:1329). */
export function AdminHome() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const analytics = useQuery({ queryKey: ['admin', 'analytics', DAYS], queryFn: () => admin.analytics(DAYS) });

  const hero = (
    <HeroCard
      title={t('screens.greeting', { name: user?.nombre ?? '' })}
      subtitle={user?.schoolName ? `${user.schoolName} · ${t('home.admin.period', { days: DAYS })}` : t('screens.admin.subtitle')}
      art={<ClassroomArt compact />}
    />
  );
  const cta = (
    <Link to="/admin/clases" className={styles.cta}>
      {t('screens.admin.assignCta')}
    </Link>
  );

  if (analytics.isPending) {
    return <PageColumns main={<>{hero}<Skeleton height={260} /></>} side={<>{cta}<Skeleton height={320} /></>} />;
  }
  if (analytics.isError) {
    return (
      <PageColumns
        main={
          <>
            {hero}
            <ErrorState
              title={t('home.loadError')}
              action={
                <Button variant="secondary" size="sm" onClick={() => analytics.refetch()}>
                  {t('ui.retry')}
                </Button>
              }
            />
          </>
        }
        side={cta}
      />
    );
  }

  const { totals, byAgent, topGroups } = analytics.data;
  const agentMax = Math.max(1, ...byAgent.map((a) => a.count));
  const groupMax = Math.max(1, ...topGroups.map((g) => g.prompts));
  const agentLabel = (agent: string) => {
    const key = `agents.${agent}` as MessageKey;
    const label = t(key);
    return label === key ? agent : label;
  };
  const tiles = [
    { value: totals.total_students, label: t('home.admin.students') },
    { value: totals.total_teachers, label: t('home.admin.teachers') },
    { value: totals.active_users, label: t('screens.admin.activeUsers') },
    { value: totals.total_prompts, label: t('screens.admin.prompts') },
  ];

  const main = (
    <>
      {hero}
      <div className={styles.panelGrid}>
        <section className={styles.panel} aria-labelledby="admin-groups">
          <h2 id="admin-groups" className={styles.panelTitle}>
            {t('screens.admin.activeClasses')}
          </h2>
          {topGroups.length === 0 ? (
            <p className={styles.muted}>{t('home.admin.groupsEmpty')}</p>
          ) : (
            <ul className={styles.bars} aria-label={t('home.admin.topGroupsCaption')}>
              {topGroups.map((g) => {
                const name = t('home.admin.gradeGroup', { grade: t(gradeKey(g.grade)), group: g.group_name });
                return (
                  <li key={`${g.grade}-${g.group_name}`} className={styles.hbar}>
                    <span>{name}</span>
                    <span className={styles.hbarRow}>
                      <span className={styles.hbarTrack} aria-hidden>
                        <span style={{ width: `${(g.prompts / groupMax) * 100}%` }} />
                      </span>
                      <span className={styles.hbarValue}>{formatNumber(g.prompts, locale)}</span>
                    </span>
                    <span className={styles.muted}>{t('home.admin.activeStudents')}: {formatNumber(g.active_students, locale)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className={styles.panel} aria-labelledby="admin-agents">
          <h2 id="admin-agents" className={styles.panelTitle}>
            {t('screens.admin.agentUse')}
          </h2>
          {byAgent.length === 0 ? (
            <p className={styles.muted}>{t('home.admin.byAgentEmpty')}</p>
          ) : (
            <ul className={styles.bars}>
              {byAgent.map((a) => (
                <li key={a.agent} className={styles.hbar}>
                  <span>{agentLabel(a.agent)}</span>
                  <span className={styles.hbarRow}>
                    <span className={styles.hbarTrack} aria-hidden>
                      <span style={{ width: `${(a.count / agentMax) * 100}%` }} />
                    </span>
                    <span className={styles.hbarValue}>{formatNumber(a.count, locale)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );

  const side = (
    <>
      {cta}
      <ul className={styles.tiles}>
        {tiles.map((tile, i) => (
          <li key={tile.label} className={styles.tile} style={{ background: TILE_BG[i] }}>
            <span className={styles.tileDot} aria-hidden />
            <span className={styles.tileValue}>{formatNumber(tile.value, locale)}</span>
            <span className={styles.tileLabel}>{tile.label}</span>
          </li>
        ))}
      </ul>
    </>
  );

  return <PageColumns main={main} side={side} />;
}
