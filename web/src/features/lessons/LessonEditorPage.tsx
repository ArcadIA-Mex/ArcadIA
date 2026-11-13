import { useId, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Plus, Trash2, TriangleAlert, X } from 'lucide-react';
import type { LessonPlan, LessonSectionKey } from '@/api';
import { ApiError, messageForError, teacher } from '@/api';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import { gradeKey, useI18n } from '@/i18n';
import { Badge, Button, FormError, Muted, QueryState, Row, TextArea, TextField, useConfirm, useToast } from '@/ui';
import { LESSON_LIMITS, LESSON_SECTION_KEYS, isLessonMinutes, type LessonSource } from '@shared/lessons/lessonPlanContract';
import { formatLessonDate } from './lessonFormat';
import styles from './lessons.module.css';

/** `/docente/lecciones/:id`: edit a saved lesson plan section by section. */
export function LessonEditorPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const plan = useQuery({ queryKey: ['teacher', 'lesson', id], queryFn: () => teacher.lesson(id) });
  if (!plan.data) {
    return (
      <TeacherFrame surface title={t('lessons.title')} back={{ to: '/docente/lecciones', label: t('lessons.title'), current: t('lessons.title') }}>
        <QueryState query={plan}>{() => null}</QueryState>
      </TeacherFrame>
    );
  }
  return <Editor key={plan.data.id} initial={plan.data} />;
}

interface SectionForm { minutes: string; activities: string[]; fuentes: LessonSource[] }
interface Form {
  title: string;
  minutes: string;
  lessonDate: string;
  objective: string;
  sections: Record<LessonSectionKey, SectionForm>;
  /** One material per line. */
  materials: string;
  assessment: string;
}

function toForm(plan: LessonPlan): Form {
  const { content } = plan;
  return {
    title: plan.title,
    minutes: String(plan.minutes),
    lessonDate: plan.lessonDate ?? '',
    objective: content.objective,
    sections: Object.fromEntries(LESSON_SECTION_KEYS.map((key) => {
      const s = content.sections[key];
      return [key, { minutes: String(s.minutes), activities: [...s.activities], fuentes: s.fuentes }];
    })) as Record<LessonSectionKey, SectionForm>,
    materials: content.materials.join('\n'),
    assessment: content.assessment,
  };
}

const sectionTotal = (form: Form) => LESSON_SECTION_KEYS.reduce((sum, key) => sum + (Number(form.sections[key].minutes) || 0), 0);

