import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { teacher } from '@/api';
import { useI18n } from '@/i18n';
import { Badge, Card, EmptyState, QueryState, Select, Stack, buttonClass } from '@/ui';
import { TeacherFrame } from './TeacherFrame';
import styles from './assessments.module.css';

type AssignmentClass = { subject: string; grade: number; group_name: string };
// A class can have several timetable rows; assignments use this identity.
const classKey = (item: AssignmentClass) => JSON.stringify([item.subject, item.grade, item.group_name]);

export function AssessmentsPage() {
  const { locale } = useI18n();
  const es = locale === 'es';
  const [selectedClass, setSelectedClass] = useState('');
  const [assignmentKind, setAssignmentKind] = useState('');
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const list = useQuery({ queryKey: ['teacher', 'assignments'], queryFn: () => teacher.assignments() });
  const createLink = <Link className={buttonClass()} to="/docente/tareas/nueva?from=assessments">{es ? 'Crear tarea' : 'Create assignment'}</Link>;

  return <TeacherFrame surface title={es ? 'Calificar' : 'Assessments'} subtitle={es ? 'Revisa entregas y publica calificaciones desde cada tarea.' : 'Review submissions and release grades within each assignment.'} className={styles.page}>
    <QueryState query={classes}>{classRows => <QueryState query={list}>{assignments => {
      // Retain classes with past assignments as well as classes with no work yet.
      const availableClasses = [...new Map([...classRows, ...assignments].map(item => [classKey(item), item])).entries()];
      const rows = assignments.filter(item => (!selectedClass || classKey(item) === selectedClass) &&
        (!assignmentKind || (assignmentKind === 'upload' ? item.assignment_type === 'upload' : item.assignment_type !== 'upload')));
      return <>
        <div className={styles.filters}>
          <Select label={es ? 'Clase' : 'Class'} value={selectedClass} onChange={event => setSelectedClass(event.target.value)} options={[
            { value: '', label: es ? 'Todas las clases' : 'All classes' },
            ...availableClasses.map(([value, item]) => ({ value, label: `${item.subject} · ${es ? 'Grado' : 'Grade'} ${item.grade} · ${es ? 'Grupo' : 'Group'} ${item.group_name}` })),
          ]} />
          <Select label={es ? 'Tipo de tarea' : 'Assignment type'} value={assignmentKind} onChange={event => setAssignmentKind(event.target.value)} options={[
            { value: '', label: es ? 'Todos los tipos' : 'All types' },
            { value: 'regular', label: es ? 'Preguntas y respuestas' : 'Question and answer assignments' },
            { value: 'upload', label: es ? 'Entrega de archivo' : 'Upload assignments' },
          ]} />
        </div>
        <div className={styles.layout}>
          {rows.length ? <div className={styles.grid}>{rows.map(a => <Card key={a.id}><Stack gap={3}>
            <h2>{a.title}</h2><p>{a.subject} · {es ? 'Grado' : 'Grade'} {a.grade} · {es ? 'Grupo' : 'Group'} {a.group_name}</p>
            <Badge tone={a.pending_count ? 'warning' : 'info'}>{a.pending_count} {es ? 'por revisar' : 'to review'}</Badge>
            <Link className={buttonClass('secondary')} to={`/docente/tareas/${a.id}?from=assessments`}>{es ? 'Revisar tarea' : 'Review assignment'}</Link>
          </Stack></Card>)}</div> : <EmptyState title={selectedClass ? (es ? 'Esta clase todavía no tiene tareas' : 'No assignments for this class yet') : (es ? 'Todavía no hay tareas' : 'No assignments yet')} />}
          <aside className={styles.summary} aria-label={es ? 'Resumen de revisión' : 'Review summary'}>
            <h2>{es ? 'Resumen de revisión' : 'Review summary'}</h2>
            <strong aria-live="polite">{rows.reduce((total, item) => total + item.pending_count, 0)}</strong>
            <p>{es ? 'entregas pendientes' : 'submissions waiting for review'}</p>
            {createLink}
          </aside>
        </div>
      </>;
    }}</QueryState>}</QueryState>
  </TeacherFrame>;
}
