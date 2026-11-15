import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, Plus, Sparkles } from 'lucide-react';
import type { AssistantTurn } from '@shared/assistant/contract';
import { chats as chatsApi, teacher, type ClassRow } from '@/api';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { AttachFiles, useAttachments } from './shared/AttachFiles';
import { Composer } from './shared/Composer';
import { useAllowExternal } from './student/useAllowExternal';
import { Switch } from '@/ui';
import { classLabel as sharedClassLabel } from '@shared/classes/classLabel';
import { MessageList } from './shared/MessageList';
import { buildTimeline, newClientMessageId, useAssistantTurns, type AssistantApi } from './shared/useAssistantTurns';
import { StudentQuestionsPanel } from './StudentQuestionsPanel';
import shell from './shared/assistant.module.css';
import s from './teacherAssistant.module.css';
import { useFeatureView } from '@/features/usage/useFeatureView';

const teacherAssistantApi: AssistantApi = {
  send: teacher.assistant,
  turn: teacher.assistantTurn,
  turns: teacher.assistantTurns,
  retry: teacher.retryAssistantTurn,
};

const LAST_CLASS_KEY = 'arcadia.assistant.class';
function lastClass() {
  try { return window.localStorage.getItem(LAST_CLASS_KEY) ?? ''; } catch { return ''; }
}
function rememberClass(classId: string) {
  try { window.localStorage.setItem(LAST_CLASS_KEY, classId); } catch { /* Storage unavailable: the chip still works for this visit. */ }
}

export function TeacherAssistantPage() {
  const { user } = useAuth();
  return <TeacherAssistant key={user?.id} />;
}

/**
 * The teacher assistant. Each message is a turn that can create drafts, answer, or ask one
 * question; the conversation is `?chat=` so a reload rebuilds the same cards.
 */
