import { useMemo, useState } from 'react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ChevronRight, Download, FileText } from 'lucide-react';
import { student } from '@/api';
import type { BookInfo, ClassNote } from '@/api';
import { useAuth } from '@/auth';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import { downloadBlob } from '@/lib/download';
import { Button, FormError, QueryState } from '@/ui';
import aiIcon from '@/assets/figma/student-notes/assistant-icon.svg';
import aiAccent from '@/assets/figma/student-notes/assistant-accent.svg';
import languageIcon from '@/assets/figma/student-notes/language-icon.svg';
import heroPhoto from '@/assets/figma/student-notes/hero-photo.png';
import heroDecoration from '@/assets/figma/student-notes/hero-decoration.svg';
import searchIcon from '@/assets/figma/student-notes/search.svg';
import filterChevron from '@/assets/figma/student-notes/filter-chevron.svg';
import arrowIcon from '@/assets/figma/student-notes/assistant-arrow.svg';
import subject1 from '@/assets/figma/student-notes/subject-1.png';
import subject2 from '@/assets/figma/student-notes/subject-2.png';
import subject3 from '@/assets/figma/student-notes/subject-3.png';
import subject4 from '@/assets/figma/student-notes/subject-4.png';
import subject5 from '@/assets/figma/student-notes/subject-5.png';
import subject6 from '@/assets/figma/student-notes/subject-6.png';
import subject7 from '@/assets/figma/student-notes/subject-7.png';
import subject8 from '@/assets/figma/student-notes/subject-8.png';
import s from './studentNotes.module.css';

const subjectImages = [subject8, subject2, subject4, subject6, subject1, subject3, subject5, subject7];

export function StudentNotesPage() {
  const { locale, t } = useI18n();
  const { user } = useAuth();
  const books = useQuery({ queryKey: ['student', 'books'], queryFn: () => student.books() });
  const schedule = useQuery({ queryKey: ['student', 'schedule'], queryFn: () => student.schedule() });
  const classNotes = useQuery({ queryKey: ['student', 'class-notes'], queryFn: () => student.classNotes(), enabled: books.isError });
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | 'core' | 'elective'>('all');
  const grade = user?.grade ? t(gradeKey(user.grade)) : (locale === 'es' ? 'Segundo de secundaria' : '7th grade');
  const enrolledSubjects = useMemo(() => new Set((Array.isArray(schedule.data) ? schedule.data : []).map((item) => item.subject)), [schedule.data]);
  const hasEnrolledBooks = useMemo(() => (Array.isArray(books.data) ? books.data : []).some((book) => enrolledSubjects.has(book.subject)), [books.data, enrolledSubjects]);
  const filteredBooks = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return (Array.isArray(books.data) ? books.data : []).filter((book) => {
      // A student with no classes yet (or classes with no matching books) still sees every book for their grade.
      if (enrolledSubjects.size > 0 && hasEnrolledBooks && !enrolledSubjects.has(book.subject)) return false;
      if (query && !`${book.subject} ${book.book_title}`.toLocaleLowerCase().includes(query)) return false;
      // The books endpoint does not expose a category yet; keep the chips as
      // visual filters until that metadata is available instead of hiding all cards.
      return category === 'all' || category === 'core' || category === 'elective';
    });
  }, [books.data, category, enrolledSubjects, hasEnrolledBooks, search]);

  if (books.isPending || schedule.isPending) return <div className={s.page}><SubjectsHero locale={locale} /><div className={s.loadingGrid}>{Array.from({ length: 4 }, (_, index) => <div className={s.loadingCard} key={index} />)}</div></div>;
  if (books.isError) return <LegacyClassNotes query={classNotes} locale={locale} />;
  if (schedule.isError) return <div className={s.page}><SubjectsHero locale={locale} /><div className={s.content}><div className={s.emptyCatalog}><h2>{locale === 'es' ? 'No se pudieron cargar tus materias' : 'Your subjects could not be loaded'}</h2><p>{locale === 'es' ? 'Intenta actualizar la página para volver a cargar tus clases.' : 'Refresh the page to load your classes again.'}</p></div></div></div>;

  return <div className={s.page}>
    <SubjectsHero locale={locale} />
    <main className={s.content}>
      <div className={s.controls}>
        <label className={s.gradeSelect}><span className={s.srOnly}>{locale === 'es' ? 'Grado' : 'Grade'}</span><select value={grade} onChange={() => undefined} aria-label={locale === 'es' ? 'Grado' : 'Grade'}><option>{grade}</option></select><img src={filterChevron} alt="" /></label>
        <div className={s.filterChips} role="group" aria-label={locale === 'es' ? 'Filtrar materias' : 'Filter subjects'}>
          <button className={`${s.filterChip} ${category === 'all' ? s.filterChipActive : ''}`} onClick={() => setCategory('all')}>{locale === 'es' ? 'Todas' : 'All'}</button>
          <button className={`${s.filterChip} ${category === 'core' ? s.filterChipActive : ''}`} onClick={() => setCategory('core')}>{locale === 'es' ? 'Tronco común' : 'Core'}</button>
          <button className={`${s.filterChip} ${category === 'elective' ? s.filterChipActive : ''}`} onClick={() => setCategory('elective')}>{locale === 'es' ? 'Optativas' : 'Electives'}</button>
        </div>
        <label className={s.searchBox}><span className={s.srOnly}>{locale === 'es' ? 'Buscar materia' : 'Search subject'}</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={locale === 'es' ? 'Buscar materia...' : 'Search subject...'} /><img src={searchIcon} alt="" /></label>
      </div>
      <div className={s.catalogGrid}>
        {filteredBooks.length === 0 ? <div className={s.emptyCatalog}><h2>{locale === 'es' ? 'No hay materias disponibles' : 'No subjects available'}</h2><p>{locale === 'es' ? 'Prueba con otra búsqueda o revisa las materias asignadas a tu grado.' : 'Try another search or check the subjects assigned to your grade.'}</p></div> : filteredBooks.map((book, index) => <SubjectCard key={`${book.file_name}-${book.book_title}`} book={book} image={subjectImages[index % subjectImages.length]!} locale={locale} />)}
      </div>
    </main>
  </div>;
}

