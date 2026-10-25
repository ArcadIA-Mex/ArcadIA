import { useState } from 'react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Presentation, RefreshCw, Trash2 } from 'lucide-react';
import { messageForError } from '@/api';
import type { Slide, SlideDeck } from '@/api/proposed';
import { decks } from '@/api/proposed';
import { formatSource, groundedOnly, isGrounded } from '@/features/grounding/grounding';
import { SourceList, UngroundedBlock } from '@/features/grounding/Sources';
import { gradeKey, useI18n } from '@/i18n';
import { exportPptx } from '@/lib/pptx';
import { Button, FormError, Muted, QueryState, Row, TextArea, TextField, useToast } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import styles from './decks.module.css';

export function DeckEditorPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const deck = useQuery({ queryKey: ['teacher', 'deck', id], queryFn: () => decks.get(id) });
  if (!deck.data) return <TeacherFrame surface title={t('decks.title')}
    back={{ to: '/docente/presentaciones', label: t('decks.back'), current: t('decks.title') }}>
    <QueryState optionalService query={deck}>{() => null}</QueryState>
  </TeacherFrame>;
  return <Editor key={deck.data.id} initial={deck.data} />;
}

function Editor({ initial }: { initial: SlideDeck }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [deck, setDeck] = useState(initial);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hidden = deck.slides.length - groundedOnly(deck.slides).length;

  const save = useMutation({
    mutationFn: () => decks.save({ ...deck, slides: deck.slides.map((s) => ({ ...s, bullets: s.bullets.filter((b) => b.trim()) })) }),
    onSuccess: (saved) => {
      setDeck(saved);
      toast.success(t('decks.saved'));
      void qc.invalidateQueries({ queryKey: ['teacher', 'decks'] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const setSlide = (i: number, patch: Partial<Slide>) => setDeck((d) => ({ ...d, slides: d.slides.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));

  async function regenerate(i: number) {
    setBusy(i);
    try {
      const slide = await decks.regenerateSlide(deck.id, i);
      setSlide(i, slide);
      toast.success(t('decks.regenerated'));
    } catch (err) {
      toast.error(messageForError(err, t('errors.generic')));
    } finally {
      setBusy(null);
    }
  }

  async function onExport() {
    const slides = groundedOnly(deck.slides);
    if (!slides.length) return setError(t('decks.needSlides'));
    setError(null);
    try {
      await exportPptx({
        filename: `${deck.title}.pptx`,
        title: deck.title,
        subtitle: `${t(gradeKey(deck.grade))} · ${deck.subject} · ${deck.unit_name}`,
        slides: slides.map((s) => ({
          title: s.title,
          bullets: s.bullets,
          notes: s.notes,
          footer: s.sources.map((src) => formatSource(src, (book, page) => t('grounding.page', { book, page }))).join(' · '),
        })),
      });
    } catch (err) {
      toast.error(messageForError(err, t('errors.generic')));
    }
  }

  return (
    <TeacherFrame surface
        back={{ to: '/docente/presentaciones', label: t('decks.back'), current: deck.title }}
        title={deck.title}
        subtitle={t('decks.summary', { n: deck.slides.length, source: deck.source_title })}
        actions={
          <Row gap={2}>
            <Button variant="secondary" icon={<Presentation size={16} />} onClick={onExport}>
              {t('decks.pptx')}
            </Button>
            <Button onClick={() => save.mutate()} loading={save.isPending}>
              {t('decks.save')}
            </Button>
          </Row>
        }
      >
      <Muted>{`${t(gradeKey(deck.grade))} · ${deck.subject} · ${deck.unit_name}`}</Muted>
      <FormError>{error}</FormError>
      <TextField label={t('decks.deckTitle')} value={deck.title} onChange={(e) => setDeck((d) => ({ ...d, title: e.target.value }))} />
      {hidden > 0 && <Muted>{t('grounding.hiddenCount', { n: hidden })}</Muted>}
      <ol className={styles.slides}>
        {deck.slides.map((s, i) => {
          const label = t('decks.slideN', { n: i + 1 });
          return (
            <li key={i} className={styles.slide} aria-label={label}>
              {isGrounded(s) ? (
                <>
                  <div className={styles.slideHead}>
                    <strong>{label}</strong>
                    <Row gap={1}>
                      <Button variant="ghost" size="sm" icon={<RefreshCw size={14} />} loading={busy === i} onClick={() => regenerate(i)} aria-label={t('decks.regenerate', { n: i + 1 })}>
                        {t('grounding.regenerate')}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setDeck((d) => ({ ...d, slides: d.slides.filter((_, j) => j !== i) }))} aria-label={t('decks.remove', { n: i + 1 })}>
                        <Trash2 size={16} />
                      </Button>
                    </Row>
                  </div>
                  <TextField label={`${t('decks.slideTitle')} (${i + 1})`} value={s.title} onChange={(e) => setSlide(i, { title: e.target.value })} />
                  <TextArea
                    label={`${t('decks.bullets')} (${i + 1})`}
                    rows={Math.max(3, s.bullets.length + 1)}
                    value={s.bullets.join('\n')}
                    onChange={(e) => setSlide(i, { bullets: e.target.value.split('\n') })}
                  />
                  <TextArea label={`${t('decks.notes')} (${i + 1})`} rows={2} value={s.notes} onChange={(e) => setSlide(i, { notes: e.target.value })} />
                  <SourceList sources={s.sources} />
                </>
              ) : (
                <UngroundedBlock label={label} onRegenerate={() => regenerate(i)} loading={busy === i} />
              )}
            </li>
          );
        })}
      </ol>
    </TeacherFrame>
  );
}
