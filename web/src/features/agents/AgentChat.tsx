import type { KeyboardEvent } from 'react';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, CircleAlert, Lightbulb, RotateCcw, Send } from 'lucide-react';
import type { AgentName, AgentOptions, AgentResponse } from '@/api';
import { ApiError, isRetryable, messageForError, student } from '@/api';
import type { AgentResponseExtras } from '@/api/proposed';
import { useI18n } from '@/i18n';
import { Button, Muted, Row, RichText, Spinner, TextArea } from '@/ui';
import { cx } from '@/ui/cx';
import styles from './agents.module.css';

type Answer = AgentResponse & AgentResponseExtras;

type Message =
  | { id: number; role: 'user'; text: string }
  | { id: number; role: 'assistant'; answer: Answer }
  | { id: number; role: 'error'; text: string; retryable: boolean; prompt: string };

function load(key: string): Message[] {
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Message[]) : [];
  } catch {
    return [];
  }
}

/**
 * Chat with one agent. Answers render Markdown + math and list the textbook pages
 * they came from (US-10). The conversation lives in sessionStorage for this tab.
 */
export function AgentChat({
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
  const [messages, setMessages] = useState<Message[]>(() => load(storageKey));
  const [input, setInput] = useState('');
  const limits = useQuery({ queryKey: ['student', 'limits'], queryFn: () => student.limits() });

  useEffect(() => {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-40)));
    } catch {
      // History only kept in memory.
    }
  }, [messages, storageKey]);

  const ask = useMutation({
    mutationFn: (prompt: string) => student.agent(agent, prompt, options) as Promise<Answer>,
    onSuccess: (answer) => {
      setMessages((m) => [...m, { id: Date.now(), role: 'assistant', answer }]);
      void qc.invalidateQueries({ queryKey: ['student', 'limits'] });
    },
    onError: (err, prompt) => {
      const limit = err instanceof ApiError && err.status === 429;
      setMessages((m) => [
        ...m,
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
    if (!prompt || ask.isPending || atLimit) return;
    setMessages((m) => [...m, { id: Date.now(), role: 'user', text: prompt }]);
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
              <button key={p} type="button" className={styles.preset} onClick={() => send(p)} disabled={atLimit}>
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
            disabled={atLimit}
          />
          <Button icon={<Send size={16} />} onClick={() => send(input)} loading={ask.isPending} disabled={!input.trim() || atLimit}>
            {t('chat.send')}
          </Button>
        </div>
        <Row justify="space-between">
          {cap !== undefined && used !== undefined ? (
            <Muted className="tabular">{t('chat.remaining', { left: Math.max(0, cap - used), limit: cap })}</Muted>
          ) : (
            <span />
          )}
          {messages.length > 0 && (
            <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} onClick={() => setMessages([])}>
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
              <BookOpen size={12} aria-hidden />
              {t('chat.sourceChip', { book: s.libro, page: s.pagina ?? '—' })}
              {s.seccion ? ` · ${s.seccion}` : ''}
            </span>
          ))}
        </div>
      )}
    </>
  );
}