function SubjectsHero({ locale }: { locale: 'es' | 'en' }) {
  return <section className={s.hero}>
    <div className={s.heroCopy}>
      <div className={s.heroText}>
        <h1>{locale === 'es' ? 'Mis materias' : 'My subjects'}<img className={s.heroDecoration} src={heroDecoration} alt="" /></h1>
        <p>{locale === 'es' ? 'Explora todos los temas de tu grado y empieza a aprender' : 'Explore every topic in your grade and start learning'}</p>
      </div>
      <img className={s.heroPhoto} src={heroPhoto} alt="" />
      <section className={s.aiCard} aria-labelledby="student-ai-title">
        <div className={s.aiArtwork}><img className={s.aiIcon} src={aiIcon} alt="" /><img className={s.aiAccent} src={aiAccent} alt="" /></div>
        <div className={s.aiCopy}><h2 id="student-ai-title">{locale === 'es' ? 'Asistente IA' : 'AI assistant'}</h2><p>{locale === 'es' ? 'Explora cualquier materia con la ayuda de IA.' : 'Explore any subject with help from AI.'}</p></div>
        <Link className={s.aiLink} to="/estudiante/agentes" aria-label={locale === 'es' ? 'Abrir asistente IA' : 'Open AI assistant'}><img src={arrowIcon} alt="" /></Link>
      </section>
    </div>
  </section>;
}

function SubjectCard({ book, image, locale }: { book: BookInfo; image: string; locale: 'es' | 'en' }) {
  const units = Number(book.unit_count) || 0;
  return <Link className={s.subjectCard} to={`/estudiante/materias/${encodeURIComponent(book.subject)}`}>
    <img className={s.subjectImage} src={image} alt="" />
    <div className={s.subjectCardBody}><img className={s.languageIcon} src={languageIcon} alt="" /><div className={s.subjectCopy}><h2 title={book.subject}>{book.subject}</h2><span className={s.unitTag}>{units} {locale === 'es' ? 'unidades' : 'units'}</span></div><ChevronRight className={s.subjectChevron} size={24} aria-hidden="true" /></div>
  </Link>;
}

function LegacyClassNotes({ query, locale }: { query: UseQueryResult<ClassNote[]>; locale: 'es' | 'en' }) {
  const [error, setError] = useState('');
  async function download(file: ClassNote['files'][number]) {
    try {
      const data = await student.classNoteFile(file.id);
      const bytes = Uint8Array.from(atob(data.file_data), (character) => character.charCodeAt(0));
      downloadBlob(data.filename, new Blob([bytes], { type: data.mime_type ?? 'application/octet-stream' }));
    } catch {
      setError(locale === 'es' ? 'No se pudo descargar el archivo.' : 'The file could not be downloaded.');
    }
  }
  return <div className={s.legacyPage}>
    <header className={s.legacyHeader}><h1>{locale === 'es' ? 'Notas de clase' : 'Class notes'}</h1><p>{locale === 'es' ? 'Consulta los apuntes y materiales que tus docentes compartieron con tu grupo.' : 'Read the notes and materials your teachers shared with your class.'}</p></header>
    <FormError className={s.legacyError}>{error}</FormError>
    <QueryState query={query}>{(items) => items.length === 0 ? <div className={s.legacyEmpty}><h2>{locale === 'es' ? 'Aún no hay notas de clase' : 'No class notes yet'}</h2><p>{locale === 'es' ? 'Cuando tus docentes compartan apuntes, aparecerán aquí.' : 'Notes shared by your teachers will appear here.'}</p></div> : <div className={s.legacyList}>{items.map((note) => <article className={s.legacyCard} key={note.id}><div className={s.legacyNoteHeader}><div><h2>{note.subject ?? (locale === 'es' ? 'Clase' : 'Class')}</h2>{(note.teacher_nombre || note.teacher_apellido) && <p>{note.teacher_nombre} {note.teacher_apellido}</p>}</div><time dateTime={note.note_date}>{formatDate(new Date(`${note.note_date}T12:00:00`), locale)}</time></div>{note.content.trim() && <p className={s.legacyContent}>{note.content}</p>}{note.files.length > 0 && <section className={s.legacyFiles}><h3>{locale === 'es' ? 'Materiales' : 'Materials'}</h3><ul>{note.files.map((file) => <li key={file.id}><span><FileText size={17} aria-hidden />{file.filename}</span><Button variant="secondary" size="sm" icon={<Download size={15} />} onClick={() => void download(file)}>{locale === 'es' ? 'Descargar' : 'Download'}</Button></li>)}</ul></section>}</article>)}</div>}</QueryState>
  </div>;
}
