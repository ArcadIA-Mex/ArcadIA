import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { admin } from '@/api';
import { useAuth } from '@/auth';
import type { MessageKey } from '@/i18n';
import { formatNumber, gradeKey, useI18n } from '@/i18n';
import { Button, Card, Skeleton } from '@/ui';
import { DashboardHeroBackdrop } from '@/ui/DashboardHeroBackdrop';
import flourish from '@/assets/teacher/flourish.svg';
import s from '@/features/teacher/dashboard.module.css';
import { AdminLayout } from './AdminLayout';
import a from './adminHome.module.css';
import { SetupChecklist } from './SetupChecklist';

const DAYS = 30;

type Bar = { key: string; label: string; value: number; note?: string };

function Bars({ title, id, rows, empty, caption }: { title: string; id: string; rows: Bar[]; empty: string; caption?: string }) {
  const { locale } = useI18n();
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <Card className={a.panel}>
      <div className={s.sectionHeading}><h2 id={id}>{title}</h2></div>
      {rows.length === 0 ? <p className={s.empty}>{empty}</p> : (
        <ul className={a.bars} aria-labelledby={id} aria-describedby={caption ? `${id}-caption` : undefined}>
          {rows.map((row, i) => (
            <li key={row.key} className={a.bar}>
              <span className={a.barLabel}>{row.label}</span>
              <span className={a.barRow}>
                <span className={a.track} data-tone={i % 4} aria-hidden><span style={{ width: `${(row.value / max) * 100}%` }} /></span>
                <span className={a.value}>{formatNumber(row.value, locale)}</span>
              </span>
              {row.note && <span className={a.note}>{row.note}</span>}
            </li>
          ))}
        </ul>
      )}
      {caption && <p id={`${id}-caption`} className="sr-only">{caption}</p>}
    </Card>
  );
}

/** Admin home on the teacher dashboard layout (Figma 358:1329): greeting, assign CTA, school totals and usage bars. */
export function AdminDashboard() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const analytics = useQuery({ queryKey: ['admin', 'analytics', DAYS], queryFn: () => admin.analytics(DAYS) });
  const agentLabel = (agent: string) => {
    const key = `agents.${agent}` as MessageKey;
    const label = t(key);
    return label === key ? agent : label;
  };

  return (
    <AdminLayout>
      <section className={s.hero}>
        <div className={s.greeting}><div className={s.heroText}>
          <h1>{t('screens.greeting', { name: user?.nombre ?? '' })}<img className={s.heroAccent} src={flourish} alt="" /></h1>
          <p>{user?.schoolName ? `${user.schoolName} · ${t('home.admin.period', { days: DAYS })}` : t('screens.admin.subtitle')}</p>
        </div></div>
        <DashboardHeroBackdrop />
      </section>
      <div className={s.content}>
        <div className={s.primary}>
          {analytics.isPending ? (
            <div className={a.panelGrid} role="status" aria-label={t('ui.loading')}><Skeleton height={260} /><Skeleton height={260} /></div>
          ) : analytics.isError ? (
            <Card className={s.state} role="alert"><p>{t('home.loadError')}</p><Button variant="secondary" onClick={() => { void analytics.refetch(); }}>{t('ui.retry')}</Button></Card>
          ) : (
            <>
              <SetupChecklist activeUsers={analytics.data.totals.active_users} />
              <div className={a.panelGrid}>
                <Bars
                  id="admin-groups"
                  title={t('screens.admin.activeClasses')}
                  caption={t('home.admin.topGroupsCaption')}
                  empty={t('home.admin.groupsEmpty')}
                  rows={analytics.data.topGroups.map((g) => ({
                    key: `${g.grade}-${g.group_name}`,
                    label: t('home.admin.gradeGroup', { grade: t(gradeKey(g.grade)), group: g.group_name }),
                    value: g.prompts,
                    note: `${t('home.admin.activeStudents')}: ${formatNumber(g.active_students, locale)}`,
                  }))}
                />
                <Bars id="admin-agents" title={t('screens.admin.agentUse')} empty={t('home.admin.byAgentEmpty')} rows={analytics.data.byAgent.map((row) => ({ key: row.agent, label: agentLabel(row.agent), value: row.count }))} />
              </div>
              <Bars
                id="admin-grades"
                title={t('screens.admin.byGrade')}
                empty={t('home.admin.groupsEmpty')}
                rows={analytics.data.byGrade.map((g) => ({ key: String(g.grade), label: t(gradeKey(g.grade)), value: g.prompts, note: `${t('home.admin.activeStudents')}: ${formatNumber(g.active_students, locale)}` }))}
              />
            </>
          )}
        </div>
        <aside className={s.side}>
          <Link to="/admin/clases" className={a.cta}>{t('screens.admin.assignCta')}</Link>
          {analytics.isSuccess && (
            <Card className={a.tilesCard}>
              <ul className={a.tiles}>
                {[
                  { value: analytics.data.totals.total_students, label: t('home.admin.students') },
                  { value: analytics.data.totals.total_teachers, label: t('home.admin.teachers') },
                  { value: analytics.data.totals.active_users, label: t('screens.admin.activeUsers') },
                  { value: analytics.data.totals.total_prompts, label: t('screens.admin.prompts') },
                ].map((tile, i) => (
                  <li key={tile.label} className={a.tile} data-tone={i}>
                    <span className={a.tileDot} aria-hidden />
                    <span className={a.tileValue}>{formatNumber(tile.value, locale)}</span>
                    <span className={a.tileLabel}>{tile.label}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </aside>
      </div>
    </AdminLayout>
  );
}
