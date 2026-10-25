import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { LifeBuoy, Star } from 'lucide-react';
import { teacher } from '@/api';
import { Card, CardHeader, Muted } from '@/ui';
import { spotlight, STRONG_FROM, SUPPORT_BELOW, type SpotlightRow } from './spotlight';
import styles from './classes.module.css';

/** Students who need support and students doing well in one class, from their quiz averages. */
export function ClassSpotlight({ grade, group, locale }: { grade: number; group: string; locale: 'es' | 'en' }) {
  const es = locale === 'es';
  // No subject here: the backend renumbers quizzes whenever grade, group and subject come together.
  const history = useQuery({ queryKey: ['teacher', 'quiz-history', grade, group], queryFn: () => teacher.quizHistory({ grade, group }) });
  if (!history.isSuccess) return null;
  const { support, strong, scored } = spotlight(history.data.attempts, grade, group);
  const list = (rows: SpotlightRow[], tone: 'support' | 'strong') => <ul className={styles.spotList}>
    {rows.map((r) => <li key={r.id}>
      <Link to={`/docente/alumnos/${encodeURIComponent(r.id)}`} className={styles.nameLink}>{r.name}</Link>
      <span className={tone === 'support' ? styles.spotLow : styles.spotHigh}>{r.average}%</span>
      <Muted>{es ? `${r.quizzes} ${r.quizzes === 1 ? 'cuestionario' : 'cuestionarios'}` : `${r.quizzes} ${r.quizzes === 1 ? 'quiz' : 'quizzes'}`}</Muted>
    </li>)}
  </ul>;
  return (
    <Card>
      <CardHeader title={es ? 'Estudiantes en foco' : 'Student spotlight'} />
      {scored === 0 ? <Muted>{es ? 'Aparecerán aquí cuando tus estudiantes respondan cuestionarios.' : 'Students show up here once they answer quizzes.'}</Muted> : <div className={styles.spotGrid}>
        <section aria-labelledby="spot-support">
          <h3 id="spot-support" className={styles.spotHeading}><LifeBuoy size={16} aria-hidden /> {es ? 'Necesitan apoyo' : 'Need support'}</h3>
          {support.length ? list(support, 'support') : <Muted>{es ? `Nadie por debajo de ${SUPPORT_BELOW}%.` : `No one below ${SUPPORT_BELOW}%.`}</Muted>}
        </section>
        <section aria-labelledby="spot-strong">
          <h3 id="spot-strong" className={styles.spotHeading}><Star size={16} aria-hidden /> {es ? 'Van muy bien' : 'Doing great'}</h3>
          {strong.length ? list(strong, 'strong') : <Muted>{es ? `Nadie arriba de ${STRONG_FROM}% todavía.` : `No one at ${STRONG_FROM}% or above yet.`}</Muted>}
        </section>
      </div>}
    </Card>
  );
}
