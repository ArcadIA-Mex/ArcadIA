import type { ReactNode, RefObject } from 'react';
import { ArrowUp } from 'lucide-react';
import { ASSISTANT_LIMITS } from '@shared/assistant/contract';
import { useComposerKeyboard } from '@/features/chat/useComposerKeyboard';
import { useI18n } from '@/i18n';
import s from './assistant.module.css';

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  /** Blocks sending, for example while the conversation loads. Typing stays possible. */
  disabled: boolean;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  /** Shown above the text box, for example the class chip. */
  toolbar?: ReactNode;
  /** Shown inside the box, just left of the send button, for example the student's sources switch. */
  actions?: ReactNode;
  /** The teacher's wording and limit by default. */
  placeholder?: string;
  maxLength?: number;
}

/** The message box. Enter sends, Shift + Enter adds a line, and IME composition never sends. */
export function Composer({ value, onChange, onSubmit, disabled, inputRef, toolbar, actions, placeholder, maxLength = ASSISTANT_LIMITS.messageChars }: Props) {
  const { t } = useI18n();
  const keyboard = useComposerKeyboard(onSubmit, disabled);
  return <form className={s.composer} onSubmit={e => { e.preventDefault(); if (!disabled) onSubmit(); }}>
    {toolbar}
    <textarea ref={inputRef} value={value} onChange={e => onChange(e.target.value)} {...keyboard} maxLength={maxLength} rows={3}
      aria-label={t('assistant.composer.label')} placeholder={placeholder ?? t('assistant.composer.placeholder')} />
    <div className={s.composerFooter}>
      <small>{t('assistant.composer.hint')}</small>
      <div className={s.composerActions}>
        {actions}
        <button type="submit" disabled={disabled || !value.trim()} aria-label={t('assistant.composer.send')}><ArrowUp size={21} aria-hidden="true" /></button>
      </div>
    </div>
  </form>;
}
