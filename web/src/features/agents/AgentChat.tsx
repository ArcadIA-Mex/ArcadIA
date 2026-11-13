import type { KeyboardEvent } from 'react';
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, CircleAlert, Globe, Lightbulb, RotateCcw, Send } from 'lucide-react';
import type { AgentName, AgentOptions, AgentResponse } from '@/api';
import { ApiError, isRetryable, messageForError, student, chats as chatsApi } from '@/api';
import type { AgentResponseExtras } from '@/api/proposed';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { Button, Muted, Row, RichText, Spinner, Switch, TextArea } from '@/ui';
import { cx } from '@/ui/cx';
import { useAllowExternal } from '@/features/chat/useAllowExternal';
import styles from './agents.module.css';

type Answer = AgentResponse & AgentResponseExtras;

type Message =
  | { id: number; role: 'user'; text: string }
  | { id: number; role: 'assistant'; answer: Answer }
  | { id: number; role: 'error'; text: string; retryable: boolean; prompt: string };

/** Account-backed chat for the book and unit exploration screens. */
export function AgentChat(props: {agent:AgentName;options?:AgentOptions;storageKey:string;presets?:string[]}) {
  const {user}=useAuth();
  return <AccountAgentChat key={`${user?.id}:${props.storageKey}`} {...props}/>;
}

function AccountAgentChat({
  agent,
  options,
  storageKey,
  presets = [],
}: {
  agent: AgentName;
  options?: AgentOptions;
  storageKey: string;
  presets?: string[];
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const {user}=useAuth();
  const cacheKey=['account-chat-context',user?.id,storageKey];
  const history=useQuery({queryKey:cacheKey,queryFn:()=>chatsApi.byContext(storageKey),refetchOnWindowFocus:false,staleTime:10_000});
  const saved=history.data;
  const threadQuery=useQuery({queryKey:['account-chat',user?.id,saved?.id],queryFn:()=>chatsApi.get(saved!.id),enabled:!!saved?.id,refetchOnWindowFocus:false,staleTime:10_000});
  const [fresh,setFresh]=useState(false);
  const chatId=useRef(crypto.randomUUID());
  const [localMessages,setMessages]=useState<Message[] | null>(null);
  const messages:Message[]=localMessages ?? (fresh ? [] : threadQuery.data?.messages.map((m,id)=>m.role==='user' ? {id,role:'user',text:m.text} : {id,role:'assistant',answer:{respuesta:m.text,fuentes:m.sources,promptsUsedToday:0,dailyLimit:0}}) ?? []);
  const [input, setInput] = useState('');
  const [allowExternal, setAllowExternal] = useAllowExternal(user?.id);
  const limits = useQuery({ queryKey: ['student', 'limits'], queryFn: () => student.limits() });

  const ask = useMutation({
    mutationFn: (prompt: string) => student.agent(agent, prompt, {...options,allowExternal,chatId:(!fresh && saved?.id) || chatId.current,contextKey:storageKey}) as Promise<Answer>,
    onSuccess: (answer) => {
      setMessages((m) => [...(m ?? messages), { id: Date.now(), role: 'assistant', answer }]);
      if(answer.chat) {
        qc.setQueryData(cacheKey,{id:answer.chat.id,title:answer.chat.title,agent:answer.chat.agent,contextKey:answer.chat.contextKey,subject:answer.chat.subject,sectionId:answer.chat.sectionId,book:answer.chat.book,updatedAt:answer.chat.updatedAt});
        qc.setQueryData(['account-chat',user?.id,answer.chat.id],answer.chat);
        void qc.invalidateQueries({queryKey:['account-chats',user?.id]});
      }
      void qc.invalidateQueries({ queryKey: ['student', 'limits'] });
    },
    onError: (err, prompt) => {
      const limit = err instanceof ApiError && err.status === 429;
      setMessages((m) => [
        ...(m ?? messages),
        { id: Date.now(), role: 'error', text: limit ? t('chat.limitReached') : messageForError(err, t('chat.failed')), retryable: !limit && isRetryable(err), prompt },
      ]);
      if (limit) void qc.invalidateQueries({ queryKey: ['student', 'limits'] });
    },
  });

  const used = agent === 'busca' ? limits.data?.buscaUsedToday : limits.data?.promptsUsedToday;
  const cap = agent === 'busca' ? limits.data?.buscaDailyLimit : limits.data?.dailyLimit;
  const atLimit = used !== undefined && cap !== undefined && used >= cap;

  function send(text: string) {
    const prompt = text.trim();
    if (!prompt || ask.isPending || atLimit || history.isPending || history.isError || !!saved && (threadQuery.isPending||threadQuery.isError)) return;
    setMessages((m) => [...(m ?? messages), { id: Date.now(), role: 'user', text: prompt }]);
    setInput('');
    ask.mutate(prompt);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  }

  return (
    <div className={styles.chat}>
      {history.isPending && <Spinner label={t('chat.sending')}/>}
      {history.isError && <p role="alert">{t('errors.generic')} <Button onClick={()=>void history.refetch()}>{t('chat.retry')}</Button></p>}
      {!!saved && threadQuery.isPending && <Spinner label={t('chat.sending')}/>}
      {!!saved && threadQuery.isError && <p role="alert">{t('errors.generic')} <Button onClick={()=>void threadQuery.refetch()}>{t('chat.retry')}</Button></p>}
      {messages.length === 0 ? (
        <Muted>{t('chat.empty', { agent: t(`agents.${agent}`) })}</Muted>
      ) : (
        <ol className={styles.messages} aria-live="polite">
          {messages.map((m) =>
            m.role === 'user' ? (
              <li key={m.id} className={styles.user}>
                <span className="sr-only">{t('chat.you')}: </span>
                {m.text}
              </li>
            ) : m.role === 'assistant' ? (
              <li key={m.id} className={styles.assistant}>
                <AnswerView answer={m.answer} />
              </li>
            ) : (
              <li key={m.id} className={cx(styles.notice, styles.noSource)} role="alert">
                <CircleAlert size={16} aria-hidden />
                <span>{m.text}</span>
                {m.retryable && (
                  <Button variant="ghost" size="sm" onClick={() => send(m.prompt)}>
                    {t('chat.retry')}
                  </Button>
                )}
              </li>
            ),
          )}
          {ask.isPending && (
            <li className={styles.thinking}>
              <Spinner label={t('chat.sending')} /> {t('chat.sending')}
            </li>
          )}
        </ol>
      )}

      <div className={styles.composer}>
        {messages.length === 0 && presets.length > 0 && (
          <div className={styles.presets} aria-label={t('chat.suggestions')}>
            {presets.map((p) => (
              <button key={p} type="button" className={styles.preset} onClick={() => send(p)} disabled={atLimit || history.isPending || history.isError || !!saved && (threadQuery.isPending||threadQuery.isError)}>
                {p}
              </button>
            ))}
          </div>
        )}
        {atLimit && (
          <p className={cx(styles.notice, styles.noSource)} role="status">
            {t('chat.limitReached')}
          </p>
        )}
        <div className={styles.composerRow}>
          <TextArea
            label={t('chat.input')}
            hideLabel
            rows={2}
            placeholder={t('chat.inputPh')}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            disabled={atLimit || history.isPending || history.isError || !!saved && (threadQuery.isPending||threadQuery.isError)}
          />
          <Button icon={<Send size={16} />} onClick={() => send(input)} loading={ask.isPending} disabled={!input.trim() || atLimit || history.isPending || history.isError}>
            {t('chat.send')}
          </Button>
        </div>
        <span className={styles.externalToggle} title={t('chat.allowExternalHint')}>
          <Switch label={t('chat.allowExternal')} checked={allowExternal} onChange={(e) => setAllowExternal(e.target.checked)} />
        </span>
        <Row justify="space-between">
          {cap !== undefined && used !== undefined ? (
            <Muted className="tabular">{t('chat.remaining', { left: Math.max(0, cap - used), limit: cap })}</Muted>
          ) : (
            <span />
          )}
          {messages.length > 0 && (
            <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} disabled={ask.isPending} onClick={() => {setMessages([]);setFresh(true);chatId.current=crypto.randomUUID();}}>
              {t('chat.clear')}
            </Button>
          )}
        </Row>
      </div>
    </div>
  );
}

