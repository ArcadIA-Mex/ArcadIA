import { NavLink, Outlet } from 'react-router';
import { useI18n } from '@/i18n';
import { TeacherLayout } from './TeacherLayout';
import s from './workspace.module.css';

const tools = [
  ['clases', 'tclass.title'], ['tareas', 'assign.title'], ['calificar', null],
  ['quizzes', 'quizGen.title'], ['materiales', 'materials.title'], ['presentaciones', 'decks.title'],
  ['lecciones', 'lessons.title'], ['notas', 'notes.title'], ['monitor', 'monitor.title'],
  ['tendencias', 'trends.title'], ['preguntas', 'topics.title'], ['conceptos', 'concepts.title'],
  ['limites', 'tlimits.title'], ['exportar', 'exporter.title'],
] as const;

export function TeacherWorkspace() {
  const { t, locale } = useI18n();
  return <TeacherLayout><div className={s.workspace}>
    <nav className={s.tools} aria-label={locale === 'es' ? 'Herramientas docentes' : 'Teacher tools'}>
      {tools.map(([path, key]) => <NavLink key={path} to={`/docente/${path}`}>
        {key ? t(key) : locale === 'es' ? 'Rúbrica PDF' : 'PDF rubric'}
      </NavLink>)}
    </nav>
    <div className={s.content}><Outlet /></div>
  </div></TeacherLayout>;
}
