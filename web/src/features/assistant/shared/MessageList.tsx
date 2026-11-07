import type { ReactNode } from 'react';
import type { AssistantTurn } from '@shared/assistant/contract';
import { useI18n } from '@/i18n';
import { RichText, Spinner } from '@/ui';
import { ActionCard, FailureCard, SourceList } from './ActionCard';
import { FileChips } from './AttachFiles';
import { ClarificationCard } from './ClarificationCard';
import { failureMessage, requestErrorMessage } from './copy';
import type { TimelineEntry } from './useAssistantTurns';
import s from './assistant.module.css';

interface Props {
  entries: TimelineEntry[];
  /** True while a message is on its way; option and suggestion buttons wait. */
  busy: boolean;
  onSend: (text: string) => void;
  /** Answers a clarification option. Without it, an option is sent as its own text. */
  onClarify?: (turn: AssistantTurn, option: string) => void;
  onRetrySend: (clientMessageId: string) => void;
  onRetryTurn: (turnId: string) => void;
  retrying: Record<string, unknown>;
}

function Bubble({ role, children }: { role: 'user' | 'assistant'; children: ReactNode }) {
  const { t } = useI18n();
  return <article className={role === 'user' ? s.userMessage : s.answer}>
    <strong>{role === 'user' ? t('assistant.you') : 'ArcadIA'}</strong>
    {children}
  </article>;
}

function Thinking() {
  const { t } = useI18n();
  return <p className={s.working}><Spinner label={t('assistant.thinking')} /><span aria-hidden="true">{t('assistant.thinking')}</span></p>;
}

/** The conversation: plain messages, and each turn drawn from its record with one card per action. */
export function MessageList({ entries, busy, onSend, onClarify, onRetrySend, onRetryTurn, retrying }: Props) {
  const { t, locale } = useI18n();
  return <div role="log" aria-label={t('assistant.messages')} className={s.log}>
    {entries.map(entry => {
      if (entry.kind === 'message') {
        return <Bubble key={entry.key} role={entry.role}><RichText text={entry.text} /><SourceList sources={entry.sources} /></Bubble>;
      }
      if (entry.kind === 'pending') {
        const { send } = entry;
        return <div key={entry.key}>
          <Bubble role="user"><p className={s.plain}>{send.message}</p><FileChips files={send.files} /></Bubble>
          <Bubble role="assistant">
            {send.status === 'sending' ? <Thinking />
              : <FailureCard message={requestErrorMessage(t, send.error, locale)} suggestions={[]} retryable onSend={onSend}
                  onRetry={() => onRetrySend(send.clientMessageId)} busy={busy} />}
          </Bubble>
        </div>;
      }
      return <div key={entry.key}>
        <Bubble role="user"><p className={s.plain}>{entry.turn.message}</p><FileChips files={entry.turn.files} /></Bubble>
        <Bubble role="assistant"><TurnBody turn={entry.turn} busy={busy} onSend={onSend} onClarify={onClarify} onRetry={() => onRetryTurn(entry.turn.id)} retry={retrying[entry.turn.id]} /></Bubble>
      </div>;
    })}
  </div>;
}

function TurnBody({ turn, busy, onSend, onClarify, onRetry, retry }: { turn: AssistantTurn; busy: boolean; onSend: (text: string) => void; onClarify?: (turn: AssistantTurn, option: string) => void; onRetry: () => void; retry?: unknown }) {
  const { t } = useI18n();
  if (turn.status === 'resolving') return <Thinking />;
  if (turn.status === 'clarify' && turn.clarification) return <ClarificationCard clarification={turn.clarification} onSend={option => onClarify ? onClarify(turn, option) : onSend(option)} busy={busy} />;
  if (!turn.actions.length) {
    // A turn that failed before it had actions: the request itself is retried under the same ids.
    return <FailureCard message={failureMessage(t, turn.errorCode)} suggestions={[]} retryable={turn.status === 'failed'}
      onSend={onSend} onRetry={onRetry} retry={retry} busy={busy} />;
  }
  return <div className={s.actions}>
    {turn.actions.map(action => <ActionCard key={action.id} action={action} onSend={onSend} onRetry={onRetry} retry={retry} busy={busy} />)}
  </div>;
}
