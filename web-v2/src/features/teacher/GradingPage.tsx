import { useRef, useState } from 'react';
import { FileText, UploadCloud, ClipboardCheck } from 'lucide-react';
import { Link } from 'react-router';
import { useI18n } from '@/i18n';
import { Button } from '@/ui';
import { SiteLayout } from '@/features/site/SiteLayout';
import s from './grading.module.css';

const messages = {
  es: {
    back: 'Espacio docente', title: 'Calificar trabajos', intro: 'Empieza con los criterios que usarás para evaluar a tus estudiantes.',
    draft: 'Borrador', rubric: 'Rúbrica de evaluación', description: 'Agrega tu rúbrica en formato PDF para preparar la evaluación.',
    drop: 'Arrastra tu rúbrica aquí', hint: 'Un archivo PDF · Hasta 20 MB', choose: 'Seleccionar PDF', replace: 'Cambiar PDF', remove: 'Quitar archivo',
    selected: 'PDF seleccionado', local: 'El archivo permanece en esta página. No se guarda al salir ni se envía para analizarlo.',
    invalid: 'Selecciona un solo archivo PDF, no vacío, de hasta 20 MB.', next: 'Después, los trabajos',
    later: 'La entrega de trabajos y la calificación estarán disponibles en una próxima etapa.',
  },
  en: {
    back: 'Teacher space', title: 'Grade assignments', intro: 'Start with the criteria you will use to evaluate your students.',
    draft: 'Draft', rubric: 'Assessment rubric', description: 'Add your rubric as a PDF to prepare your assessment.',
    drop: 'Drop your rubric here', hint: 'One PDF file · Up to 20 MB', choose: 'Choose PDF', replace: 'Change PDF', remove: 'Remove file',
    selected: 'PDF selected', local: 'The file stays on this page. It is not saved when you leave or sent for analysis.',
    invalid: 'Select one non-empty PDF file of up to 20 MB.', next: 'Next, student work',
    later: 'Student submissions and grading will be available in a future stage.',
  },
};

export function GradingPage() {
  const { locale } = useI18n();
  const t = messages[locale];
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [dragging, setDragging] = useState(false);

  function select(files: FileList | null) {
    if (!files?.length) return;
    const candidate = files[0];
    if (!candidate || files.length !== 1 || !/\.pdf$/i.test(candidate.name) ||
      (candidate.type && candidate.type !== 'application/pdf') ||
      candidate.size === 0 || candidate.size > 20 * 1024 * 1024) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setFile(candidate);
  }

  return <SiteLayout><div className={s.page}>
    <Link to="/docente" className={s.back}>← {t.back}</Link>
    <header className={s.heading}><span className={s.badge}>{t.draft}</span><h1>{t.title}</h1><p>{t.intro}</p></header>
    <div className={s.columns}>
      <section className={s.card} aria-labelledby="rubric-title">
        <div className={s.sectionTitle}><span className={s.number}>1</span><h2 id="rubric-title">{t.rubric}</h2></div>
        <p>{t.description}</p>
        <div className={`${s.dropzone} ${dragging ? s.dragging : ''}`}
          onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDragging(true); }}
          onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
          onDrop={e => { e.preventDefault(); setDragging(false); select(e.dataTransfer.files); }}>
          <UploadCloud size={40} aria-hidden="true" />
          <h3>{t.drop}</h3><p id="rubric-hint">{t.hint}</p>
          <input ref={input} type="file" accept=".pdf,application/pdf" hidden aria-label={t.choose}
            onChange={e => { select(e.target.files); e.target.value = ''; }} />
          <Button aria-describedby="rubric-hint rubric-local" onClick={() => input.current?.click()}>{file ? t.replace : t.choose}</Button>
        </div>
        {invalid && <p className={s.error} role="alert">{t.invalid}</p>}
        <div aria-live="polite">{file && <div className={s.file}>
          <FileText aria-hidden="true" /><div className={s.fileInfo}><strong>{file.name}</strong>
            <span>{t.selected} · {new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(file.size / (1024 * 1024))} MB</span></div>
          <Button variant="ghost" size="sm" onClick={() => { setFile(null); setInvalid(false); }}>{t.remove}</Button>
        </div>}</div>
        <p id="rubric-local" className={s.note}>{t.local}</p>
      </section>
      <aside className={s.next}><ClipboardCheck size={32} aria-hidden="true" /><h2>{t.next}</h2><p>{t.later}</p></aside>
    </div>
  </div></SiteLayout>;
}
