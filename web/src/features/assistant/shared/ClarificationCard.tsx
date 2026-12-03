import type { Clarification } from '@shared/assistant/contract';
import { useThrottledCallback } from '@/ui';
import s from './assistant.module.css';

/** The one question the assistant asks before acting. Each option sends its own text. */
export function ClarificationCard({ clarification, onSend, busy }: { clarification: Pick<Clarification, 'question' | 'options'>; onSend: (text: string) => void; busy: boolean }) {
  const send = useThrottledCallback(onSend);
  return <div className={s.clarification}>
    <p>{clarification.question}</p>
    {!!clarification.options.length && <div className={s.options}>
      {clarification.options.map(option => <button key={option} type="button" className={s.option} disabled={busy} onClick={() => send(option)}>{option}</button>)}
    </div>}
  </div>;
}
