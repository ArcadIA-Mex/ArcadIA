import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, Plus, Sparkles, X } from 'lucide-react';
import { STUDENT_FILE_EXTENSIONS } from '@shared/files/contract';
import { STUDENT_ASSISTANT_LIMITS, type StudentAssistantRequest, type StudentAssistantTurn, type StudentQuota } from '@shared/assistant/studentContract';
import { chats as chatsApi, student } from '@/api';
import { Switch } from '@/ui';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { AttachFiles, useAttachments } from './shared/AttachFiles';
import { Composer } from './shared/Composer';
import { MessageList } from './shared/MessageList';
import { buildTimeline, newClientMessageId, useAssistantTurns, type AssistantApi } from './shared/useAssistantTurns';
import { StudentTurnBody, studentRequestError } from './student/StudentActionCard';
import { useAllowExternal } from './student/useAllowExternal';
import { starterPrompt } from './studentStarters';
import shell from './shared/assistant.module.css';
import s from './studentAssistant.module.css';

export function StudentAssistantPage() {
  const { user } = useAuth();
  return <StudentAssistant key={user?.id} />;
}

/**
 * The student assistant: one assistant instead of the five agents. Each message is a turn
 * that answers (hints only for open work), opens the student's own things, or makes a study
 * item. The subject and section chips can change mid-chat; `?chat=` keeps the conversation.
 */
