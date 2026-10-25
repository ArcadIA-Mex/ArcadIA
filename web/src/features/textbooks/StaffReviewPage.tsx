import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { messageForError } from '@/api';
import type { TextbookRequest } from '@/api/proposed';
import { textbooks } from '@/api/proposed';
import { useI18n } from '@/i18n';
import { Button, Dialog, EmptyState, QueryState, Row, Stack, TextArea, useToast } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import { RequestCard } from './TextbooksPage';

/** Internal queue for ArcadIA staff: approve (starts ingestion) or reject with a reason. */
export function StaffReviewPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const queue = useQuery({ queryKey: ['staff', 'textbook-requests'], queryFn: () => textbooks.staffQueue() });
  const [rejecting, setRejecting] = useState<TextbookRequest | null>(null);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['staff', 'textbook-requests'] });
    void qc.invalidateQueries({ queryKey: ['admin', 'textbook-requests'] });
  };

  const approve = useMutation({
    mutationFn: (id: string) => textbooks.approve(id),
    onSuccess: () => {
      toast.success(t('books.approved'));
      refresh();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  return (
    <TeacherFrame surface title={t('books.staffTitle')} subtitle={t('books.staffSubtitle')}>
      <QueryState query={queue}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState title={t('books.staffEmpty')} />
          ) : (
            <Stack gap={4}>
              {rows.map((r) => (
                <RequestCard
                  key={r.id}
                  r={r}
                  onChange={refresh}
                  actions={
                    r.status === 'requested' && (
                      <Row gap={2}>
                        <Button
                          onClick={() => approve.mutate(r.id)}
                          loading={approve.isPending && approve.variables === r.id}
                          aria-label={`${t('books.approve')}: ${r.title}`}
                        >
                          {t('books.approve')}
                        </Button>
                        <Button variant="danger" onClick={() => setRejecting(r)} aria-label={`${t('books.reject')}: ${r.title}`}>
                          {t('books.reject')}
                        </Button>
                      </Row>
                    )
                  }
                />
              ))}
            </Stack>
          )
        }
      </QueryState>
      {rejecting && <RejectDialog request={rejecting} onClose={() => setRejecting(null)} onDone={refresh} />}
    </TeacherFrame>
  );
}

function RejectDialog({ request, onClose, onDone }: { request: TextbookRequest; onClose: () => void; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const reject = useMutation({
    mutationFn: () => textbooks.reject(request.id, reason.trim()),
    onSuccess: () => {
      toast.success(t('books.rejectedToast'));
      onDone();
      onClose();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('books.rejectTitle', { title: request.title })}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button variant="danger" onClick={() => (reason.trim() ? reject.mutate() : setError(t('books.reasonRequired')))} loading={reject.isPending}>
            {t('books.reject')}
          </Button>
        </>
      }
    >
      <TextArea label={t('books.reason')} rows={3} value={reason} error={error} onChange={(e) => setReason(e.target.value)} />
    </Dialog>
  );
}
