import { useId, useState } from 'react';
import { useI18n } from '@/i18n';
import { Button } from './Button';
import styles from './ColumnChart.module.css';
import { Table } from './Table';

export interface ColumnDatum {
  key: string;
  label: string;
  value: number;
}

function niceMax(max: number) {
  if (max <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * pow >= max / 4) ?? 10;
  return Math.ceil(max / (step * pow)) * step * pow;
}

/**
 * Single-series column chart: thin columns (≤24px, 4px rounded caps), hairline grid,
 * the peak labelled, per-column hover/focus tooltip, and a table view so no value is
 * gated behind hovering.
 */
export function ColumnChart({
  data,
  label,
  formatValue = (v) => String(v),
  height = 180,
}: {
  data: ColumnDatum[];
  label: string;
  formatValue?: (v: number) => string;
  height?: number;
}) {
  const { t } = useI18n();
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);

  const slot = 40;
  const barW = Math.min(24, slot - 8);
  const top = 20;
  const bottom = 28;
  const left = 40;
  const width = left + data.length * slot;
  const plotH = height - top - bottom;
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const ticks = [0, max / 2, max];
  const peak = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0);
  const labelEvery = Math.ceil(data.length / 10);
  const y = (v: number) => top + plotH - (v / max) * plotH;

  const columnPath = (x: number, v: number) => {
    const h = Math.max(0, (v / max) * plotH);
    const r = Math.min(4, h, barW / 2);
    const x0 = x - barW / 2;
    const yTop = top + plotH - h;
    const base = top + plotH;
    if (h === 0) return '';
    return `M${x0},${base} V${yTop + r} Q${x0},${yTop} ${x0 + r},${yTop} H${x0 + barW - r} Q${x0 + barW},${yTop} ${x0 + barW},${yTop + r} V${base} Z`;
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.toolbar}>
        <Button variant="ghost" size="sm" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
          {asTable ? t('chart.showChart') : t('chart.showTable')}
        </Button>
      </div>
      {asTable ? (
        <Table
          caption={label}
          rows={data}
          rowKey={(d) => d.key}
          emptyText="—"
          columns={[
            { key: 'label', header: t('chart.category'), render: (d) => d.label },
            { key: 'value', header: t('chart.value'), numeric: true, render: (d) => formatValue(d.value) },
          ]}
        />
      ) : (
        <div className={styles.scroll}>
          <svg
            className={styles.svg}
            viewBox={`0 0 ${width} ${height}`}
            width={width}
            height={height}
            role="group"
            aria-labelledby={`${id}-title`}
            onPointerLeave={() => setActive(null)}
          >
            <title id={`${id}-title`}>{label}</title>
            {ticks.map((v) => (
              <g key={v}>
                <line x1={left} x2={width} y1={y(v)} y2={y(v)} className={styles.grid} />
                <text x={left - 6} y={y(v)} className={styles.tick} textAnchor="end" dominantBaseline="middle">
                  {formatValue(v)}
                </text>
              </g>
            ))}
            <g role="list">
            {data.map((d, i) => {
              const x = left + i * slot + slot / 2;
              return (
                <g
                  key={d.key}
                  tabIndex={0}
                  role="listitem"
                  aria-label={`${d.label}: ${formatValue(d.value)}`}
                  className={styles.column}
                  onPointerEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                >
                  {/* Hit target: the whole slot, not just the painted column. */}
                  <rect x={x - slot / 2} y={top} width={slot} height={plotH} className={styles.hit} />
                  <path d={columnPath(x, d.value)} className={active === i ? `${styles.bar} ${styles.barActive}` : styles.bar} />
                  {i === peak && d.value > 0 && (
                    <text x={x} y={y(d.value) - 6} className={styles.value} textAnchor="middle">
                      {formatValue(d.value)}
                    </text>
                  )}
                  {i % labelEvery === 0 && (
                    <text x={x} y={height - 8} className={styles.tick} textAnchor="middle">
                      {d.label}
                    </text>
                  )}
                </g>
              );
            })}
            </g>
          </svg>
          {active !== null && data[active] && (
            <div className={styles.tooltip} style={{ left: left + active * slot + slot / 2 }} role="status">
              <strong>{formatValue(data[active].value)}</strong>
              <span>{data[active].label}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
