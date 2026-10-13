import { ArrowRight, BarChart3, BookOpen, MapPin, ShieldCheck } from 'lucide-react';
import hero from '@/assets/brand/hero.jpg';
import mascotPrepa from '@/assets/brand/mascot-preparatoria.png';
import mascotSecundaria from '@/assets/brand/mascot-secundaria.png';
import { AgentIcon } from '@/features/agents/AgentIcon';
import { AGENT_KEYS, AGENT_TINT } from '@/features/agents/catalog';
import { useI18n } from '@/i18n';
import type { Tint } from '@/ui';
import { IconBox } from '@/ui';
import styles from './site.module.css';
import { SiteLayout } from './SiteLayout';

const PROP_TINT: Record<'sep' | 'safe' | 'mexico', string> = {
  sep: 'var(--color-tint-sage)',
  safe: 'var(--color-tint-lavender)',
  mexico: 'rgba(253, 125, 118, 0.14)',
};

/** Public homepage (Figma 145:4). Server-rendered on the Cloudflare Worker; no private data. */
export function HomePage() {
  const { t } = useI18n();
  const stats: Array<{ key: 'students' | 'schools' | 'tools' | 'aligned'; tint: Tint }> = [
    { key: 'students', tint: 'sage' },
    { key: 'schools', tint: 'lavender' },
    { key: 'tools', tint: 'yellow' },
    { key: 'aligned', tint: 'coral' },
  ];

  return (
    <SiteLayout>
      <section className={styles.hero}>
        <div className={styles.heroText}>
          <h1 className={styles.headline}>
            <span>{t('site.hero.line1')}</span> <span>{t('site.hero.line2')}</span>{' '}
            <span className={styles.green}>{t('site.hero.line3')}</span> <span className={styles.green}>{t('site.hero.line4')}</span>
          </h1>
          <a href="/contacto" className={`${styles.pill} ${styles.pillSolid} ${styles.heroCta}`}>
            {t('site.hero.cta')}
          </a>
          <p className={styles.heroBody}>{t('site.hero.body')}</p>
          <ul className={styles.props}>
            <li>
              <span className={styles.propIcon} style={{ background: PROP_TINT.sep }}>
                <BookOpen size={16} aria-hidden />
              </span>
              {t('site.hero.sep')}
            </li>
            <li>
              <span className={styles.propIcon} style={{ background: PROP_TINT.safe }}>
                <ShieldCheck size={16} aria-hidden />
              </span>
              {t('site.hero.safe')}
            </li>
            <li>
              <span className={styles.propIcon} style={{ background: PROP_TINT.mexico }}>
                <MapPin size={16} aria-hidden />
              </span>
              {t('site.hero.mexico')}
            </li>
          </ul>
        </div>
        <img className={styles.heroImage} src={hero} alt={t('site.hero.imageAlt')} width={560} height={440} fetchPriority="high" />
      </section>

      <section className={styles.levels} aria-labelledby="niveles">
        <div className={styles.center}>
          <p className={styles.overline}>{t('site.levels.overline')}</p>
          <h2 id="niveles" className={styles.displayTitle}>
            {t('site.levels.title')}
          </h2>
          <p className={styles.lead}>{t('site.levels.body')}</p>
        </div>
        <div className={styles.levelCards}>
          {(['secundaria', 'preparatoria'] as const).map((level) => (
            <article key={level} className={styles.levelCard}>
              <img className={styles.mascot} src={level === 'secundaria' ? mascotSecundaria : mascotPrepa} alt="" width={level === 'secundaria' ? 416 : 211} height={level === 'secundaria' ? 215 : 211} loading="lazy" />
              <h3 className={styles.levelName}>{t(`site.levels.${level}`)}</h3>
              <span className={styles.gradesPill}>{t(`site.levels.${level}Grades`)}</span>
              <p className={styles.levelBody}>{t(`site.levels.${level}Body`)}</p>
              <a href={`/${level}`} className={`${styles.pill} ${styles.pillSolid} ${styles.levelCta}`}>
                {t(`site.levels.${level}Cta`)} <ArrowRight size={14} aria-hidden />
              </a>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.tools} aria-labelledby="herramientas">
        <div>
          <p className={styles.overline} style={{ color: 'var(--color-coral-text)' }}>
            {t('site.tools.overline')}
          </p>
          <h2 id="herramientas" className={styles.sectionTitle}>
            {t('site.tools.title')}
          </h2>
        </div>
        <ul className={styles.toolGrid}>
          {AGENT_KEYS.map((a) => (
            <li key={a} className={styles.tool}>
              <IconBox tint={AGENT_TINT[a]} large>
                <AgentIcon agent={a} size={24} />
              </IconBox>
              <span className={styles.toolName}>{t(`agents.${a}`)}</span>
              <span className={styles.toolDesc}>{t(`site.tools.${a}`)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.stats}>
        {stats.map((s) => (
          <div key={s.key} className={styles.stat}>
            <IconBox tint={s.tint}>
              <BarChart3 size={20} />
            </IconBox>
            <div>
              <p className={styles.statNumber}>{t(`site.stats.${s.key}`)}</p>
              <p className={styles.statLabel}>{t(`site.stats.${s.key}Label`)}</p>
              <p className={styles.statBody}>{t(`site.stats.${s.key}Body`)}</p>
            </div>
          </div>
        ))}
      </section>
    </SiteLayout>
  );
}
