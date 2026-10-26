import { useNavigate } from 'react-router';
import { useComposerKeyboard } from '@/features/chat/useComposerKeyboard';
import { useId, useState } from 'react';
import { ArrowUp, Sparkles } from 'lucide-react';
import { useI18n } from '@/i18n';
import styles from './DashboardChatPreview.module.css';

export function DashboardChatPreview({ audience = 'student' }: { audience?: 'student' | 'teacher' }) {
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState('');
  function send() { if (audience === 'student' && prompt.trim()) navigate('/estudiante/agentes', {state:{prompt:prompt.trim()}}); }
  const keyboard = useComposerKeyboard(send, audience === 'teacher');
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
        <span className={styles.preview}>{isTeacher ? (es ? 'Vista previa' : 'Chat preview') : (es ? 'Asistente de aprendizaje' : 'Learning assistant')}</span>
      </div>
      <h2 id={titleId}>{title}</h2>
      <div className={styles.composer}>
        <textarea
          value={prompt} onChange={e=>setPrompt(e.target.value)} {...keyboard} maxLength={6000}
          aria-label={es ? 'Tu pregunta' : 'Your question'}
          aria-describedby={noteId}
          placeholder={placeholder}
          rows={2}
        />
        <div className={styles.composerFooter}>
          <p id={noteId}>{isTeacher ? (es ? 'Próximamente podrás conversar con tu asistente.' : 'Chat with your teaching assistant is coming soon.') : (es ? 'Envía tu pregunta para abrir el asistente.' : 'Send your question to open the assistant.')}</p>
          <button type="button" disabled={isTeacher || !prompt.trim()} onClick={send} aria-label={!isTeacher ? (es ? 'Enviar mensaje' : 'Send message') : es ? 'Enviar mensaje (próximamente)' : 'Send message (coming soon)'}><ArrowUp size={20} aria-hidden="true" /></button>
        </div>
      </div>
    </section>
  );
}
