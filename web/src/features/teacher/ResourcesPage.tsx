import { useMemo, useState } from 'react';
import { nowSeconds } from '@/lib/time';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { teacher } from '@/api';
import { useI18n } from '@/i18n';
import { TeacherFrame } from './TeacherFrame';
import { WorkflowCard } from './WorkflowCard';
import styles from './resources.module.css';
import activityStyles from './newActivity.module.css';
import yellowCircle from '@/assets/figma/new-activity/circle-yellow.svg';
import coralCircle from '@/assets/figma/new-activity/circle-coral.svg';
import mintCircle from '@/assets/figma/new-activity/circle-mint.svg';
import lavenderCircle from '@/assets/figma/new-activity/circle-lavender.svg';
import folderCoral from '@/assets/figma/new-activity/folder-coral.svg';
import folderYellow from '@/assets/figma/new-activity/folder-yellow.svg';
import arrowRight from '@/assets/figma/new-activity/arrow-right.svg';

const resourceOptions = [
  { key: 'assistant', href: '/docente/ia', image: mintCircle, tint: 'mint' },
  { key: 'presentations', href: '/docente/presentaciones', image: lavenderCircle, tint: 'lavender' },
  { key: 'lessons', href: '/docente/lecciones', image: coralCircle, tint: 'coral' },
  { key: 'notes', href: '/docente/notas', image: yellowCircle, tint: 'yellow' },
  { key: 'concepts', href: '/docente/conceptos', image: lavenderCircle, tint: 'lavender' },
  { key: 'export', href: '/docente/exportar', image: mintCircle, tint: 'mint' },
] as const;

const labels = {
  es: {
    title: 'Recursos', subtitle: 'Elige el recurso que quieres consultar o preparar.',
    assistant: ['Asistente IA', 'Explora temas, prepara materiales y organiza tus clases con IA.'],
    presentations: ['Presentaciones', 'Prepara materiales visuales para explicar tus temas.'],
    lessons: ['Planes de lección', 'Organiza el contenido de cada clase.'],
    notes: ['Notas', 'Comparte notas y materiales con tus estudiantes.'],
    concepts: ['Conceptos clave', 'Consulta los conceptos importantes de tus materias.'],
    export: ['Exportar examen', 'Descarga una evaluación para usarla en clase.'],
  },
  en: {
    title: 'Resources', subtitle: 'Choose a resource to review or prepare.',
    assistant: ['AI assistant', 'Explore topics, prepare materials, and plan your classes with AI.'],
    presentations: ['Presentations', 'Prepare visual materials to explain your topics.'],
    lessons: ['Lesson plans', 'Organize the content for each class.'],
    notes: ['Notes', 'Share notes and materials with your students.'],
    concepts: ['Key concepts', 'Review the important concepts for your subjects.'],
    export: ['Export exam', 'Download an assessment to use in class.'],
  },
} as const;

export function ResourcesPage() {
  const { locale } = useI18n();
  const copy = labels[locale];
  const assignments = useQuery({ queryKey: ['teacher', 'assignments', 'resources'], queryFn: teacher.assignments });
  // Captured once per visit; render stays pure.
  const [now] = useState(nowSeconds);
  const upcoming = useMemo(() => (assignments.data ?? []).filter(item => item.due_at && item.due_at >= now).slice(0, 3), [assignments.data, now]);
  const recent = useMemo(() => (assignments.data ?? []).slice().sort((a, b) => b.created_at - a.created_at).slice(0, 3), [assignments.data]);
  const date = (value: number | null) => value ? new Intl.DateTimeFormat(locale === 'es' ? 'es-MX' : 'en-US', { day: 'numeric', month: 'short' }).format(value * 1000) : '';
  return (
    <TeacherFrame title={copy.title} subtitle={copy.subtitle}>
      <div className={styles.body}>
        <main className={styles.grid} aria-label={copy.title}>
          {resourceOptions.map(({ key, href, image, tint }) => {
            const [title, description] = copy[key];
            return (
              <WorkflowCard key={key} to={href} title={title} description={description} image={image} tint={tint} />
            );
          })}
        </main>
        <aside className={activityStyles.sidebar}>
          <ActivityPanel title={locale === 'es' ? 'Próximas actividades' : 'Upcoming activities'} allLabel={locale === 'es' ? 'Ver todas' : 'View all'} allHref="/docente/tareas" items={upcoming} pending={assignments.isPending} empty={locale === 'es' ? 'No hay actividades próximas.' : 'No upcoming activities.'} date={date} folder={folderCoral} />
          <ActivityPanel title={locale === 'es' ? 'Recursos recientes' : 'Recent resources'} allLabel={locale === 'es' ? 'Ver todas' : 'View all'} allHref="/docente/tareas" items={recent} pending={assignments.isPending} empty={locale === 'es' ? 'Aún no hay recursos.' : 'No resources yet.'} date={date} folder={folderYellow} />
        </aside>
      </div>
    </TeacherFrame>
  );
}

function ActivityPanel({ title, allLabel, allHref, items, pending, empty, date, folder }: { title: string; allLabel: string; allHref: string; items: Array<{ id: string; title: string; subject: string; due_at: number | null; created_at: number }>; pending: boolean; empty: string; date: (value: number | null) => string; folder: string }) {
  return <section className={activityStyles.panel}><div className={activityStyles.panelHeader}><h2>{title}</h2><Link to={allHref}>{allLabel}<img src={arrowRight} alt="" /></Link></div>{pending ? <div className={activityStyles.panelEmpty}>…</div> : items.length === 0 ? <p className={activityStyles.panelEmpty}>{empty}</p> : <ul>{items.map(item => <li key={item.id}><Link to={`/docente/tareas/${encodeURIComponent(item.id)}`}><span className={activityStyles.folder}><img src={folder} alt="" /></span><span className={activityStyles.itemCopy}><strong>{item.title}</strong><span>{item.subject} · {date(item.due_at ?? item.created_at)}</span></span><ChevronRight size={14} aria-hidden="true" /></Link></li>)}</ul>}</section>;
}
