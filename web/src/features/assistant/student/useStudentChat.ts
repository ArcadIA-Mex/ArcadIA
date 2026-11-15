import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { StudentAssistantRequest, StudentAssistantTurn, StudentQuota } from '@shared/assistant/studentContract';
import { chats as chatsApi, student, type ChatSummary } from '@/api';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { buildTimeline, newClientMessageId, useAssistantTurns, type AssistantApi } from '../shared/useAssistantTurns';
import { useAllowExternal } from '../shared/useAllowExternal';

interface Options {
  /** Names the chat, so the panel finds it again on any device: `textbook:<sectionId>`, a unit's key… */
  contextKey: string;
  subject?: string;
  /** A textbook section of the student's class, sent as the chat's section. */
  sectionId?: string;
}

/**
 * A student assistant conversation tied to one place in the app, for the textbook and unit
 * panels. It runs on the same endpoint, turns and cards as the assistant page; the chat is
 * found again by its context key, so the history follows the account.
 */
export function useStudentChat({ contextKey, subject: wantedSubject, sectionId }: Options) {
  const { user } = useAuth();
  const { locale } = useI18n();
  const qc = useQueryClient();
  const [allowExternal, setAllowExternal] = useAllowExternal(user?.id);
  // Only a subject the student takes goes with a message; the server would refuse any other.
  const schedule = useQuery({ queryKey: ['student', 'schedule'], queryFn: () => student.schedule() });
  const subject = (Array.isArray(schedule.data) ? schedule.data : []).some(row => row.subject === wantedSubject) ? wantedSubject : undefined;
  const contextQueryKey = useMemo(() => ['account-chat-context', user?.id, contextKey], [user?.id, contextKey]);
  const saved = useQuery({ queryKey: contextQueryKey, queryFn: () => chatsApi.byContext(contextKey), refetchOnWindowFocus: false, staleTime: 10_000 });
  // "Nueva conversación" starts over without the saved chat until the next answer saves the new one.
  const [fresh, setFresh] = useState<{ id: string } | null>(null);
  const [firstId] = useState(newClientMessageId);
  const savedId = saved.data?.id;
  const chatId = fresh?.id ?? savedId ?? firstId;
  const persisted = !fresh && !!savedId;
  const thread = useQuery({
    queryKey: ['account-chat', user?.id, chatId], queryFn: () => chatsApi.get(chatId),
    enabled: persisted, refetchOnWindowFocus: false, staleTime: 10_000,
  });

  const limits = useQuery({ queryKey: ['student', 'limits'], queryFn: () => student.limits() });
  const [quota, setQuota] = useState<StudentQuota | null>(null);
  const used = quota?.used ?? limits.data?.promptsUsedToday;
  const limit = quota?.limit ?? limits.data?.dailyLimit;
  const atLimit = used !== undefined && limit !== undefined && used >= limit;

  const api = useMemo<AssistantApi<StudentAssistantTurn, StudentAssistantRequest>>(() => {
    const track = <T extends { quota: StudentQuota }>(response: T) => { setQuota(response.quota); return response; };
    return {
      send: body => student.assistant(body).then(track),
      turn: id => student.assistantTurn(id).then(track),
      turns: student.assistantTurns,
      retry: id => student.retryAssistantTurn(id).then(track),
    };
  }, []);

  const onTurn = useCallback((turn: StudentAssistantTurn, sentChatId: string) => {
    // The server saved the chat under this key: from now on it is the panel's chat.
    qc.setQueryData<ChatSummary | null>(contextQueryKey, current => current?.id === sentChatId ? current
      : { id: sentChatId, title: turn.message.slice(0, 70), agent: 'explica', subject: subject ?? '', contextKey, ...(sectionId ? { sectionId } : {}) });
    setFresh(null);
    void qc.invalidateQueries({ queryKey: ['account-chat', user?.id, sentChatId] });
    void qc.invalidateQueries({ queryKey: ['assistant-chats', user?.id] });
    void qc.invalidateQueries({ queryKey: ['student', 'study'] });
  }, [qc, contextQueryKey, contextKey, subject, sectionId, user?.id]);
  const turns = useAssistantTurns<StudentAssistantTurn, StudentAssistantRequest>({ api, scope: 'student', chatId, persisted, language: locale, onTurn });

  const loading = saved.isPending || (persisted && (thread.isPending || turns.turnsQuery.isPending) && !turns.turns.length);
  const failed = saved.isError || (persisted && (thread.isError || turns.turnsQuery.isError));
  const entries = useMemo(
    () => loading || failed ? buildTimeline<StudentAssistantTurn>([], [], turns.sends) : buildTimeline(thread.data?.messages ?? [], turns.turns, turns.sends),
    [loading, failed, thread.data, turns.turns, turns.sends],
  );
  const busy = loading || failed || turns.sending || atLimit || limits.data?.isEnabled === false || (!!wantedSubject && schedule.isPending);

  const send = useCallback((text: string) => {
    const message = text.trim();
    if (!message || busy) return false;
    turns.send(message, undefined, undefined, { contextKey, ...(subject ? { subject } : {}), ...(sectionId ? { sectionId } : {}), allowExternal });
    return true;
  }, [busy, turns, contextKey, subject, sectionId, allowExternal]);

  return {
    entries,
    send,
    /** Starts a new conversation in this place. */
    clear: () => setFresh({ id: newClientMessageId() }),
    reload: () => { void saved.refetch(); void thread.refetch(); void turns.turnsQuery.refetch(); },
    retrySend: turns.retrySend,
    retryTurn: (id: string) => void turns.retryTurn(id),
    retrying: turns.retrying,
    loading,
    failed,
    busy,
    sending: turns.sending,
    used,
    limit,
    atLimit,
    /** The student's "Allow academic sources" switch, shared with the assistant page. */
    allowExternal,
    setAllowExternal,
  };
}
