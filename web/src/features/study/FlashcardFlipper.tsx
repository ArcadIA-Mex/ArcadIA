import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, RotateCcw, Repeat } from 'lucide-react';
import { messageForError, student } from '@/api';
import type { StudyItem } from '@/api';
import { formatDateTime, useI18n } from '@/i18n';
import { Button, FormError, Muted } from '@/ui';
import { sourceLabel } from './studyFormat';
import s from './study.module.css';

type FlashcardsItem = Extract<StudyItem, { kind: 'flashcards' }>;

/** One card at a time: read the question, show the answer, say whether you knew it. The tally is saved at the end. */
export function FlashcardFlipper({ item }: { item: FlashcardsItem }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const cards = item.content.cards;
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (knownCards: number[]) => student.studyAttempt(item.id, { known: knownCards }),
    onSuccess: (saved) => {
      qc.setQueryData(['student', 'study', item.id], saved);
      void qc.invalidateQueries({ queryKey: ['student', 'study'], exact: true });
      setError(null);
    },
    onError: (err) => setError(messageForError(err, t('errors.generic'), locale)),
  });

  function answer(knew: boolean) {
    const next = knew ? [...known, index] : known;
    setKnown(next);
    setFlipped(false);
    setIndex(index + 1);
    if (index + 1 >= cards.length) save.mutate(next);
  }

  function restart() {
    setIndex(0);
    setKnown([]);
    setFlipped(false);
    save.reset();
  }

  const previous = item.lastAttempt;
  if (index >= cards.length) {
    return (
      <div className={s.player}>
        <div className={s.panel}>
          <h2 className={s.panelTitle}>{t('study.cards.done')}</h2>
          <p className={s.bigScore} role="status">{t('study.cards.score', { known: known.length, total: cards.length })}</p>
          {save.isSuccess && <Muted>{t('study.cards.saved')}</Muted>}
          <FormError>{error}</FormError>
          <div><Button variant="secondary" icon={<RotateCcw size={16} />} onClick={restart}>{t('study.cards.restart')}</Button></div>
        </div>
      </div>
    );
  }

  const card = cards[index]!;
  const sources = card.sources.map((source) => sourceLabel(t, source)).filter(Boolean);
  return (
    <div className={s.player}>
      {previous && index === 0 && !flipped && (
        <Muted>{t('study.lastResult', { score: previous.score, total: previous.total })} · {formatDateTime(previous.submittedAt, locale)}</Muted>
      )}
      <p className={s.counter}>{t('study.cards.counter', { n: index + 1, total: cards.length })}</p>
      <div className={`${s.flashcard} ${flipped ? s.flashcardBack : ''}`} aria-live="polite">
        <span className={s.side}>{flipped ? t('study.cards.back') : t('study.cards.front')}</span>
        <p className={s.cardText}>{flipped ? card.back : card.front}</p>
        {flipped && sources.length > 0 && <Muted>{t('study.sources')}: {sources.join(' · ')}</Muted>}
      </div>
      {/* Keyed per card and action: each button has its own click throttle, so React must
          not reuse "Show question" as the next card's "Show answer" and drop a quick reveal. */}
      <div className={s.cardActions}>
        {flipped ? (
          <>
            <Button key={`question-${index}`} variant="ghost" onClick={() => setFlipped(false)}>{t('study.cards.showQuestion')}</Button>
            <Button key={`again-${index}`} variant="secondary" icon={<Repeat size={16} />} onClick={() => answer(false)}>{t('study.cards.again')}</Button>
            <Button key={`known-${index}`} icon={<Check size={16} />} onClick={() => answer(true)}>{t('study.cards.known')}</Button>
          </>
        ) : (
          <Button key={`answer-${index}`} onClick={() => setFlipped(true)}>{t('study.cards.showAnswer')}</Button>
        )}
      </div>
    </div>
  );
}
