import { useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { messageForError, student } from '@/api';
import type { StudyItem } from '@/api';
import { useI18n } from '@/i18n';
import { BackLink, Button, PageHeader, QueryState, useConfirm, useToast } from '@/ui';
import { studySize } from '@shared/study/studyContract';
import { FlashcardFlipper } from './FlashcardFlipper';
import { PracticeQuizPlayer } from './PracticeQuizPlayer';
import { StudyPlanChecklist } from './StudyPlanChecklist';
import { sizeLabel } from './studyFormat';
import s from './study.module.css';

/** `/estudiante/estudio/:id`: one study item, played or checked off by its kind. */
export function StudyItemPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const item = useQuery({ queryKey: ['student', 'study', id], queryFn: () => student.studyItem(id) });

  return (
    <div className={s.detail}>
      <QueryState query={item}>
        {(value) => (
          <>
            <BackLink to="/estudiante/estudio" current={value.title}>{t('study.back')}</BackLink>
            <StudyItemView item={value} />
          </>
        )}
      </QueryState>
    </div>
  );
}

function StudyItemView({ item }: { item: StudyItem }) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const remove = useMutation({
    mutationFn: () => student.deleteStudyItem(item.id),
    onSuccess: () => {
      qc.removeQueries({ queryKey: ['student', 'study', item.id] });
      void qc.invalidateQueries({ queryKey: ['student', 'study'], exact: true });
      toast.success(t('study.deleted'));
      navigate('/estudiante/estudio');
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'), locale)),
  });

  async function onDelete() {
    const ok = await confirm({ title: t('study.deleteTitle', { title: item.title }), message: t('study.deleteBody'), confirmLabel: t('study.delete'), destructive: true });
    if (ok) remove.mutate();
  }

  return (
    <>
      <PageHeader
        overline={`${t(`study.kinds.${item.kind}`)} · ${item.subject}`}
        title={item.title}
        subtitle={sizeLabel(t, item.kind, studySize(item.kind, item.content))}
        actions={<Button variant="secondary" size="sm" icon={<Trash2 size={15} />} onClick={onDelete} loading={remove.isPending}>{t('study.delete')}</Button>}
      />
      {item.kind === 'practice_quiz' && <PracticeQuizPlayer item={item} />}
      {item.kind === 'flashcards' && <FlashcardFlipper item={item} />}
      {item.kind === 'study_plan' && <StudyPlanChecklist item={item} />}
    </>
  );
}
