import { useNavigate } from 'react-router';
import { useComposerKeyboard } from '@/features/chat/useComposerKeyboard';
import { useId, useState } from 'react';
import { ArrowUp, Sparkles } from 'lucide-react';
import { useI18n } from '@/i18n';
import arcadiaCharacter from '@/assets/brand/arcadia-character.svg';
import arcadiaLogo from '@/assets/brand/arcadia-logo.svg';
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
        {isTeacher
          ? <span className={styles.identity}><span className={styles.icon}><FilledSparkles /></span><img className={styles.logo} src={arcadiaLogo} alt="ArcadIA" width={88} height={22} /></span>
          : <span className={styles.identity}><span className={styles.icon}><Sparkles size={20} aria-hidden="true" /></span>ArcadIA</span>}
        <span className={styles.headerEnd}>
          <span className={styles.preview}>{isTeacher ? (es ? 'Vista previa' : 'Chat preview') : (es ? 'Asistente de aprendizaje' : 'Learning assistant')}</span>
          {isTeacher && <img className={styles.character} src={arcadiaCharacter} alt="" width={45} height={56} />}
        </span>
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

/** Two solid four-point stars: the filled version of the AI sparkle icon. */
function FilledSparkles() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="#3f8f63" aria-hidden="true" focusable="false">
      <path d="M9 1Q10.44 7.56 17 9Q10.44 10.44 9 17Q7.56 10.44 1 9Q7.56 7.56 9 1ZM17.5 12Q18.49 16.51 23 17.5Q18.49 18.49 17.5 23Q16.51 18.49 12 17.5Q16.51 16.51 17.5 12Z" />
    </svg>
  );
}
