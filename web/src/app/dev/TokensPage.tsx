import styles from './Dev.module.css';

const COLORS = [
  'cream', 'sage', 'sand', 'surface', 'navy', 'text', 'text-muted', 'border', 'primary', 'primary-hover',
  'primary-strong', 'primary-tint', 'danger', 'danger-tint', 'warning', 'warning-tint',
  'tint-lavender', 'tint-coral', 'tint-yellow', 'tint-mint',
];
const TEXT = ['display', 'hero', 'section', 'stat', 'h2', 'h3', 'lead-lg', 'lead', 'body', 'button', 'label', 'overline'];
const RADII = ['sm', 'md', 'lg', 'xl', 'section', 'pill'];
const SHADOWS = ['sm', 'md', 'lg'];

/** Dev-only reference of every design token (issue #4). */
export function TokensPage() {
  return (
    <main className={styles.page}>
      <h1>Design tokens</h1>
      <section className={styles.section}>
        <h2>Colors</h2>
        <div className={styles.swatches}>
          {COLORS.map((c) => (
            <div key={c} className={styles.swatch}>
              <div className={styles.chip} style={{ background: `var(--color-${c})` }} />
              <p>--color-{c}</p>
            </div>
          ))}
        </div>
      </section>
      <section className={styles.section}>
        <h2>Type</h2>
        <div className={styles.type}>
          <p style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--text-hero)', fontWeight: 800 }}>Display · Más simple para enseñar</p>
          {TEXT.map((s) => (
            <p key={s} style={{ fontSize: `var(--text-${s})`, fontFamily: 'var(--font-heading)', fontWeight: 700 }}>
              --text-{s} · Sora
            </p>
          ))}
          <p>Body · Geist — ArcadIA es una plataforma educativa con IA diseñada para México.</p>
          <p className="tabular">Tabular 0123456789 · 1,234.50</p>
        </div>
      </section>
      <section className={styles.section}>
        <h2>Radii</h2>
        <div className={styles.row}>
          {RADII.map((r) => (
            <div key={r} className={styles.box} style={{ borderRadius: `var(--radius-${r})` }} title={`--radius-${r}`} />
          ))}
        </div>
      </section>
      <section className={styles.section}>
        <h2>Shadows</h2>
        <div className={styles.row}>
          {SHADOWS.map((s) => (
            <div key={s} className={styles.box} style={{ boxShadow: `var(--shadow-${s})`, borderRadius: 'var(--radius-lg)' }} title={`--shadow-${s}`} />
          ))}
        </div>
      </section>
    </main>
  );
}
