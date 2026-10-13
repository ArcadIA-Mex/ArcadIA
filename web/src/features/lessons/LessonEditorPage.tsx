import { useState } from 'react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileDown, RefreshCw } from 'lucide-react';
import { messageForError } from '@/api';
import type { LessonPlan } from '@/api/proposed';
import { lessons } from '@/api/proposed';
import { gradeKey, useI18n } from '@/i18n';
import { BackLink, Badge, Button, Muted, PageHeader, QueryState, Row, Stack, TextArea, useToast } from '@/ui';
import { exportLessonDocx } from './lessonDocx';
import styles from './lessons.module.css';

export function LessonEditorPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const plan = useQuery({ queryKey: ['teacher', 'lesson', id], queryFn: () => lessons.get(id) });
  return (
    <Stack>
      <BackLink to="/docente/lecciones">{t('lessons.back')}</BackLink>
      <QueryState query={plan}>{(p) => <Editor key={p.id} initial={p} />}</QueryState>
    </Stack>
  );
}

type Target = { section: number; line: number } | { part: 'objective' | 'script' | 'checks'; line: number };

function Editor({ initial }: { initial: LessonPlan }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [plan, setPlan] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const total = plan.sections.reduce((s, x) => s + x.minutes, 0);

  const save = useMutation({
    mutationFn: () => lessons.save(plan),
    onSuccess: () => {
      toast.success(t('lessons.saved'));
      void qc.invalidateQueries({ queryKey: ['teacher', 'lessons'] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  async function regenerate(target: Target) {
    const key = JSON.stringify(target);
    setBusy(key);
    try {
      const { text } = await lessons.regenerateLine(plan.id, target);
      setPlan((p) => {
        if ('section' in target) {
          return { ...p, sections: p.sections.map((s, i) => (i === target.section ? { ...s, lines: s.lines.map((l, j) => (j === target.line ? text : l)) } : s)) };
        }
        if (target.part === 'objective') return { ...p, objective: text };
        return { ...p, [target.part]: p[target.part].map((l, j) => (j === target.line ? text : l)) };
      });
      toast.success(t('lessons.regenerated'));
    } catch (err) {
      toast.error(messageForError(err, t('errors.generic')));
    } finally {
      setBusy(null);
    }
  }

  const regen = (target: Target, label: string) => (
    <Button variant="ghost" size="sm" onClick={() => regenerate(target)} loading={busy === JSON.stringify(target)} aria-label={`${t('lessons.regenerate')}: ${label}`}>
      <RefreshCw size={14} />
    </Button>
  );

  const listEditor = (part: 'script' | 'checks', title: string) => (
    <section className={styles.section}>
      <h2>{title}</h2>
      <ol className={styles.lines}>
        {plan[part].map((l, i) => (
          <li key={i} className={styles.line}>
            <TextArea
              label={`${title}, ${i + 1}`}
              hideLabel
              rows={2}
              value={l}
              onChange={(e) => setPlan((p) => ({ ...p, [part]: p[part].map((x, j) => (j === i ? e.target.value : x)) }))}
            />
            {regen({ part, line: i }, `${title} ${i + 1}`)}
          </li>
        ))}
      </ol>
    </section>
  );

  return (
    <>
      <PageHeader
        overline={`${t(gradeKey(plan.grade))} · ${plan.subject}`}
        title={plan.unit_name}
        subtitle={t('lessons.sections', { n: plan.minutes })}
        actions={
          <Row gap={2}>
            <Button
              variant="secondary"
              icon={<FileDown size={16} />}
              onClick={() =>
                exportLessonDocx(plan, {
                  objective: t('lessons.objective'),
                  sequence: t('lessons.sections', { n: plan.minutes }),
                  script: t('lessons.script'),
                  checks: t('lessons.checks'),
                  minutes: (n) => t('lessons.sectionMinutes', { n }),
                  source: (book, page) => t('lessons.sources', { book, page }),
                }).catch((err: unknown) => toast.error(messageForError(err, t('errors.generic'))))
              }
            >
              {t('lessons.docx')}
            </Button>
            <Button onClick={() => save.mutate()} loading={save.isPending}>
              {t('lessons.save')}
            </Button>
          </Row>
        }
      />
      <article className={styles.sheet}>
        <section className={styles.section}>
          <h2>{t('lessons.objective')}</h2>
          <div className={styles.line}>
            <TextArea label={t('lessons.objective')} hideLabel rows={2} value={plan.objective} onChange={(e) => setPlan((p) => ({ ...p, objective: e.target.value }))} />
            {regen({ part: 'objective', line: 0 }, t('lessons.objective'))}
          </div>
        </section>
        {plan.sections.map((s, si) => (
          <section key={si} className={styles.section}>
            <div className={styles.sectionHead}>
              <h2>{s.title}</h2>
              <Badge tone="info">{t('lessons.sectionMinutes', { n: s.minutes })}</Badge>
            </div>
            <ol className={styles.lines}>
              {s.lines.map((l, li) => (
                <li key={li} className={styles.line}>
                  <TextArea
                    label={t('lessons.lineLabel', { section: s.title, n: li + 1 })}
                    hideLabel
                    rows={2}
                    value={l}
                    onChange={(e) =>
                      setPlan((p) => ({ ...p, sections: p.sections.map((x, i) => (i === si ? { ...x, lines: x.lines.map((y, j) => (j === li ? e.target.value : y)) } : x)) }))
                    }
                  />
                  {regen({ section: si, line: li }, t('lessons.lineLabel', { section: s.title, n: li + 1 }))}
                </li>
              ))}
            </ol>
            {s.sources.map((src, k) => (
              <p key={k} className={styles.source}>
                {t('lessons.sources', { book: src.libro, page: src.pagina ?? '—' })}
                {src.seccion ? ` · ${src.seccion}` : ''}
              </p>
            ))}
          </section>
        ))}
        {listEditor('script', t('lessons.script'))}
        {listEditor('checks', t('lessons.checks'))}
        <Muted>{t('lessons.minutesTotal', { total, minutes: plan.minutes })}</Muted>
      </article>
    </>
  );
}