function Editor({ initial }: { initial: LessonPlan }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [plan, setPlan] = useState(initial);
  const [form, setForm] = useState(() => toForm(initial));
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<LessonPlan | null>(null);
  const total = sectionTotal(form);
  const minutes = Number(form.minutes);

  const setSection = (key: LessonSectionKey, change: (s: SectionForm) => SectionForm) =>
    setForm((f) => ({ ...f, sections: { ...f.sections, [key]: change(f.sections[key]) } }));

  const load = (saved: LessonPlan) => {
    setPlan(saved);
    setForm(toForm(saved));
    qc.setQueryData(['teacher', 'lesson', saved.id], saved);
  };

  const save = useMutation({
    mutationFn: () =>
      teacher.updateLesson(plan.id, {
        revision: plan.revision,
        title: form.title.trim(),
        minutes,
        lessonDate: form.lessonDate || null,
        content: {
          version: 1,
          objective: form.objective,
          sections: Object.fromEntries(LESSON_SECTION_KEYS.map((key) => {
            const s = form.sections[key];
            return [key, { minutes: Number(s.minutes), activities: s.activities, fuentes: s.fuentes }];
          })) as LessonPlan['content']['sections'],
          materials: form.materials.split('\n').map((m) => m.trim()).filter(Boolean),
          assessment: form.assessment,
        },
      }),
    onSuccess: (saved) => {
      load(saved);
      setConflict(null);
      toast.success(t('lessons.saved'));
      void qc.invalidateQueries({ queryKey: ['teacher', 'lessons'] });
    },
    onError: (err) => {
      const body = err instanceof ApiError ? (err.body as { errorCode?: string; lesson?: LessonPlan } | null) : null;
      if (body?.errorCode === 'lesson_changed' && body.lesson) setConflict(body.lesson);
      else setError(messageForError(err, t('errors.generic')));
    },
  });

  const remove = useMutation({
    mutationFn: () => teacher.deleteLesson(plan.id),
    onSuccess: () => {
      toast.success(t('lessons.deleted'));
      qc.removeQueries({ queryKey: ['teacher', 'lesson', plan.id] });
      void qc.invalidateQueries({ queryKey: ['teacher', 'lessons'] });
      navigate('/docente/lecciones');
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  function onSave() {
    if (!form.title.trim()) return setError(t('lessons.titleRequired'));
    if (!isLessonMinutes(minutes)) return setError(t('lessons.minutesInvalid'));
    if (total !== minutes) return setError(t('lessons.totalMismatch', { total, minutes }));
    setError(null);
    save.mutate();
  }

  async function onDelete() {
    if (await confirm({ title: t('lessons.deleteTitle', { title: plan.title }), message: t('lessons.deleteBody'), confirmLabel: t('lessons.delete'), destructive: true })) {
      remove.mutate();
    }
  }

  const subtitle = [
    t('assign.classOption', { grade: t(gradeKey(plan.grade)), group: plan.groupName, subject: plan.subject }),
    plan.lessonDate ? formatLessonDate(plan.lessonDate, locale) : null,
  ].filter(Boolean).join(' · ');

  return (
    <TeacherFrame
      surface
      back={{ to: '/docente/lecciones', label: t('lessons.title'), current: plan.title }}
      title={plan.title}
      subtitle={subtitle}
      actions={
        <Row gap={2}>
          <Button variant="secondary" icon={<Trash2 size={16} />} onClick={onDelete} loading={remove.isPending}>
            {t('lessons.delete')}
          </Button>
          <Button onClick={onSave} loading={save.isPending}>
            {t('lessons.save')}
          </Button>
        </Row>
      }
    >
      {conflict && (
        <div className={styles.notice} role="alert">
          <span>{t('lessons.conflict')}</span>
          <Button variant="secondary" size="sm" onClick={() => { load(conflict); setConflict(null); }}>
            {t('lessons.loadSaved')}
          </Button>
        </div>
      )}
      <FormError>{error}</FormError>
      <article className={styles.sheet}>
        <div className={styles.meta}>
          <TextField label={t('lessons.planTitle')} maxLength={LESSON_LIMITS.titleChars} value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
          <TextField label={t('lessons.minutes')} type="number" inputMode="numeric" min={30} max={120} value={form.minutes} onChange={(e) => setForm((f) => ({ ...f, minutes: e.target.value }))} />
          <TextField label={t('lessons.date')} hint={t('lessons.dateHint')} type="date" value={form.lessonDate} onChange={(e) => setForm((f) => ({ ...f, lessonDate: e.target.value }))} />
        </div>

        <section className={styles.section}>
          <h2>{t('lessons.objective')}</h2>
          <TextArea label={t('lessons.objective')} hideLabel rows={2} maxLength={LESSON_LIMITS.textChars} value={form.objective} onChange={(e) => setForm((f) => ({ ...f, objective: e.target.value }))} />
        </section>

        {LESSON_SECTION_KEYS.map((key) => (
          <SectionEditor key={key} sectionKey={key} section={form.sections[key]} onChange={(change) => setSection(key, change)} />
        ))}
        <p className={total === minutes ? styles.total : styles.totalOff}>
          {total === minutes ? t('lessons.total', { total, minutes: form.minutes }) : t('lessons.totalMismatch', { total, minutes: form.minutes })}
        </p>

        <section className={styles.section}>
          <h2>{t('lessons.materials')}</h2>
          <TextArea label={t('lessons.materials')} hideLabel hint={t('lessons.materialsHint')} rows={3} value={form.materials} onChange={(e) => setForm((f) => ({ ...f, materials: e.target.value }))} />
        </section>
        <section className={styles.section}>
          <h2>{t('lessons.assessment')}</h2>
          <TextArea label={t('lessons.assessment')} hideLabel rows={3} maxLength={LESSON_LIMITS.textChars} value={form.assessment} onChange={(e) => setForm((f) => ({ ...f, assessment: e.target.value }))} />
        </section>
      </article>
    </TeacherFrame>
  );
}

function SectionEditor({ sectionKey, section, onChange }: { sectionKey: LessonSectionKey; section: SectionForm; onChange: (change: (s: SectionForm) => SectionForm) => void }) {
  const { t } = useI18n();
  const headingId = useId();
  const name = t(`lessons.sections.${sectionKey}`);
  const grounded = section.fuentes.length > 0;
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <div className={styles.sectionHead}>
        <h2 id={headingId}>{name}</h2>
        {!grounded && <Badge tone="warning" icon={<TriangleAlert size={14} aria-hidden />}>{t('lessons.noSource')}</Badge>}
        <TextField
          className={styles.minutes}
          label={t('lessons.sectionMinutes', { section: name })}
          type="number"
          inputMode="numeric"
          min={1}
          max={120}
          value={section.minutes}
          onChange={(e) => onChange((s) => ({ ...s, minutes: e.target.value }))}
        />
      </div>
      {!grounded && <Muted>{t('lessons.noSourceHint')}</Muted>}
      <ol className={styles.lines}>
        {section.activities.map((activity, i) => (
          <li key={i} className={styles.line}>
            <TextArea
              label={t('lessons.activity', { n: i + 1, section: name })}
              hideLabel
              rows={3}
              maxLength={LESSON_LIMITS.textChars}
              value={activity}
              onChange={(e) => onChange((s) => ({ ...s, activities: s.activities.map((a, j) => (j === i ? e.target.value : a)) }))}
            />
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('lessons.removeActivity', { n: i + 1, section: name })}
              onClick={() => onChange((s) => ({ ...s, activities: s.activities.filter((_, j) => j !== i) }))}
            >
              <X size={16} aria-hidden />
            </Button>
          </li>
        ))}
      </ol>
      {section.activities.length < LESSON_LIMITS.activities && (
        <div>
          <Button variant="secondary" size="sm" icon={<Plus size={14} />} onClick={() => onChange((s) => ({ ...s, activities: [...s.activities, ''] }))}>
            {t('lessons.addActivity')}
          </Button>
        </div>
      )}
      {grounded && (
        <ul className={styles.sources} aria-label={t('lessons.sources', { section: name })}>
          {section.fuentes.map((source, i) => (
            <li key={i}>
              <BookOpen size={12} aria-hidden />
              {t('lessons.sourcePage', { book: source.libro ?? '', page: source.pagina ?? '—' })}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
