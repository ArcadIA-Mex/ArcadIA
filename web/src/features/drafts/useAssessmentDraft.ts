import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AssessmentDraft, DraftContent } from '@/api';
import { teacher } from '@/api';
import { isoDay } from '@/lib/time';
import { useFeatureView } from '@/features/usage/useFeatureView';

/**
 * Loads the draft named in `?draft=` for a creation wizard and saves edits back to it.
 * The assistant links here with drafts it created; Sean's unified creation flow can reuse it.
 */
export function useAssessmentDraft(draftId: string | null) {
  useFeatureView('draft_review', draftId ?? '', !!draftId);
  const queryClient = useQueryClient();
  const queryKey = ['teacher', 'draft', draftId];
  const query = useQuery({ queryKey, queryFn: () => teacher.draft(draftId!), enabled: !!draftId, staleTime: Infinity });
  const draft = query.data;
  const save = useMutation({
    mutationFn: ({ content, classId }: { content: DraftContent; classId?: string }) =>
      teacher.updateDraft(draftId!, { revision: draft!.revision, content, classId }),
    onSuccess: saved => {
      queryClient.setQueryData(queryKey, saved);
      void queryClient.invalidateQueries({ queryKey: ['teacher', 'drafts'] });
    },
  });
  return { draftId, query, draft, save, editable: draft?.status === 'draft' };
}

/**
 * Runs `apply` once per loaded draft, during render (React's pattern for state derived
 * from props), so the wizard fills its own state without an effect.
 */
export function usePrefillOnce(draft: AssessmentDraft | undefined, ready: boolean, apply: (draft: AssessmentDraft) => void) {
  const [appliedId, setAppliedId] = useState<string | null>(null);
  if (draft && ready && appliedId !== draft.id) {
    setAppliedId(draft.id);
    apply(draft);
  }
}

/** A draft's Unix-seconds due date as the wizard's yyyy-mm-dd field. */
export function dueDay(dueAt: number | null): string {
  return dueAt ? isoDay(new Date(dueAt * 1000)) : '';
}

/** Where a published draft's assessment lives. */
export function publishedPath(published: NonNullable<AssessmentDraft['published']>): string {
  return published.kind === 'assignment'
    ? `/docente/tareas/${encodeURIComponent(published.id)}`
    : `/docente/quizzes/${encodeURIComponent(published.id)}`;
}
