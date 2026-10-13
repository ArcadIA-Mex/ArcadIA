import { Link, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, Download, Send, Sparkles, Upload } from 'lucide-react';
import { messageForError, teacher } from '@/api';
import type { ReviewSubmission } from '@/api/proposed';
import { review } from '@/api/proposed';
import { formatDate, formatDateTime, gradeKey, useI18n } from '@/i18n';
import { downloadText } from '@/lib/download';
import type { Column } from '@/ui';
import { Badge, BackLink, Button, buttonClass, EmptyState, Muted, PageHeader, QueryState, Row, Split, Stack, Table, useConfirm, useToast } from '@/ui';
import { RubricCard } from './RubricCard';
import { STATUS_TONE } from './reviewStatus';
import styles from './review.module.css';
import { SubmissionPanel } from './SubmissionPanel';

/** US-03 review center: every AI grade is a draft until the teacher approves and releases it. */
export function ReviewPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('entrega');
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const data = useQuery({ queryKey: ['review', id], queryFn: () => review.assignment(id) });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['review', id] });
    void qc.invalidateQueries({ queryKey: ['teacher', 'assignments'] });
  };

  const aiGrade = useMutation({
    mutationFn: () => teacher.aiGradeAssignment(id, data.data?.assignment.rubric ?? ''),
    onSuccess: (r) => {
      toast.show(r.graded ? t('review.aiGraded', { n: r.graded }) : t('review.aiNothing'), r.graded ? 'success' : 'info');
      refresh();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const approveAll = useMutation({
    mutationFn: () => review.approveDrafts(id),
    onSuccess: (r) => {
      toast.success(t('review.approvedAll', { n: r.approved }));
      refresh();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const releaseAll = useMutation({
    mutationFn: () => review.releaseApproved(id),
    onSuccess: (r) => {
      toast.success(t('review.releasedAll', { n: r.released }));
      refresh();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const csv = useMutation({
    mutationFn: () => teacher.assignmentCsv(id),
    onSuccess: (r) => downloadText(r.filename, r.csv),
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const select = (subId: string | null) =>
    setParams(
      (p) => {
        if (subId) p.set('entrega', subId);
        else p.delete('entrega');
        return p;
      },
      { replace: true },
    );

  return (
    <Stack>
      <BackLink to="/docente/tareas">{t('review.back')}</BackLink>
      <QueryState query={data}>
        {(d) => {
          const subs = d.submissions;
          const counts = {
            ungraded: subs.filter((s) => s.review.status === 'ungraded').length,
            draft: subs.filter((s) => s.review.status === 'draft').length,
            approved: subs.filter((s) => s.review.status === 'approved').length,
            released: subs.filter((s) => s.review.status === 'released').length,
          };
          const selected = subs.find((s) => s.id === selectedId) ?? null;
          const a = d.assignment;

          async function onReleaseAll() {
            const ok = await confirm({
              title: t('review.releaseAllTitle', { n: counts.approved }),
              message: t('review.releaseAllBody'),
              confirmLabel: t('review.releaseAll'),
            });
            if (ok) releaseAll.mutate();
          }

          const final = (s: ReviewSubmission) =>
            s.review.status === 'approved' || s.review.status === 'released'
              ? (s.review.score ?? 0) + s.review.bonus_points
              : null;

          const columns: Column<ReviewSubmission>[] = [
            {
              key: 'student',
              header: t('review.colStudent'),
              render: (s) => (
                <button type="button" className={styles.linkButton} onClick={() => select(s.id)} aria-label={`${t('review.open')} ${s.nombre} ${s.apellido}`}>
                  {s.nombre} {s.apellido}
                </button>
              ),
            },
            { key: 'status', header: t('review.colStatus'), render: (s) => <Badge tone={STATUS_TONE[s.review.status]}>{t(`reviewStatus.${s.review.status}`)}</Badge> },
            { key: 'ai', header: t('review.colAi'), numeric: true, render: (s) => s.review.original_ai_score ?? '—' },
            { key: 'final', header: t('review.colFinal'), numeric: true, render: (s) => final(s) ?? '—' },
            { key: 'submitted', header: t('review.colSubmitted'), render: (s) => formatDateTime(s.submitted_at, locale) },
          ];

          return (
            <>
              <PageHeader
                overline={`${t(gradeKey(a.grade))} · ${a.group_name} · ${a.subject}`}
                title={a.title}
                subtitle={
                  <>
                    {a.due_at ? t('review.dueLabel', { date: formatDate(a.due_at, locale) }) : null}
                    {a.due_at ? ' · ' : null}
                    {t('review.summary', { submitted: subs.length, total: a.class_size, released: counts.released })}
                  </>
                }
                actions={
                  <Row gap={2}>
                    <Button variant="secondary" icon={<Sparkles size={16} />} onClick={() => aiGrade.mutate()} loading={aiGrade.isPending} disabled={!counts.ungraded}>
                      {aiGrade.isPending ? t('review.aiGrading') : t('review.aiGrade')}
                    </Button>
                    <Button variant="secondary" icon={<CheckCheck size={16} />} onClick={() => approveAll.mutate()} loading={approveAll.isPending} disabled={!counts.draft}>
                      {t('review.approveAll')}
                    </Button>
                    <Button icon={<Send size={16} />} onClick={onReleaseAll} loading={releaseAll.isPending} disabled={!counts.approved}>
                      {t('review.releaseAll')}
                    </Button>
                    <Link to={`/docente/tareas/${a.id}/lote`} className={buttonClass('secondary')}>
                      <Upload size={16} aria-hidden /> {t('batch.open')}
                    </Link>
                    <Button variant="ghost" icon={<Download size={16} />} onClick={() => csv.mutate()} loading={csv.isPending}>
                      {t('review.csv')}
                    </Button>
                  </Row>
                }
              />
              <RubricCard assignmentId={a.id} rubric={d.rubric} maxScore={a.max_score} />
              {subs.length === 0 ? (
                <EmptyState title={t('review.empty')} text={t('review.emptyText')} />
              ) : (
                <Split>
                  <Stack gap={3}>
                    <Table caption={t('review.caption')} columns={columns} rows={subs} rowKey={(s) => s.id} emptyText="" />
                    <Muted>{t('review.draftsNever')}</Muted>
                  </Stack>
                  {selected ? (
                    <SubmissionPanel
                      key={`${selected.id}:${selected.review.status}:${selected.review.score}:${selected.review.bonus_points}:${selected.review.feedback}`}
                      data={d}
                      submission={selected}
                      onClose={() => select(null)}
                    />
                  ) : (
                    <span />
                  )}
                </Split>
              )}
            </>
          );
        }}
      </QueryState>
    </Stack>
  );
}
