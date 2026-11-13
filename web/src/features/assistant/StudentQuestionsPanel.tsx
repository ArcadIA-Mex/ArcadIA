import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { teacher } from '@/api';
import { useI18n } from '@/i18n';
import s from './teacherAssistant.module.css';

/** What the class's students asked their own assistant lately, grouped by question. */
export function StudentQuestionsPanel({ classId }: { classId: string }) {
  const { t } = useI18n();
  const monitoring = useQuery({ queryKey: ['teacher', 'monitor', 'assistant', classId], queryFn: () => teacher.monitor({ classId, limit: 100 }), refetchInterval: 30_000 });
  const common = useMemo(() => {
    const groups = new Map<string, { prompt: string; count: number }>();
    for (const row of monitoring.data ?? []) {
      const key = row.prompt.toLocaleLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
      if (!key) continue;
      const group = groups.get(key);
      if (group) group.count++;
      else groups.set(key, { prompt: row.prompt, count: 1 });
    }
    return [...groups.values()].sort((a, b) => b.count - a.count).slice(0, 3);
  }, [monitoring.data]);
  return <details className={s.monitoring}>
    <summary>{t('assistant.monitor.title')}<span>{monitoring.data?.length ?? 0}</span></summary>
    {monitoring.isPending ? <p>{t('assistant.monitor.loading')}</p>
      : monitoring.error ? <p role="alert">{t('assistant.monitor.failed')}</p>
      : !monitoring.data.length ? <p>{t('assistant.monitor.empty')}</p>
      : <div className={s.monitoringGrid}>
        <section><h2>{t('assistant.monitor.common')}</h2><ol>{common.map(item => <li key={item.prompt}><span>{item.prompt}</span><strong>{item.count}×</strong></li>)}</ol></section>
        <section><h2>{t('assistant.monitor.recent')}</h2><ul>{monitoring.data.slice(0, 5).map(row => <li key={row.id}><span>{row.prompt}</span><small>{row.nombre} {row.apellido}</small></li>)}</ul></section>
      </div>}
  </details>;
}