function StudentAssistant() {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  useEffect(() => { document.title = `ArcadIA · ${t('studentAssistant.title')}`; }, [t]);
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const { agent: agentParam } = useParams();
  const requested = params.get('chat');
  // "Pedir ayuda" on an assignment or quiz: `?work=<id>` opens that work's own chat, one per work item.
  const workParam = params.get('work');
  const workChat = useQuery({
    queryKey: ['account-chat-context', user?.id, `work:${workParam}`], queryFn: () => chatsApi.byContext(`work:${workParam}`),
    enabled: !!workParam && !requested, refetchOnWindowFocus: false, staleTime: 10_000,
  });
  const [freshId, setFreshId] = useState(newClientMessageId);
  const [allowExternal, setAllowExternal] = useAllowExternal(user?.id);
  const chatId = requested ?? freshId;
  const persisted = !!requested;

  // The daily count: from the limits route at first, then from every response.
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

  const listKey = useMemo(() => ['assistant-chats', user?.id], [user?.id]);
  const savedChats = useInfiniteQuery({
    queryKey: listKey, initialPageParam: 0, queryFn: ({ pageParam }) => chatsApi.list(pageParam),
    getNextPageParam: page => page.nextOffset ?? undefined, refetchOnWindowFocus: false, staleTime: 10_000,
  });
  const chats = savedChats.data?.pages.flatMap(page => page.items) ?? [];
  const thread = useQuery({
    queryKey: ['assistant-chat', user?.id, chatId], queryFn: () => chatsApi.get(chatId),
    enabled: persisted, refetchOnWindowFocus: false, staleTime: 10_000,
  });

  const onTurn = useCallback((_turn: StudentAssistantTurn, sentChatId: string) => {
    void qc.invalidateQueries({ queryKey: listKey });
    void qc.invalidateQueries({ queryKey: ['assistant-chat', user?.id, sentChatId] });
    void qc.invalidateQueries({ queryKey: ['student', 'study'] });
    setParams(current => {
      if (current.get('chat') === sentChatId) return current;
      const next = new URLSearchParams(current);
      next.set('chat', sentChatId);
      for (const key of ['agent', 'topic']) next.delete(key);
      return next;
    }, { replace: true });
  }, [qc, listKey, user?.id, setParams]);
  const turns = useAssistantTurns<StudentAssistantTurn, StudentAssistantRequest>({ api, scope: 'student', chatId, persisted, language: locale, onTurn });

  // Chips: the subject and section the chat is about. The URL or the saved chat sets them;
  // the student can change both mid-chat.
  const schedule = useQuery({ queryKey: ['student', 'schedule'], queryFn: () => student.schedule() });
  const subjects = useMemo(() => [...new Set((Array.isArray(schedule.data) ? schedule.data : []).map(row => row.subject))].sort(), [schedule.data]);
  const savedChat = thread.data ?? chats.find(c => c.id === chatId);
  const known = (subject: string | null | undefined) => subject && subjects.includes(subject) ? subject : '';
  const defaultSubject = known(savedChat?.subject) || known(params.get('subject')) || (subjects.length === 1 ? subjects[0]! : '');
  const [picked, setPicked] = useState<{ chatId: string; subject: string; sectionId: string } | null>(null);
  const subject = picked?.chatId === chatId ? picked.subject : defaultSubject;
  // The work the chat is about: from the link, or from a saved work chat. The student can take it off.
  const [workCleared, setWorkCleared] = useState<string | null>(null);
  const savedWorkKey = savedChat?.contextKey?.startsWith('work:') ? savedChat.contextKey : undefined;
  const workKey = workCleared === chatId ? undefined : workParam ? `work:${workParam}` : savedWorkKey;
  const work = useQuery({ queryKey: ['student', 'work'], queryFn: () => student.work(), enabled: !!workKey });
  const workId = workKey?.slice('work:'.length);
  const workTitle = [...(work.data?.assignments ?? []), ...(work.data?.quizzes ?? [])].find(w => w.id === workId)?.title;
  const sectionId = picked?.chatId === chatId ? picked.sectionId : (savedChat?.subject === subject ? savedChat?.sectionId ?? '' : '');
  const toc = useQuery({ queryKey: ['student', 'toc', subject], queryFn: () => student.toc(subject), enabled: !!subject });
  const sections = useMemo(() => (Array.isArray(toc.data) ? toc.data : []).filter(row => row.id && (row.depth ?? 1) > 0), [toc.data]);

  // Old links (`/estudiante/agentes/:agent`, `?agent=`, `?topic=`) start with their prompt written, not sent.
  const [draft, setDraft] = useState(() => starterPrompt(t, agentParam ?? params.get('agent'), params.get('topic')) ?? (workParam ? t('studentAssistant.workStarter') : ''));
  const input = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  // Photos and PDFs: each new one is read when picked, and costs a prompt then.
  const attachments = useAttachments(student.uploadFile, STUDENT_ASSISTANT_LIMITS.files);
  const readFiles = attachments.items.filter(item => item.status !== 'uploading').length;
  useEffect(() => { if (readFiles) void qc.invalidateQueries({ queryKey: ['student', 'limits'] }); }, [readFiles, qc]);
  const [picking, setPicking] = useState(false);
  const loading = persisted && (thread.isPending || turns.turnsQuery.isPending) && !turns.turns.length;
  const failed = persisted && (thread.isError || turns.turnsQuery.isError);
  const blocked = loading || failed || turns.sending || atLimit || (!!workParam && !requested && workChat.isPending);

  const entries = useMemo(
    () => loading || failed ? buildTimeline<StudentAssistantTurn>([], [], turns.sends) : buildTimeline(thread.data?.messages ?? [], turns.turns, turns.sends),
    [loading, failed, thread.data, turns.turns, turns.sends],
  );

  function submit(text = draft) {
    const message = text.trim();
    // A file still being read would be left out of the message, so sending waits for it.
    if (!message || blocked || attachments.uploading) return;
    turns.send(message, undefined, attachments.ready, { ...(subject ? { subject } : {}), ...(sectionId ? { sectionId } : {}), ...(workKey ? { contextKey: workKey } : {}), allowExternal });
    attachments.clear();
    setPicking(false);
    if (text === draft) setDraft('');
  }

  function openChat(id: string | null) {
    setDraft('');
    attachments.clear();
    setPicking(false);
    setPicked(null);
    if (id) setParams({ chat: id });
    else { setFreshId(newClientMessageId()); setParams({}); }
    input.current?.focus();
  }

  // A work item that already has a chat opens it, so each assignment or quiz keeps one conversation.
  const existingWorkChat = workChat.data?.id;
  useEffect(() => {
    if (!workParam || requested || !existingWorkChat) return;
    setParams(current => { const next = new URLSearchParams(current); next.set('chat', existingWorkChat); return next; }, { replace: true });
  }, [workParam, requested, existingWorkChat, setParams]);

  // A prompt from the dashboard panel is sent once, after the subjects load so the chip applies.
  const location = useLocation();
  const navigate = useNavigate();
  const handedOff = useRef(false);
  const handoff = (location.state as { prompt?: string } | null)?.prompt;
  useEffect(() => {
    if (!handoff || handedOff.current || blocked || schedule.isPending) return;
    handedOff.current = true;
    navigate(location.pathname + location.search, { replace: true, state: null });
    submit(handoff);
  // submit reads the current chips; handedOff makes this run once per handed-over prompt.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoff, blocked, schedule.isPending]);

  // A send refused at the limit refreshes the count shown.
  const lastSend = turns.sends.at(-1);
  useEffect(() => { if (lastSend?.status === 'failed') void limits.refetch(); }, [lastSend?.status, limits]);

  const lastEntry = entries.at(-1);
  const lastState = lastEntry?.kind === 'turn' ? `${lastEntry.turn.status}:${lastEntry.turn.actions.map(a => a.status).join()}` : lastEntry?.kind;
  // Follow the newest message inside the message box only, like the teacher page, so the nav and
  // the welcome stay in view.
  useEffect(() => {
    if (!entries.length) return;
    const box = bottom.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [entries.length, lastState]);

  const attach = <AttachFiles attachments={attachments} open={picking} onToggle={() => setPicking(open => !open)} disabled={blocked}
    accept={STUDENT_FILE_EXTENSIONS.map(ext => `.${ext}`).join(',')} hint={t('studentAssistant.filesHint')} />;
  const chips = <div className={s.toolbarRow}>
    {!!subjects.length && <label className={s.chip}>
      <span>{t('studentAssistant.chip.subject')}</span>
      <select aria-label={t('studentAssistant.chip.subject')} value={subject} onChange={e => setPicked({ chatId, subject: e.target.value, sectionId: '' })}>
        <option value="">{t('studentAssistant.chip.anySubject')}</option>
        {subjects.map(name => <option key={name} value={name}>{name}</option>)}
      </select>
    </label>}
    {!!subject && !!sections.length && <label className={s.chip}>
      <span>{t('studentAssistant.chip.section')}</span>
      <select aria-label={t('studentAssistant.chip.section')} value={sectionId} onChange={e => setPicked({ chatId, subject, sectionId: e.target.value })}>
        <option value="">{t('studentAssistant.chip.anySection')}</option>
        {sections.map(row => <option key={row.id} value={row.id}>{`${(row.depth ?? 1) > 1 ? '— ' : ''}${row.unit_name}`}</option>)}
      </select>
    </label>}
    {workKey && <span className={s.workChip}>
      <span>{t('studentAssistant.chip.work', { title: workTitle ?? t('studentAssistant.workFallback') })}</span>
      <button type="button" aria-label={t('studentAssistant.chip.clearWork')} onClick={() => {
        setWorkCleared(chatId);
        if (workParam) setParams(current => { const next = new URLSearchParams(current); next.delete('work'); return next; }, { replace: true });
      }}><X size={14} aria-hidden="true" /></button>
    </span>}
    {attach}
  </div>;

  return <div className={shell.page}><div className={shell.shell}>
    <aside className={shell.sidebar} aria-label={t('assistant.conversations')}>
      <button className={shell.newChat} onClick={() => openChat(null)} disabled={turns.sending}><Plus size={18} aria-hidden="true" />{t('assistant.newChat')}</button>
      {savedChats.isPending && <p role="status">{t('assistant.loadingChats')}</p>}
      {savedChats.isError && <div role="alert"><p>{t('assistant.chatsFailed')}</p><button onClick={() => void savedChats.refetch()}>{t('assistant.retry')}</button></div>}
      <h2>{t('assistant.conversations')}</h2>
      {!chats.length && <p>{t('assistant.noChats')}</p>}
      {chats.map(c => <button className={shell.chatLink} aria-current={c.id === chatId ? 'true' : undefined} key={c.id} disabled={turns.sending}
        onClick={() => openChat(c.id)}><MessageSquare size={16} aria-hidden="true" /><span>{c.title}</span></button>)}
      {savedChats.hasNextPage && <button className={shell.chatLink} disabled={savedChats.isFetchingNextPage} onClick={() => void savedChats.fetchNextPage()}>
        {savedChats.isFetchingNextPage ? t('assistant.loadingMore') : t('assistant.olderChats')}
      </button>}
    </aside>
    <section className={shell.main} aria-label={t('studentAssistant.region')}>
      <header className={shell.toolbar}>
        <h1><Sparkles size={20} aria-hidden="true" />{t('studentAssistant.title')}</h1>
        {used !== undefined && limit !== undefined && <p className={atLimit ? s.quotaFull : s.quota} aria-live="polite">{t('studentAssistant.quota', { used, limit })}</p>}
      </header>
      <div className={shell.messages}>
        {loading && <p role="status">{t('assistant.loadingChat')}</p>}
        {failed && <div role="alert"><p>{t('assistant.chatFailed')}</p>
          <button className={shell.chatLink} onClick={() => { void thread.refetch(); void turns.turnsQuery.refetch(); }}>{t('assistant.retry')}</button></div>}
        {!entries.length && !loading && !failed ? <div className={shell.welcome}>
          <span className={shell.mark}><Sparkles size={38} aria-hidden="true" /></span>
          <h2>{t('studentAssistant.welcomeTitle')}</h2>
          <p>{t('studentAssistant.welcomeText')}</p>
          <div className={shell.starters}>
            {(['explain', 'flashcards', 'practice', 'plan'] as const).map(key => <button key={key} type="button"
              onClick={() => { setDraft(t(`studentAssistant.starters.${key}`)); input.current?.focus(); }}>{t(`studentAssistant.starters.${key}`)}</button>)}
          </div>
        </div> : <MessageList<StudentAssistantTurn> entries={entries} busy={blocked} onSend={submit} onRetrySend={turns.retrySend}
          onRetryTurn={id => void turns.retryTurn(id)} retrying={turns.retrying}
          renderTurn={(turn, controls) => <StudentTurnBody turn={turn} {...controls} />}
          requestError={error => studentRequestError(t, error, locale)} />}
        <div ref={bottom} />
      </div>
      <div className={shell.composerArea}>
        {atLimit && <p className={s.quotaFull} role="status">{t('studentAssistant.quotaFull')}</p>}
        <Composer value={draft} onChange={setDraft} onSubmit={() => submit()} disabled={blocked || attachments.uploading} inputRef={input} toolbar={chips}
          placeholder={t('studentAssistant.placeholder')} maxLength={STUDENT_ASSISTANT_LIMITS.messageChars}
          actions={<span className={shell.externalToggle} title={t('studentAssistant.allowExternalHint')}>
            <Switch label={t('studentAssistant.allowExternal')} checked={allowExternal} onChange={e => setAllowExternal(e.target.checked)} />
          </span>} />
      </div>
    </section>
  </div></div>;
}
