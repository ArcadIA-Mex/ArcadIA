import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { ApiError, messageForError, student } from '@/api';
import type { StudyItem, StudyLink } from '@/api';
import { formatDate, useI18n } from '@/i18n';
import { Button, FormError, Muted } from '@/ui';
import { studyLinkPath } from '@shared/study/studyContract';
import { formatPlanDay } from './studyFormat';
import s from './study.module.css';

type StudyPlanItem = Extract<StudyItem, { kind: 'study_plan' }>;

/** The plan's days as a checklist. Each tick saves the plan with its revision, so two tabs can't overwrite each other. */
export function StudyPlanChecklist({ item }: { item: StudyPlanItem }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<StudyItem | null>(null);
  // Ticks show at once from local state. Query cache updates reach the page a tick later, which
  // would flick a controlled checkbox back. The local copy follows the item whenever a save lands.
  const [content, setContent] = useState(item.content);
  const [shown, setShown] = useState(item);
  if (shown !== item) {
    setShown(item);
    setContent(item.content);
  }
  const days = content.days;
  const total = days.reduce((sum, day) => sum + day.tasks.length, 0);
  const done = days.reduce((sum, day) => sum + day.tasks.filter((task) => task.done).length, 0);

  const toggle = useMutation({
    mutationFn: (next: StudyPlanItem['content']) => student.updateStudyItem(item.id, { revision: item.revision, content: next }),
    onSuccess: (result) => {
      qc.setQueryData(['student', 'study', item.id], result);
      void qc.invalidateQueries({ queryKey: ['student', 'study'], exact: true });
      setError(null);
      setSaved(null);
    },
    onError: (err) => {
      setContent(item.content);
      const current = err instanceof ApiError && err.status === 409 ? (err.body as { item?: StudyItem } | null)?.item ?? null : null;
      setSaved(current);
      setError(current ? t('study.plan.conflict') : messageForError(err, t('errors.generic'), locale));
    },
  });

  function onToggle(dayIndex: number, taskIndex: number) {
    const next = structuredClone(content);
    const task = next.days[dayIndex]!.tasks[taskIndex]!;
    task.done = !task.done;
    setContent(next);
    toggle.mutate(next);
  }

  function loadSaved() {
    if (saved) qc.setQueryData(['student', 'study', item.id], saved);
    setSaved(null);
    setError(null);
  }

  return (
    <div className={s.player}>
      <div className={s.panel}>
        <h2 className={s.panelTitle}>{t('study.plan.goal')}</h2>
        <p>{content.goal}</p>
        <p className={s.progressText} aria-live="polite">{toggle.isPending ? t('study.plan.saving') : t('study.plan.progress', { done, total })}</p>
        <div className={s.progressBar} aria-hidden><span style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></div>
      </div>
      <FormError>{error}</FormError>
      {saved && <div><Button variant="secondary" onClick={loadSaved}>{t('study.plan.loadSaved')}</Button></div>}
      <ol className={s.days}>
        {days.map((day, dayIndex) => (
          <li key={day.day} className={s.day}>
            <h2 className={s.dayTitle}>
              {t('study.plan.day', { n: day.day })}
              {day.date && <span className={s.dayDate}>{formatPlanDay(day.date, locale)}</span>}
            </h2>
            <ul className={s.tasks}>
              {day.tasks.map((task, taskIndex) => (
                <li key={taskIndex} className={`${s.task} ${task.done ? s.taskDone : ''}`}>
                  <label className={s.taskCheck}>
                    <input type="checkbox" checked={task.done} disabled={toggle.isPending || Boolean(saved)}
                      onChange={() => onToggle(dayIndex, taskIndex)} />
                    <span>{task.text}</span>
                  </label>
                  {task.link && <TaskLink link={task.link} />}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}

function TaskLink({ link }: { link: StudyLink }) {
  const { t, locale } = useI18n();
  const action = link.type === 'textbook_section' ? t('study.plan.openSection') : link.kind === 'quiz' ? t('study.plan.openQuiz') : t('study.plan.openAssignment');
  return (
    <div className={s.taskLink}>
      <Link to={studyLinkPath(link)}>{action}: {link.title} <ArrowRight size={14} aria-hidden /></Link>
      {link.type === 'student_work' && link.dueAt && <Muted>{t('study.plan.due', { date: formatDate(link.dueAt, locale) })}</Muted>}
    </div>
  );
}