function AnswerView({ answer }: { answer: Answer }) {
  const { t } = useI18n();
  const sources = answer.fuentes_detalle ?? (answer.fuentes ?? (answer.fuente ? [answer.fuente] : [])).map((f) => ({ ...f, seccion: null })) ?? [];
  return (
    <>
      {answer.modo === 'pista' && (
        <p className={cx(styles.notice, styles.hint)}>
          <Lightbulb size={16} aria-hidden /> {t('chat.hint')}
        </p>
      )}
      <RichText text={answer.respuesta} />
      {answer.modo === 'sin_fuente' || sources.length === 0 ? (
        <p className={cx(styles.notice, styles.noSource)}>
          <CircleAlert size={16} aria-hidden /> {t('chat.noSource')}
        </p>
      ) : (
        <div className={styles.sources} aria-label={t('chat.sources')}>
          {sources.map((s, i) => (
            <span key={i} className={styles.source}>
              {s.externa ? <Globe size={12} aria-hidden /> : <BookOpen size={12} aria-hidden />}
              {s.externa ? t('chat.externalSource') : t('chat.sourceChip', { book: s.libro, page: s.pagina ?? '—' })}
              {s.seccion ? ` · ${s.seccion}` : ''}
            </span>
          ))}
        </div>
      )}
      {sources.some((s) => s.externa) && (
        <p role="note" className={cx(styles.notice, styles.noSource)}>
          <CircleAlert size={16} aria-hidden /> {t('chat.externalDisclaimer')}
        </p>
      )}
    </>
  );
}
