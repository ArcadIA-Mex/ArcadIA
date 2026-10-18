import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { BookOpen, ChevronRight, ClipboardList, FolderOpen, Timer } from 'lucide-react';
import { UpcomingCard } from '@/features/home/TeacherSide';
import { MVP_MODE } from '@/lib/env';
import { useI18n } from '@/i18n';
import { Badge, HeroBand, PageColumns } from '@/ui';
import styles from './activities.module.css';

type Kind = { key: 'task' | 'assignment' | 'quiz' | 'exam'; to?: string; icon: ReactNode; tone: string };

const KINDS: Kind[] = [
  { key: 'task', to: '/docente/tareas/nueva', icon: <FolderOpen size={36} />, tone: 'mint' },
  { key: 'assignment', icon: <ClipboardList size={36} />, tone: 'lavender' },
  // Quizzes are not part of the live MVP yet; the mock and demo builds have them.
  { key: 'quiz', to: MVP_MODE ? undefined : '/docente/quizzes/nuevo', icon: <BookOpen size={36} />, tone: 'pink' },
  { key: 'exam', icon: <Timer size={36} />, tone: 'cream' },
];

/** Pick what to create (Figma "Nueva actividad" 490:552). */
export function NewActivityPage() {
  const { t } = useI18n();
  return (
    <>
      <HeroBand title={t('screens.activity.title')} subtitle={t('screens.activity.subtitle')} overlap={130} />
      <PageColumns
        main={
          <ul className={styles.kinds}>
            {KINDS.map(({ key, to, icon, tone }) => {
              const body = (
                <>
                  <span className={styles.kindIcon} aria-hidden>
                    {icon}
                  </span>
                  <span className={styles.kindText}>
                    <span className={styles.kindTitle}>{t(`screens.activity.${key}`)}</span>
                    <span className={styles.kindDesc}>{t(`screens.activity.${key}Text`)}</span>
                    {!to && <Badge tone="neutral">{t('soon.badge')}</Badge>}
                  </span>
                  {to && <ChevronRight size={26} className={styles.kindChevron} aria-hidden />}
                </>
              );
              return (
                <li key={key}>
                  {to ? (
                    <Link to={to} className={styles.kind} data-tone={tone}>
                      {body}
                    </Link>
                  ) : (
                    <div className={styles.kind} data-tone={tone} aria-disabled="true">
                      {body}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        }
        side={<UpcomingCard />}
      />
    </>
  );
}
