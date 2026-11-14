import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AssistantRequest, AssistantTurn, TurnStatus } from '@shared/assistant/contract';
import type { SavedChat } from '@/api';

/** What the hook needs of a turn, whichever role's assistant it belongs to. */
export interface TurnLike {
  id: string;
  chatId: string;
  clientMessageId: string;
  status: TurnStatus;
  createdAt: number;
}

/** The calls one role's assistant makes. The teacher and student assistants pass their own. */
export interface AssistantApi<T extends TurnLike = AssistantTurn, R = AssistantRequest> {
  send: (body: R) => Promise<{ turn: T }>;
  turn: (id: string) => Promise<{ turn: T }>;
  turns: (chatId: string) => Promise<{ turns: T[] }>;
  retry: (id: string) => Promise<{ turn: T }>;
}

/** A message the server hasn't answered yet, or that failed before it became a turn. */
export interface PendingSend {
  clientMessageId: string;
  chatId: string;
  message: string;
  classId?: string;
  /** Uploaded files sent with the message, for its chips and the request's `fileIds`. */
  files?: Array<{ id: string; filename: string }>;
  /** Fields of one role's request, such as the student's subject and section. */
  extra?: Record<string, string | boolean>;
  status: 'sending' | 'failed';
  error?: unknown;
}

export type TimelineEntry<T extends TurnLike = AssistantTurn> =
  | { kind: 'message'; key: string; role: 'user' | 'assistant'; text: string; sources: Array<{ libro: string; pagina: number | null; url?: string; externa?: boolean }> }
  | { kind: 'turn'; key: string; turn: T }
  | { kind: 'pending'; key: string; send: PendingSend };

export const POLL_MS = 1500;
export const isSettled = (turn: TurnLike) => turn.status !== 'resolving' && turn.status !== 'executing';

