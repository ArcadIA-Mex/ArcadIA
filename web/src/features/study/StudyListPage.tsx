import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { messageForError, student } from '@/api';
import type { StudyItemSummary } from '@/api';
import { formatDate, useI18n } from '@/i18n';
import { Button, EmptyState, FormError, Muted, QueryState, Select, TextField, useToast } from '@/ui';
import { STUDY_KINDS, STUDY_LIMITS, studyItemPath, type StudyKind } from '@shared/study/studyContract';
import flourish from '@/assets/figma/student-notes/hero-decoration.svg';
import { STUDY_ICONS, sizeLabel } from './studyFormat';
import s from './study.module.css';

/** `/estudiante/estudio`: the student's saved study material, and a small form to make more. */
export function StudyListPage() {
  const { t } = useI18n();
  const list = useQuery({ queryKey: ['student', 'study'], queryFn: () => student.studyItems() });

  return (
    <div className={s.page}>
      <section className={s.hero}>
        <div className={s.heroCopy}>
          <div className={s.heroText}>
            <h1>{t('study.title')}<img className={s.heroAccent} src={flourish} alt="" /></h1>
            <p>{t('study.subtitle')}</p>
          </div>
        </div>
      </section>
      <div className={s.layout}>
        <section className={s.listSection} aria-labelledby="study-list-title">
          <h2 className={s.sectionTitle} id="study-list-title">{t('study.listTitle')}</h2>
          <QueryState query={list}>
            {({ items }) => items.length === 0
              ? <EmptyState title={t('study.empty')} text={t('study.emptyText')} />
              : <ul className={s.list}>{items.map((item) => <StudyRow key={item.id} item={item} />)}</ul>}
          </QueryState>
        </section>
        <aside className={s.aside}>
          <CreateStudyCard />
        </aside>
      </div>
    </div>
  );
}

function StudyRow({ item }: { item: StudyItemSummary }) {
  const { t, locale } = useI18n();
  const Icon = STUDY_ICONS[item.kind];
  const attempt = item.lastAttempt;
  return (
    <li>
      <Link className={s.item} to={studyItemPath(item.id)}>
        <span className={`${s.iconBox} ${s[item.kind]}`}><Icon size={20} aria-hidden /></span>
        <span className={s.itemText}>
          <span className={s.itemTitle}>{item.title}</span>
          <span className={s.itemMeta}>{t(`study.kinds.${item.kind}`)} · {sizeLabel(t, item.kind, item.size)}</span>
          <span className={s.itemMeta}>{item.subject} · {t('study.updated', { date: formatDate(item.updatedAt, locale) })}</span>
        </span>
        {attempt && (
          <span className={s.score}>
            <span className="sr-only">{t('study.lastResult', { score: attempt.score, total: attempt.total })}</span>
            <span aria-hidden>{attempt.score}/{attempt.total}</span>
          </span>
        )}
      </Link>
    </li>
  );
}

function CreateStudyCard() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const schedule = useQuery({ queryKey: ['student', 'schedule'], queryFn: () => student.schedule() });
  const limits = useQuery({ queryKey: ['student', 'limits'], queryFn: () => student.limits() });
  const subjects = useMemo(() => [...new Set((Array.isArray(schedule.data) ? schedule.data : []).map((row) => row.subject))].sort(), [schedule.data]);
  const [kind, setKind] = useState<StudyKind>('practice_quiz');
  const [subjectChoice, setSubjectChoice] = useState('');
  const subject = subjects.includes(subjectChoice) ? subjectChoice : subjects[0] ?? '';
  const toc = useQuery({ queryKey: ['student', 'toc', subject], queryFn: () => student.toc(subject), enabled: Boolean(subject) });
  const [sectionId, setSectionId] = useState('');
  const [topic, setTopic] = useState('');
  const [error, setError] = useState<string | null>(null);
  const sections = useMemo(() => (Array.isArray(toc.data) ? toc.data : [])
    .filter((row) => row.id && (row.depth ?? 1) > 0)
    .map((row) => ({ value: row.id!, label: `${(row.depth ?? 1) > 1 ? '— ' : ''}${row.unit_name}` })), [toc.data]);

  const create = useMutation({
    mutationFn: () => student.createStudyItem({ kind, subject, sectionId: sectionId || null, topic: topic.trim() || undefined, language: locale }),
    onSuccess: ({ item }) => {
      qc.setQueryData(['student', 'study', item.id], item);
      void qc.invalidateQueries({ queryKey: ['student', 'study'], exact: true });
      void qc.invalidateQueries({ queryKey: ['student', 'limits'] });
      toast.success(t('study.created'));
      navigate(studyItemPath(item.id));
    },
    onError: (err) => {
      setError(messageForError(err, t('errors.generic'), locale));
      void qc.invalidateQueries({ queryKey: ['student', 'limits'] });
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!sectionId && !topic.trim()) return setError(t('study.topicRequired'));
    setError(null);
    create.mutate();
  }

  const used = limits.data?.promptsUsedToday;
  const limit = limits.data?.dailyLimit;
  const atLimit = used !== undefined && limit !== undefined && used >= limit;

  return (
    <section className={s.createCard} aria-labelledby="study-new-title">
      <h2 id="study-new-title">{t('study.newTitle')}</h2>
      <Muted>{t('study.newHint')}</Muted>
      <QueryState query={schedule}>
        {() => subjects.length === 0 ? <p className={s.note}>{t('study.noSubjects')}</p> : (
          <form className={s.form} onSubmit={onSubmit} noValidate>
            <fieldset className={s.kinds}>
              <legend>{t('study.kindLabel')}</legend>
              {STUDY_KINDS.map((option) => {
                const Icon = STUDY_ICONS[option];
                return (
                  <label key={option} className={s.kind}>
                    <input type="radio" name="study-kind" value={option} checked={kind === option} onChange={() => setKind(option)} />
                    <Icon size={18} aria-hidden />
                    <span><strong>{t(`study.kinds.${option}`)}</strong><small>{t(`study.kindHints.${option}`)}</small></span>
                  </label>
                );
              })}
            </fieldset>
            <Select label={t('study.subject')} value={subject} options={subjects.map((name) => ({ value: name, label: name }))}
              onChange={(event) => { setSubjectChoice(event.target.value); setSectionId(''); }} />
            <Select label={t('study.section')} hint={t('study.sectionHint')} value={sectionId} disabled={toc.isPending && Boolean(subject)}
              options={[{ value: '', label: t('study.sectionAny') }, ...sections]} onChange={(event) => setSectionId(event.target.value)} />
            <TextField label={t('study.topic')} hint={t('study.topicHint')} maxLength={STUDY_LIMITS.topicChars} value={topic} onChange={(event) => setTopic(event.target.value)} />
            <FormError>{error}</FormError>
            <Button type="submit" icon={<Sparkles size={16} />} loading={create.isPending} disabled={atLimit}>
              {create.isPending ? t('study.creating') : t('study.create')}
            </Button>
            {used !== undefined && limit !== undefined && <p className={atLimit ? s.quotaFull : s.note}>{t('study.quota', { used, limit })}</p>}
          </form>
        )}
      </QueryState>
    </section>
  );
}
