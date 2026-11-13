import { useMemo, useState } from 'react';
import { nowSeconds } from '@/lib/time';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { teacher } from '@/api';
import { useI18n } from '@/i18n';
import { TeacherFrame } from './TeacherFrame';
import { WorkflowCard } from './WorkflowCard';
import resourceStyles from './resources.module.css';
import styles from './newActivity.module.css';
import yellowCircle from '@/assets/figma/new-activity/circle-yellow.svg';
import coralCircle from '@/assets/figma/new-activity/circle-coral.svg';
import mintCircle from '@/assets/figma/new-activity/circle-mint.svg';
import lavenderCircle from '@/assets/figma/new-activity/circle-lavender.svg';
import folderCoral from '@/assets/figma/new-activity/folder-coral.svg';
import folderYellow from '@/assets/figma/new-activity/folder-yellow.svg';
import arrowRight from '@/assets/figma/new-activity/arrow-right.svg';

const activityOptions = [
  { key: 'assistant', title: 'Pídeselo al asistente', enTitle: 'Ask the assistant', description: 'Pide un cuestionario, una tarea o un plan de clase en tus palabras', enDescription: 'Ask for a quiz, an assignment or a lesson plan in your own words', href: '/docente/ia', image: mintCircle, tint: 'mint' },
  { key: 'lesson', title: 'Plan de clase', enTitle: 'Lesson plan', description: 'Una sesión con inicio, desarrollo y cierre, basada en el libro', enDescription: 'One session with an opening, main part and closing, from the textbook', href: '/docente/lecciones', image: lavenderCircle, tint: 'lavender' },
  { key: 'assignment', title: 'Tarea', enTitle: 'Task', description: 'Preguntas y ejercicio para practicar', enDescription: 'Questions and practice exercises', href: '/docente/tareas/nueva?from=activity', image: mintCircle, tint: 'mint' },
  { key: 'file', title: 'Asignación', enTitle: 'Assignment', description: 'Trabajo más amplio con entrega de archivos o respuestas', enDescription: 'Longer work with file or written submissions', href: '/docente/tareas/nueva?type=upload&from=activity', image: lavenderCircle, tint: 'lavender' },
  { key: 'quiz', title: 'Cuestionario', enTitle: 'Quiz', description: 'Evaluación con calificación automática', enDescription: 'Assessment with automatic grading', href: '/docente/quizzes/nuevo?from=activity', image: coralCircle, tint: 'coral' },
  { key: 'exam', title: 'Examen', enTitle: 'Exam', description: 'Evaluación formal con tiempo y mayor control', enDescription: 'Formal assessment with more control', href: '/docente/quizzes/nuevo?type=exam&from=activity', image: yellowCircle, tint: 'yellow' },
] as const;

export function NewActivityPage() {
  const { locale } = useI18n();
  const isSpanish = locale === 'es';
  const assignments = useQuery({ queryKey: ['teacher', 'assignments', 'new-activity'], queryFn: teacher.assignments });
  // Captured once per visit; render stays pure.
  const [now] = useState(nowSeconds);
  const upcoming = useMemo(() => (assignments.data ?? []).filter(item => item.due_at && item.due_at >= now).slice(0, 3), [assignments.data, now]);
  const recent = useMemo(() => (assignments.data ?? []).slice().sort((a, b) => b.created_at - a.created_at).slice(0, 2), [assignments.data]);
  const date = (value: number | null) => value ? new Intl.DateTimeFormat(isSpanish ? 'es-MX' : 'en-US', { day: 'numeric', month: 'short' }).format(value * 1000) : '';
  return <TeacherFrame title={isSpanish ? 'Nueva actividad' : 'New activity'} subtitle={isSpanish ? 'Elige el tipo de actividad que quieres crear' : 'Choose the type of activity you want to create'}>
      <div className={resourceStyles.body}>
        <main className={resourceStyles.grid} aria-label={isSpanish ? 'Tipos de actividad' : 'Activity types'}>
          {activityOptions.map(option => <WorkflowCard key={option.key} to={option.href} title={isSpanish ? option.title : option.enTitle} description={isSpanish ? option.description : option.enDescription} image={option.image} tint={option.tint} />)}
        </main>
        <aside className={styles.sidebar}><ActivityPanel title={isSpanish ? 'Próximas actividades' : 'Upcoming activities'} allLabel={isSpanish ? 'Ver todas' : 'View all'} allHref="/docente/tareas" items={upcoming} pending={assignments.isPending} empty={isSpanish ? 'No hay actividades próximas.' : 'No upcoming activities.'} date={date} folder={folderCoral} /><ActivityPanel title={isSpanish ? 'Tareas recientes' : 'Recent tasks'} allLabel={isSpanish ? 'Ver todas' : 'View all'} allHref="/docente/recursos" items={recent} pending={assignments.isPending} empty={isSpanish ? 'Aún no hay recursos.' : 'No resources yet.'} date={date} folder={folderYellow} /></aside>
      </div>
  </TeacherFrame>;
}

function ActivityPanel({ title, allLabel, allHref, items, pending, empty, date, folder }: { title: string; allLabel: string; allHref: string; items: Array<{ id: string; title: string; subject: string; due_at: number | null; created_at: number }>; pending: boolean; empty: string; date: (value: number | null) => string; folder: string }) {
  return <section className={styles.panel}><div className={styles.panelHeader}><h2>{title}</h2><Link to={allHref}>{allLabel}<img src={arrowRight} alt="" /></Link></div>{pending ? <div className={styles.panelEmpty}>…</div> : items.length === 0 ? <p className={styles.panelEmpty}>{empty}</p> : <ul>{items.map(item => <li key={item.id}><Link to={`/docente/tareas/${encodeURIComponent(item.id)}`}><span className={styles.folder}><img src={folder} alt="" /></span><span className={styles.itemCopy}><strong>{item.title}</strong><span>{date(item.due_at ?? item.created_at)} · {item.subject}</span></span><ChevronRight size={14} aria-hidden="true" /></Link></li>)}</ul>}</section>;
}