/** Ids the server accepts for idempotent sends: 8 to 100 letters, digits, `_` or `-`. */
export function newClientMessageId() {
  try {
    return crypto.randomUUID();
  } catch {
    return `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

function upsert<T extends TurnLike>(turns: T[] | undefined, turn: T) {
  const list = turns ?? [];
  return list.some(t => t.id === turn.id) ? list.map(t => t.id === turn.id ? turn : t) : [...list, turn];
}

/**
 * Rebuilds a conversation after a reload. Chat messages carry the turn they belong to; the
 * turn, not the message text, says what happened, so each turn is drawn once from its record.
 * Turns the chat doesn't mention yet (still resolving) and unanswered sends go last.
 */
export function buildTimeline<T extends TurnLike>(messages: SavedChat['messages'], turns: T[], sends: PendingSend[]): TimelineEntry<T>[] {
  const byId = new Map(turns.map(turn => [turn.id, turn]));
  const drawn = new Set<string>();
  const entries: TimelineEntry<T>[] = [];
  messages.forEach((message, index) => {
    const turn = message.turnId ? byId.get(message.turnId) : undefined;
    if (turn) {
      if (!drawn.has(turn.id)) entries.push({ kind: 'turn', key: `turn-${turn.id}`, turn });
      drawn.add(turn.id);
      return;
    }
    entries.push({ kind: 'message', key: `message-${index}`, role: message.role, text: message.text, sources: message.sources ?? [] });
  });
  const rest = turns.filter(turn => !drawn.has(turn.id)).sort((a, b) => a.createdAt - b.createdAt);
  for (const turn of rest) entries.push({ kind: 'turn', key: `turn-${turn.id}`, turn });
  const answered = new Set(turns.map(turn => turn.clientMessageId));
  for (const send of sends) if (!answered.has(send.clientMessageId)) entries.push({ kind: 'pending', key: `send-${send.clientMessageId}`, send });
  return entries;
}

interface Options<T extends TurnLike, R> {
  api: AssistantApi<T, R>;
  /** Separates the cache of each role's assistant, for example 'teacher'. */
  scope: string;
  chatId: string;
  /** False for a conversation that doesn't exist on the server yet: there is nothing to load. */
  persisted: boolean;
  language: 'es' | 'en';
  /** Called with each turn the server returns for a send, for example to refresh the chat list. */
  onTurn?: (turn: T, chatId: string) => void;
}

/**
 * The turns of one assistant conversation: loads them, sends new messages, polls the ones
 * still working every 1.5 s, and retries. A send keeps its clientMessageId, so sending it
 * again after a failure returns the same turn instead of creating a second one.
 */
export function useAssistantTurns<T extends TurnLike = AssistantTurn, R = AssistantRequest>({ api, scope, chatId, persisted, language, onTurn }: Options<T, R>) {
  const qc = useQueryClient();
  const keyFor = useCallback((id: string) => ['assistant-turns', scope, id], [scope]);
  const turnsQuery = useQuery({
    queryKey: keyFor(chatId),
    queryFn: () => api.turns(chatId).then(response => response.turns),
    enabled: persisted,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const turns = useMemo(() => turnsQuery.data ?? [], [turnsQuery.data]);
  const [sends, setSends] = useState<PendingSend[]>([]);
  const [retrying, setRetrying] = useState<Record<string, unknown>>({});
  const [tick, setTick] = useState(0);

  const store = useCallback((id: string, turn: T) => {
    qc.setQueryData<T[]>(keyFor(id), current => upsert(current, turn));
  }, [qc, keyFor]);

  const run = useCallback(async (send: PendingSend) => {
    setSends(all => all.map(s => s.clientMessageId === send.clientMessageId ? { ...s, status: 'sending', error: undefined } : s));
    try {
      const { turn } = await api.send({
        clientMessageId: send.clientMessageId, chatId: send.chatId, message: send.message, language,
        ...(send.classId ? { classId: send.classId } : {}),
        ...(send.files?.length ? { fileIds: send.files.map(file => file.id) } : {}),
        ...send.extra,
      } as R);
      store(send.chatId, turn);
      setSends(all => all.filter(s => s.clientMessageId !== send.clientMessageId));
      onTurn?.(turn, send.chatId);
    } catch (error) {
      setSends(all => all.map(s => s.clientMessageId === send.clientMessageId ? { ...s, status: 'failed', error } : s));
    }
  }, [api, language, store, onTurn]);

  /** Sends a message once. The id is made here and kept for any retry of this send. */
  const send = useCallback((message: string, classId?: string, files?: PendingSend['files'], extra?: PendingSend['extra']) => {
    const pending: PendingSend = {
      clientMessageId: newClientMessageId(), chatId, message, ...(classId ? { classId } : {}), ...(files?.length ? { files } : {}),
      ...(extra && Object.keys(extra).length ? { extra } : {}), status: 'sending',
    };
    // A brand-new conversation has nothing to load; start it empty instead of asking the server.
    if (!persisted && !qc.getQueryData(keyFor(chatId))) qc.setQueryData<T[]>(keyFor(chatId), []);
    setSends(all => [...all, pending]);
    void run(pending);
  }, [chatId, persisted, qc, keyFor, run]);

  /** Sends a failed message again under the same clientMessageId. */
  const retrySend = useCallback((clientMessageId: string) => {
    const pending = sends.find(s => s.clientMessageId === clientMessageId);
    if (pending && pending.status === 'failed') void run(pending);
  }, [sends, run]);

  /** Runs a turn's failed work again on the server, under the same turn and action ids. */
  const retryTurn = useCallback(async (turnId: string) => {
    setRetrying(all => ({ ...all, [turnId]: null }));
    try {
      const { turn } = await api.retry(turnId);
      store(turn.chatId, turn);
      setRetrying(({ [turnId]: _, ...rest }) => rest);
    } catch (error) {
      setRetrying(all => ({ ...all, [turnId]: error }));
    }
  }, [api, store]);

  // Poll the turns that are still working. Turns being retried are skipped: the retry's own
  // response is newer than anything a poll could return while it runs.
  const polling = turns.filter(turn => !isSettled(turn) && !(turn.id in retrying && retrying[turn.id] === null)).map(turn => turn.id);
  const pollKey = polling.join(',');
  useEffect(() => {
    if (!pollKey) return;
    let live = true;
    const timer = setTimeout(() => {
      void Promise.all(pollKey.split(',').map(id => api.turn(id).then(({ turn }) => { if (live) store(turn.chatId, turn); }, () => undefined)))
        .finally(() => { if (live) setTick(n => n + 1); });
    }, POLL_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [pollKey, tick, api, store]);

  const chatSends = useMemo(() => sends.filter(s => s.chatId === chatId), [sends, chatId]);
  return {
    turns,
    sends: chatSends,
    turnsQuery,
    /** Whether a message of this conversation is still on its way to the server. */
    sending: chatSends.some(s => s.status === 'sending'),
    send,
    retrySend,
    retryTurn,
    /** `null` while a retry runs, the error when it failed; absent otherwise. */
    retrying,
  };
}
