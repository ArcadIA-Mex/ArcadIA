import type { KeyboardEvent } from 'react';
import { useState } from 'react';
import { RotateCcw, Send } from 'lucide-react';
import type { AgentName } from '@/api';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { Button, Muted, Row, Spinner, Switch, TextArea, useThrottledCallback } from '@/ui';
import { cx } from '@/ui/cx';
import { MessageList } from '@/features/assistant/shared/MessageList';
import { StudentTurnBody, studentRequestError } from '@/features/assistant/student/StudentActionCard';
import { useStudentChat } from '@/features/assistant/student/useStudentChat';
import type { StudentAssistantTurn } from '@shared/assistant/studentContract';
import styles from './agents.module.css';

interface Props {
  /** Names the panel in its empty state; the assistant picks how to answer from the message. */
  agent: AgentName;
  subject?: string;
  /** The unit or section the panel is on, sent with every message. */
  sectionId?: string;
  /** The chat's key: the panel finds its conversation again on any device. */
  storageKey: string;
  presets?: string[];
}

/** The book and unit pages' chat, on the student assistant: hints for open work, study tools, sources. */
export function AgentChat(props: Props) {
  const { user } = useAuth();
  return <StudentPanelChat key={`${user?.id}:${props.storageKey}`} {...props} />;
}

function StudentPanelChat({ agent, subject, sectionId, storageKey, presets = [] }: Props) {
  const { t, locale } = useI18n();
  const chat = useStudentChat({ contextKey: storageKey, subject, sectionId });
  const [input, setInput] = useState('');

  // Enter, the send button, presets and suggestion chips share one throttle: every
  // send spends the daily quota, so Enter followed by a click must send once.
  const send = useThrottledCallback((text: string) => {
    if (chat.send(text)) setInput('');
  });

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(input);
    }
  }

  return (
    <div className={styles.chat}>
      {chat.loading && <Spinner label={t('chat.sending')} />}
      {chat.failed && <p role="alert">{t('errors.generic')} <Button onClick={chat.reload}>{t('chat.retry')}</Button></p>}
      {chat.entries.length === 0 ? (
        !chat.loading && <Muted>{t('chat.empty', { agent: t(`agents.${agent}`) })}</Muted>
      ) : (
        <MessageList<StudentAssistantTurn> entries={chat.entries} busy={chat.busy} onSend={send} onRetrySend={chat.retrySend}
          onRetryTurn={chat.retryTurn} retrying={chat.retrying}
          renderTurn={(turn, controls) => <StudentTurnBody turn={turn} {...controls} />}
          requestError={error => studentRequestError(t, error, locale)} />
      )}

      <div className={styles.composer}>
        {chat.entries.length === 0 && presets.length > 0 && (
          <div className={styles.presets} aria-label={t('chat.suggestions')}>
            {presets.map(p => (
              <button key={p} type="button" className={styles.preset} onClick={() => send(p)} disabled={chat.busy}>{p}</button>
            ))}
          </div>
        )}
        {chat.atLimit && <p className={cx(styles.notice, styles.noSource)} role="status">{t('chat.limitReached')}</p>}
        <div className={styles.composerRow}>
          <TextArea label={t('chat.input')} hideLabel rows={2} placeholder={t('chat.inputPh')} value={input}
            onChange={e => setInput(e.target.value)} onKeyDown={onKeyDown} disabled={chat.busy && !chat.sending} />
          <Button icon={<Send size={16} />} onClick={() => send(input)} loading={chat.sending} disabled={!input.trim() || chat.busy}>
            {t('chat.send')}
          </Button>
        </div>
        <span className={styles.externalToggle} title={t('studentAssistant.allowExternalHint')}>
          <Switch label={t('studentAssistant.allowExternal')} checked={chat.allowExternal} onChange={e => chat.setAllowExternal(e.target.checked)} />
        </span>
        <Row justify="space-between">
          {chat.limit !== undefined && chat.used !== undefined
            ? <Muted className="tabular">{t('chat.remaining', { left: Math.max(0, chat.limit - chat.used), limit: chat.limit })}</Muted>
            : <span />}
          {chat.entries.length > 0 && (
            <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} disabled={chat.sending} onClick={chat.clear}>{t('chat.clear')}</Button>
          )}
        </Row>
      </div>
    </div>
  );
}