function TeacherAssistant() {
  useFeatureView('assistant');
  const { user } = useAuth();
  const { t, locale } = useI18n();
  useEffect(() => { document.title = `ArcadIA · ${t('assistant.title')}`; }, [t]);
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const requested = params.get('chat');
  // A new conversation gets its id here and joins the URL once the server has saved it.
  const [freshId, setFreshId] = useState(newClientMessageId);
  const chatId = requested ?? freshId;
  const persisted = !!requested;

  const listKey = useMemo(() => ['assistant-chats', user?.id], [user?.id]);
  // On by default for teachers: answers the class books can't give come from the source library and the web.
  const [allowExternal, setAllowExternal] = useAllowExternal(user?.id, true);
  const savedChats = useInfiniteQuery({
    queryKey: listKey, initialPageParam: 0, queryFn: ({ pageParam }) => chatsApi.list(pageParam),
    getNextPageParam: page => page.nextOffset ?? undefined, refetchOnWindowFocus: false, staleTime: 10_000,
  });
  const chats = savedChats.data?.pages.flatMap(page => page.items) ?? [];
  const thread = useQuery({
    queryKey: ['assistant-chat', user?.id, chatId], queryFn: () => chatsApi.get(chatId),
    enabled: persisted, refetchOnWindowFocus: false, staleTime: 10_000,
  });

  const onTurn = useCallback((_turn: AssistantTurn, sentChatId: string) => {
    void qc.invalidateQueries({ queryKey: listKey });
    void qc.invalidateQueries({ queryKey: ['assistant-chat', user?.id, sentChatId] });
    setParams(current => current.get('chat') === sentChatId ? current : { chat: sentChatId }, { replace: true });
  }, [qc, listKey, user?.id, setParams]);
  const turns = useAssistantTurns({ api: teacherAssistantApi, scope: 'teacher', chatId, persisted, language: locale, onTurn });

  // Class chip: the conversation's class, then the last class used, then the only class.
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: teacher.classes });
  const chatClassId = thread.data?.classId ?? chats.find(c => c.id === chatId)?.classId;
  const classList = classes.data ?? [];
  const classLabel = (c: ClassRow) => sharedClassLabel(c, locale);
  const known = (id: string | undefined | null) => id && classList.some(c => c.id === id) ? id : undefined;
  const defaultClassId = known(chatClassId) ?? known(lastClass()) ?? (classList.length === 1 ? classList[0]!.id : '');
  const [picked, setPicked] = useState<{ chatId: string; classId: string } | null>(null);
  const classId = picked?.chatId === chatId ? picked.classId : defaultClassId;

  const [draft, setDraft] = useState('');
  const attachments = useAttachments(teacher.uploadFile);
  const [picking, setPicking] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  // Turns already on screen (a chat that just got saved) stay up while its messages load.
  const loading = persisted && (thread.isPending || turns.turnsQuery.isPending) && !turns.turns.length;
  const failed = persisted && (thread.isError || turns.turnsQuery.isError);
  const blocked = loading || failed || turns.sending;

  const entries = useMemo(
    () => loading || failed ? buildTimeline([], [], turns.sends) : buildTimeline(thread.data?.messages ?? [], turns.turns, turns.sends),
    [loading, failed, thread.data, turns.turns, turns.sends],
  );

  function submit(text = draft, forClass = classId) {
    const message = text.trim();
    // A file still uploading would be left out of the message, so sending waits for it.
    if (!message || blocked || attachments.uploading) return;
    if (forClass) rememberClass(forClass);
    turns.send(message, forClass || undefined, attachments.ready, { allowExternal });
    attachments.clear();
    setPicking(false);
    if (text === draft) setDraft('');
  }

  // A class question is answered by picking that class and sending the request again, so the
  // class reaches the server as data instead of being read back out of the option's text.
  function answerClarification(turn: AssistantTurn, option: string) {
    const chosen = turn.clarification?.code === 'class_required' ? classList.find(c => classLabel(c) === option) : undefined;
    if (!chosen) return submit(option);
    setPicked({ chatId, classId: chosen.id });
    submit(turn.message, chosen.id);
  }

  function openChat(id: string | null) {
    setDraft('');
    attachments.clear();
    setPicking(false);
    if (id) setParams({ chat: id });
    else { setFreshId(newClientMessageId()); setParams({}); }
    input.current?.focus();
  }

  // A prompt sent from the dashboard panel is sent here once, after the classes load so the
  // chip's default applies. Clearing the navigation state keeps a reload from sending it again.
  const location = useLocation();
  const navigate = useNavigate();
  const handedOff = useRef(false);
  const handoff = (location.state as { prompt?: string } | null)?.prompt;
  useEffect(() => {
    if (!handoff || handedOff.current || blocked || classes.isPending) return;
    handedOff.current = true;
    navigate(location.pathname + location.search, { replace: true, state: null });
    submit(handoff);
  // submit reads the current class; handedOff makes this run once per handed-over prompt.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoff, blocked, classes.isPending]);

  const lastEntry = entries.at(-1);
  const lastState = lastEntry?.kind === 'turn' ? `${lastEntry.turn.status}:${lastEntry.turn.actions.map(a => a.status).join()}` : lastEntry?.kind;
  // Follow the newest message inside the message box only. scrollIntoView would also scroll the
  // page, which hid the nav after sending and, with no messages yet, hid the welcome on phones.
  useEffect(() => {
    if (!entries.length) return;
    const box = bottom.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [entries.length, lastState]);

  const chip = !!classes.data?.length && <label className={s.chip}>
    <span>{t('assistant.classChip.for')}</span>
    <select aria-label={t('assistant.classChip.label')} value={classId} onChange={e => setPicked({ chatId, classId: e.target.value })}>
      <option value="">{t('assistant.classChip.none')}</option>
      {classes.data.map(c => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}
    </select>
  </label>;

  return <div className={`${shell.page} ${s.page}`}><div className={shell.shell}>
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
    <section className={shell.main} aria-label={t('assistant.region')}>
      <header className={shell.toolbar}><h1><Sparkles size={20} aria-hidden="true" />{t('assistant.title')}</h1></header>
      {classId && <StudentQuestionsPanel classId={classId} />}
      <div className={shell.messages}>
        {loading && <p role="status">{t('assistant.loadingChat')}</p>}
        {failed && <div role="alert"><p>{t('assistant.chatFailed')}</p>
          <button className={shell.chatLink} onClick={() => { void thread.refetch(); void turns.turnsQuery.refetch(); }}>{t('assistant.retry')}</button></div>}
        {!entries.length && !loading && !failed ? <div className={shell.welcome}>
          <span className={shell.mark}><Sparkles size={38} aria-hidden="true" /></span>
          <h2>{t('assistant.welcomeTitle')}</h2>
          <p>{t('assistant.welcomeText')}</p>
          <div className={shell.starters}>
            {(['quiz', 'task', 'lesson', 'explain'] as const).map(key => <button key={key} type="button"
              onClick={() => { setDraft(t(`assistant.starters.${key}`)); input.current?.focus(); }}>{t(`assistant.starters.${key}`)}</button>)}
          </div>
        </div> : <MessageList entries={entries} busy={blocked} onSend={text => submit(text)} onClarify={answerClarification} onRetrySend={turns.retrySend}
          onRetryTurn={id => void turns.retryTurn(id)} retrying={turns.retrying} />}
        <div ref={bottom} />
      </div>
      <div className={shell.composerArea}>
        <Composer value={draft} onChange={setDraft} onSubmit={() => submit()} disabled={blocked || attachments.uploading} inputRef={input}
          toolbar={<div className={s.toolbarRow}>{chip}<AttachFiles attachments={attachments} open={picking} onToggle={() => setPicking(open => !open)} disabled={blocked} /></div>}
          actions={<span className={shell.externalToggle} title={t('assistant.allowExternalHintTeacher')}>
            <Switch label={t('studentAssistant.allowExternal')} checked={allowExternal} onChange={e => setAllowExternal(e.target.checked)} />
          </span>} />
        <footer className={shell.footer}>
          <a href="https://github.com/LibreChat-AI/LibreChat" target="_blank" rel="noreferrer">{t('assistant.inspired')}</a>
          <a href="/licenses/LibreChat-MIT.txt" target="_blank" rel="noreferrer">MIT</a>
        </footer>
      </div>
    </section>
  </div></div>;
}
