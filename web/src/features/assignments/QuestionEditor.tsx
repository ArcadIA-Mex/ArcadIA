import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, BookOpen, FileText, Trash2 } from 'lucide-react';
import type { GeneratedQuestion, QuestionType } from '@/api';
import { useI18n } from '@/i18n';
import { Button, Row, Select, TextArea, TextField } from '@/ui';
import styles from './assignments.module.css';

const TYPES: QuestionType[] = ['open', 'short', 'mcq', 'true_false', 'fill_blank'];

function withType(q: GeneratedQuestion, type: QuestionType): GeneratedQuestion {
  if (type === 'mcq') return { ...q, type, options: q.options?.length === 4 ? q.options : ['', '', '', ''], answer: undefined };
  if (type === 'true_false') return { ...q, type, options: ['Verdadero', 'Falso'], answer: 'Verdadero' };
  return { ...q, type, options: undefined, answer: type === 'fill_blank' ? (q.answer ?? '') : undefined };
}

/** Edit one generated question: text, points, type, options and correct answer. Sources stay attached. */
export function QuestionEditor({
  index,
  total,
  question,
  onChange,
  onRemove,
  onMove,
  answerKey,
}: {
  index: number;
  total: number;
  question: GeneratedQuestion;
  onChange: (q: GeneratedQuestion) => void;
  onRemove: () => void;
  onMove: (delta: -1 | 1) => void;
  /** Optional line under the answer controls spelling out the correct answer. */
  answerKey?: ReactNode;
}) {
  const { t } = useI18n();
  const n = index + 1;

  function setOption(i: number, text: string) {
    const options = [...(question.options ?? [])];
    const wasCorrect = options[i] === question.answer;
    options[i] = text;
    onChange({ ...question, options, answer: wasCorrect ? text : question.answer });
  }

  return (
    <li className={styles.question} aria-label={t('assign.questionN', { n })}>
      <div className={styles.questionHead}>
        <span className={styles.questionTitle}>{t('assign.questionN', { n })}</span>
        <Row gap={1}>
          <Button variant="ghost" size="sm" onClick={() => onMove(-1)} disabled={index === 0} aria-label={`${t('assign.moveUp')} ${n}`}>
            <ArrowUp size={16} />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onMove(1)} disabled={index === total - 1} aria-label={`${t('assign.moveDown')} ${n}`}>
            <ArrowDown size={16} />
          </Button>
          <Button variant="ghost" size="sm" onClick={onRemove} aria-label={`${t('assign.removeQuestion')} ${n}`}>
            <Trash2 size={16} />
          </Button>
        </Row>
      </div>

      <TextArea label={t('assign.questionText')} rows={2} value={question.text} onChange={(e) => onChange({ ...question, text: e.target.value })} />

      <div className={styles.qControls}>
        <Select
          label={t('assign.type')}
          value={question.type}
          onChange={(e) => onChange(withType(question, e.target.value as QuestionType))}
          options={TYPES.map((type) => ({ value: type, label: t(`questionTypes.${type}`) }))}
        />
        <TextField
          label={t('assign.points')}
          type="number"
          min={1}
          max={100}
          value={question.points}
          onChange={(e) => onChange({ ...question, points: Math.max(1, Number(e.target.value) || 1) })}
        />
      </div>

      {question.type === 'mcq' && (
        <fieldset className={styles.step} style={{ border: 0, margin: 0, padding: 0 }}>
          <legend className="sr-only">{t('assign.options')}</legend>
          {(question.options ?? []).map((opt, i) => (
            <div key={i} className={styles.optionRow}>
              <label className={styles.radio}>
                <input
                  type="radio"
                  name={`correct-${index}`}
                  checked={!!opt && opt === question.answer}
                  onChange={() => onChange({ ...question, answer: opt })}
                  disabled={!opt}
                />
                {t('assign.correct')}
              </label>
              <TextField label={t('assign.optionN', { n: i + 1 })} value={opt} onChange={(e) => setOption(i, e.target.value)} />
            </div>
          ))}
        </fieldset>
      )}

      {question.type === 'true_false' && (
        <Select
          label={t('assign.correct')}
          value={question.answer ?? 'Verdadero'}
          onChange={(e) => onChange({ ...question, answer: e.target.value })}
          options={[
            { value: 'Verdadero', label: t('work.trueLabel') },
            { value: 'Falso', label: t('work.falseLabel') },
          ]}
        />
      )}

      {question.type === 'fill_blank' && (
        <TextField label={t('assign.expected')} value={question.answer ?? ''} onChange={(e) => onChange({ ...question, answer: e.target.value })} />
      )}

      {answerKey}

      {question.fuentes && question.fuentes.length > 0 && (
        <div className={styles.sources} aria-label={t('assign.sources')}>
          {question.fuentes.map((f, i) => (
            <span key={f.chunkId ?? f.fileId ?? i} className={styles.source} title={f.excerpt}>
              {f.fileId ? <FileText size={12} aria-hidden /> : <BookOpen size={12} aria-hidden />}
              {/* A teacher file has no page: show its name. */}
              {f.fileId ? f.libro : t('assign.sourcePage', { book: f.libro, page: f.pagina ?? '—' })}
            </span>
          ))}
        </div>
      )}
    </li>
  );
}
