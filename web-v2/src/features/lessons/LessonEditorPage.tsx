import type { ReactNode } from 'react';
import { useState } from 'react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileDown, Presentation, RefreshCw } from 'lucide-react';
import { messageForError } from '@/api';
import type { LessonBlock, LessonPlan } from '@/api/proposed';
import { lessons } from '@/api/proposed';
import { groundedOnly, isGrounded } from '@/features/grounding/grounding';
import { SourceList, UngroundedBlock } from '@/features/grounding/Sources';
import { gradeKey, useI18n } from '@/i18n';
import { Badge, Button, Muted, QueryState, Row, Tabs, TextArea, useToast } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import { exportLessonDocx, exportLessonPptx } from './lessonExport';
import styles from './lessons.module.css';

export function LessonEditorPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const plan = useQuery({ queryKey: ['teacher', 'lesson', id], queryFn: () => lessons.get(id) });
  if (!plan.data) return <TeacherFrame surface title={t('lessons.title')}
    back={{ to: '/docente/lecciones', label: t('lessons.back'), current: t('lessons.title') }}>
    <QueryState optionalService query={plan}>{() => null}</QueryState>
  </TeacherFrame>;
  return <Editor key={plan.data.id} initial={plan.data} />;
}

type LineTarget = { section: number; line: number } | { part: 'objective' | 'script' | 'checks'; line: number };
type BlockPart = 'sections' | 'reading';
type Format = 'plan' | 'reading' | 'script';

