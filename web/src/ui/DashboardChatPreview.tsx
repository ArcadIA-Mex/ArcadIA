import { useId } from 'react';
import { ArrowUp, Sparkles } from 'lucide-react';
import { useI18n } from '@/i18n';
import styles from './DashboardChatPreview.module.css';

export function DashboardChatPreview({ audience = 'student' }: { audience?: 'student' | 'teacher' }) {
  const titleId = useId();
  const noteId = useId();
  const { locale } = useI18n();
  const es = locale === 'es';
  const isTeacher = audience === 'teacher';
  const title = isTeacher
    ? (es ? '¿Qué te gustaría enseñar hoy?' : 'What would you like to teach today?')
    : (es ? '¿Qué te gustaría aprender hoy?' : 'What would you like to learn about today?');
  const placeholder = isTeacher
    ? (es ? 'Pregunta sobre una lección, actividad o tema…' : 'Ask about a lesson, activity, or topic…')
    : (es ? 'Escribe un tema o algo que te dé curiosidad…' : 'Ask about a topic or something you’re curious about…');
  return (
    <section className={styles.panel} aria-labelledby={titleId}>
      <div className={styles.header}>
        <span className={styles.identity}><span className={styles.icon}><Sparkles size={20} aria-hidden="true" /></span>ArcadIA</span>
        <span className={styles.preview}>{es ? 'Vista previa' : 'Chat preview'}</span>
      </div>
      <h2 id={titleId}>{title}</h2>
      <div className={styles.composer}>
        <textarea
          aria-label={es ? 'Tu pregunta' : 'Your question'}
          aria-describedby={noteId}
          placeholder={placeholder}
          rows={2}
        />
        <div className={styles.composerFooter}>
          <p id={noteId}>{es ? 'Próximamente podrás conversar con tu asistente.' : isTeacher ? 'Chat with your teaching assistant is coming soon.' : 'Chat with your learning assistant is coming soon.'}</p>
          <button type="button" disabled aria-label={es ? 'Enviar mensaje (próximamente)' : 'Send message (coming soon)'}><ArrowUp size={20} aria-hidden="true" /></button>
        </div>
      </div>
    </section>
  );
}