function Editor({ initial }: { initial: LessonPlan }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [plan, setPlan] = useState(initial);
  const [format, setFormat] = useState<Format>('plan');
  const [busy, setBusy] = useState<string | null>(null);
  const total = plan.sections.reduce((s, x) => s + x.minutes, 0);
  const hidden = plan.sections.length + plan.reading.length - groundedOnly(plan.sections).length - groundedOnly(plan.reading).length;

  const save = useMutation({
    mutationFn: () => lessons.save(plan),
    onSuccess: () => {
      toast.success(t('lessons.saved'));
      void qc.invalidateQueries({ queryKey: ['teacher', 'lessons'] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      toast.error(messageForError(err, t('errors.generic')));
    } finally {
      setBusy(null);
    }
  }

  const regenerateLine = (target: LineTarget) =>
    run(JSON.stringify(target), async () => {
      const { text } = await lessons.regenerateLine(plan.id, target);
      setPlan((p) => {
        if ('section' in target) {
          return { ...p, sections: p.sections.map((s, i) => (i === target.section ? { ...s, lines: s.lines.map((l, j) => (j === target.line ? text : l)) } : s)) };
        }
        if (target.part === 'objective') return { ...p, objective: text };
        return { ...p, [target.part]: p[target.part].map((l, j) => (j === target.line ? text : l)) };
      });
      toast.success(t('lessons.regenerated'));
    });

  const regenerateBlock = (part: BlockPart, index: number, title: string) =>
    run(`${part}:${index}`, async () => {
      const block = await lessons.regenerateBlock(plan.id, { part, index });
      setPlan((p) => ({ ...p, [part]: p[part].map((b, i) => (i === index ? { ...b, ...block } : b)) }));
      toast.success(t('lessons.blockRegenerated', { title }));
    });

  const labels = {
    objective: t('lessons.objective'),
    sequence: t('lessons.sections', { n: plan.minutes }),
    reading: t('lessons.reading'),
    script: t('lessons.script'),
    checks: t('lessons.checks'),
    minutes: (n: number) => t('lessons.sectionMinutes', { n }),
    source: (book: string, page: number | string) => t('grounding.page', { book, page }),
    subtitle: `${t(gradeKey(plan.grade))} · ${plan.subject}`,
  };

  const onExport = (fn: typeof exportLessonDocx) => fn(plan, labels).catch((err: unknown) => toast.error(messageForError(err, t('errors.generic'))));

  const regenLine = (target: LineTarget, label: string) => (
    <Button variant="ghost" size="sm" onClick={() => regenerateLine(target)} loading={busy === JSON.stringify(target)} aria-label={`${t('lessons.regenerate')}: ${label}`}>
      <RefreshCw size={14} />
    </Button>
  );

  const blockHead = (part: BlockPart, index: number, block: LessonBlock, extra?: ReactNode) => (
    <div className={styles.sectionHead}>
      <h2>{block.title}</h2>
      <Row gap={2}>
        {extra}
        <Button
          variant="ghost"
          size="sm"
          icon={<RefreshCw size={14} />}
          onClick={() => regenerateBlock(part, index, block.title)}
          loading={busy === `${part}:${index}`}
          aria-label={t('lessons.regenerateBlock', { title: block.title })}
        >
          {t('grounding.regenerate')}
        </Button>
      </Row>
    </div>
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
            {regenLine({ part, line: i }, `${title} ${i + 1}`)}
          </li>
        ))}
      </ol>
    </section>
  );

  return (
    <TeacherFrame surface
        back={{ to: '/docente/lecciones', label: t('lessons.back'), current: plan.unit_name }}
        title={plan.unit_name}
        subtitle={t('lessons.sections', { n: plan.minutes })}
        actions={
          <Row gap={2}>
            <Button variant="secondary" icon={<FileDown size={16} />} onClick={() => onExport(exportLessonDocx)}>
              {t('lessons.docx')}
            </Button>
            <Button variant="secondary" icon={<Presentation size={16} />} onClick={() => onExport(exportLessonPptx)}>
              {t('lessons.pptx')}
            </Button>
            <Button onClick={() => save.mutate()} loading={save.isPending}>
              {t('lessons.save')}
            </Button>
          </Row>
        }
      >
      <Muted>{labels.subtitle}</Muted>
      <Tabs
        label={t('lessons.formats')}
        value={format}
        onChange={setFormat}
        tabs={[
          { value: 'plan', label: t('lessons.formatPlan') },
          { value: 'reading', label: t('lessons.formatReading') },
          { value: 'script', label: t('lessons.formatScript') },
        ]}
      />
      {hidden > 0 && <Muted>{t('grounding.hiddenCount', { n: hidden })}</Muted>}
      <article className={styles.sheet}>
        {format === 'plan' && (
          <>
            <section className={styles.section}>
              <h2>{t('lessons.objective')}</h2>
              <div className={styles.line}>
                <TextArea label={t('lessons.objective')} hideLabel rows={2} value={plan.objective} onChange={(e) => setPlan((p) => ({ ...p, objective: e.target.value }))} />
                {regenLine({ part: 'objective', line: 0 }, t('lessons.objective'))}
              </div>
            </section>
            {plan.sections.map((s, si) =>
              isGrounded(s) ? (
                <section key={si} className={styles.section}>
                  {blockHead('sections', si, s, <Badge tone="info">{t('lessons.sectionMinutes', { n: s.minutes })}</Badge>)}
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
                        {regenLine({ section: si, line: li }, t('lessons.lineLabel', { section: s.title, n: li + 1 }))}
                      </li>
                    ))}
                  </ol>
                  <SourceList sources={s.sources} />
                </section>
              ) : (
                <UngroundedBlock key={si} label={s.title} onRegenerate={() => regenerateBlock('sections', si, s.title)} loading={busy === `sections:${si}`} />
              ),
            )}
            <Muted>{t('lessons.minutesTotal', { total, minutes: plan.minutes })}</Muted>
          </>
        )}

        {format === 'reading' && (
          <>
            <Muted>{t('lessons.readingIntro')}</Muted>
            {plan.reading.map((b, bi) =>
              isGrounded(b) ? (
                <section key={bi} className={styles.section}>
                  {blockHead('reading', bi, b)}
                  {b.lines.map((l, li) => (
                    <TextArea
                      key={li}
                      label={t('lessons.lineLabel', { section: b.title, n: li + 1 })}
                      hideLabel
                      rows={3}
                      value={l}
                      onChange={(e) =>
                        setPlan((p) => ({ ...p, reading: p.reading.map((x, i) => (i === bi ? { ...x, lines: x.lines.map((y, j) => (j === li ? e.target.value : y)) } : x)) }))
                      }
                    />
                  ))}
                  <SourceList sources={b.sources} />
                </section>
              ) : (
                <UngroundedBlock key={bi} label={b.title} onRegenerate={() => regenerateBlock('reading', bi, b.title)} loading={busy === `reading:${bi}`} />
              ),
            )}
          </>
        )}

        {format === 'script' && (
          <>
            {listEditor('script', t('lessons.script'))}
            {listEditor('checks', t('lessons.checks'))}
          </>
        )}
      </article>
    </TeacherFrame>
  );
}
