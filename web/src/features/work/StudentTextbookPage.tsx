import { useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, ArrowUp, BookOpen, Sparkles } from 'lucide-react';
import { student } from '@/api';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { Muted, QueryState, RichText, Switch, useThrottledCallback } from '@/ui';
import { useComposerKeyboard } from '@/features/chat/useComposerKeyboard';
import { MessageList } from '@/features/assistant/shared/MessageList';
import { StudentTurnBody, studentRequestError } from '@/features/assistant/student/StudentActionCard';
import { useStudentChat } from '@/features/assistant/student/useStudentChat';
import type { StudentAssistantTurn } from '@shared/assistant/studentContract';
import subjectChevron from '@/assets/figma/student-subject/subject-chevron.svg';
import styles from './studentTextbook.module.css';


export function StudentTextbookPage() {
  const {user}=useAuth();
  const {subject:rawSubject='',sectionId=''} = useParams();
  const subject = decodeURIComponent(rawSubject);
  return <TextbookReader key={`${user?.id}:${sectionId}`} subject={subject} sectionId={sectionId}/>;
}

function TextbookReader({subject,sectionId}:{subject:string;sectionId:string}) {
  const {t,locale}=useI18n(); const es=locale==='es';
  // The side panel is the student assistant, on this section: hints for open work, study tools, sources.
  // `textbook:<sectionId>` keeps finding the same conversation, on any device.
  const chat=useStudentChat({contextKey:`textbook:${sectionId}`,subject,sectionId});
  const [activePage,setActivePage]=useState(0);
  const [draft,setDraft]=useState('');
  const input=useRef<HTMLTextAreaElement>(null);
  const content=useQuery({queryKey:['student','textbook-section',sectionId],queryFn:()=>student.textbookSection(sectionId)});
  const toc=useQuery({queryKey:['student','toc',subject],queryFn:()=>student.toc(subject)});
  const selected=content.data?.section;
  const page=content.data?.pages[activePage];
  const entries=useMemo(()=>[...(toc.data??[])].sort((a,b)=>a.item_order-b.item_order),[toc.data]);
  const selectedIndex=entries.findIndex(item=>item.id===sectionId);
  function submit(text=draft){if(chat.send(text)){if(text===draft)setDraft('');input.current?.focus();}}
  // Enter, the send button, the starter prompts and suggestion chips share one throttle:
  // every send spends the daily quota, so a double press must send once.
  const send=useThrottledCallback((text?:string)=>submit(text));
  const keyboard=useComposerKeyboard(()=>send(),chat.busy);
  const goPage=(delta:number)=>setActivePage(index=>Math.max(0,Math.min((content.data?.pages.length??1)-1,index+delta)));
  const previous=selectedIndex>0?entries[selectedIndex-1]:null;
  const next=selectedIndex>=0&&selectedIndex<entries.length-1?entries[selectedIndex+1]:null;
  const pageNumber=page?.page??selected?.page_number;
  return <div className={styles.page}>
    <nav className={styles.breadcrumbs} aria-label={es?'Ruta de navegación':'Breadcrumb'}>
      <Link to="/estudiante/notas">{es?'Mis materias':'My subjects'}</Link><img src={subjectChevron} alt=""/><Link to={`/estudiante/materias/${encodeURIComponent(subject)}`}>{subject}</Link><img src={subjectChevron} alt=""/><span>{selected?.unit_name??(es?'Sección del libro':'Textbook section')}</span>
    </nav>
    <div className={styles.readerGrid}>
      <aside className={styles.index} aria-label={es?'Índice del libro':'Textbook index'}>
        <Link className={styles.subjectCard} to={`/estudiante/materias/${encodeURIComponent(subject)}`}><BookOpen size={24}/><strong>{subject}</strong></Link>
        {entries.map((entry,index)=><Link key={entry.id??entry.unit_name} aria-current={entry.id===sectionId?'page':undefined} className={styles.indexItem} to={`/estudiante/materias/${encodeURIComponent(subject)}/seccion/${encodeURIComponent(entry.id??'')}`}><span>{index+1}</span><strong>{entry.unit_name}</strong></Link>)}
      </aside>
      <main className={styles.book}>
        <header className={styles.chapter}>
          <small>{es?'Unidad':'Unit'} {selectedIndex+1}</small>
          <div><h1>{selected?.unit_name??(es?'Sección del libro':'Textbook section')}</h1><div className={styles.chapterNav}>
            <Link aria-disabled={!previous} tabIndex={previous?0:-1} to={previous?`/estudiante/materias/${encodeURIComponent(subject)}/seccion/${encodeURIComponent(previous.id??'')}`:'#'} aria-label={es?'Capítulo anterior':'Previous chapter'}><ArrowLeft/></Link>
            <span>{previous?selectedIndex+1:Math.max(1,selectedIndex+1)} / {entries.length}</span>
            <Link aria-disabled={!next} tabIndex={next?0:-1} to={next?`/estudiante/materias/${encodeURIComponent(subject)}/seccion/${encodeURIComponent(next.id??'')}`:'#'} aria-label={es?'Capítulo siguiente':'Next chapter'}><ArrowRight/></Link>
          </div></div>
        </header>
        <div className={styles.pageControls}>
          <span>{es?'Texto del libro':'Textbook text'}</span>
          <div><button onClick={()=>goPage(-1)} disabled={activePage===0} aria-label={es?'Página anterior':'Previous page'}><ArrowLeft size={18}/></button><strong>{pageNumber??'—'} / {content.data?.totalPages??'—'}</strong><button onClick={()=>goPage(1)} disabled={activePage>=(content.data?.pages.length??1)-1} aria-label={es?'Página siguiente':'Next page'}><ArrowRight size={18}/></button></div>
        </div>
        <section className={styles.paper} aria-label={es?'Contenido del capítulo':'Chapter content'}>
          <QueryState query={content} skeleton={<div className={styles.paperSkeleton}/>} >{data=>{
            const current=data.pages[activePage];
            return current?.content?.trim()?<><p className={styles.bookEyebrow}>{data.section.book_title} · {es?'Página':'Page'} {current.page}</p><h2>{data.section.unit_name}</h2><RichText text={current.content}/></>:<div className={styles.empty}><BookOpen size={32}/><h2>{es?'El texto de esta sección no está disponible todavía':'Text for this section is not available yet'}</h2><p>{es?'El índice está disponible, pero aún no se ha cargado el texto del libro.':'The chapter index is available, but the book text has not been added yet.'}</p></div>
          }}</QueryState>
        </section>
        <footer className={styles.paperFooter}>
          <span>{selected?.book_title}</span><div>{previous&&<Link to={`/estudiante/materias/${encodeURIComponent(subject)}/seccion/${encodeURIComponent(previous.id??'')}`}>{es?'Anterior':'Previous'}</Link>}{next&&<Link to={`/estudiante/materias/${encodeURIComponent(subject)}/seccion/${encodeURIComponent(next.id??'')}`}>{es?'Siguiente':'Next'}</Link>}</div>
        </footer>
      </main>
      <aside className={styles.assistant} aria-label={es?'Asistente de IA para esta sección':'AI assistant for this section'}>
        <header><h2>{es?'Asistente IA':'AI assistant'}</h2><span>{es?'Esta sección':'This section'}</span></header>
        {!chat.entries.length&&!chat.loading&&<div className={styles.prompts}>{(es?['Explícame esta sección paso a paso','Resume las ideas principales','Hazme tarjetas de repaso de esta sección','Quiero practicar con un cuestionario']:['Explain this section step by step','Summarize the key ideas','Make me flashcards for this section','I want to practice with a quiz']).map(text=><button key={text} onClick={()=>send(text)} disabled={chat.busy}><Sparkles size={15}/>{text}</button>)}</div>}
        {chat.loading && <p role="status">{es?'Cargando conversación…':'Loading conversation…'}</p>}
        {chat.failed && <div role="alert">{es?'No se pudo cargar la conversación.':'Could not load the conversation.'}<button onClick={chat.reload}>{es?'Reintentar':'Retry'}</button></div>}
        <div className={styles.conversation}>
          {!!chat.entries.length&&<MessageList<StudentAssistantTurn> entries={chat.entries} busy={chat.busy} onSend={send} onRetrySend={chat.retrySend}
            onRetryTurn={chat.retryTurn} retrying={chat.retrying} renderTurn={(turn,controls)=><StudentTurnBody turn={turn} {...controls}/>}
            requestError={error=>studentRequestError(t,error,locale)}/>}
          <Muted>{chat.used!==undefined&&chat.limit!==undefined&&t('studentAssistant.quota',{used:chat.used,limit:chat.limit})}</Muted>
          {chat.atLimit&&<p role="status">{t('studentAssistant.quotaFull')}</p>}
          <div/>
        </div>
        <div className={styles.composerArea}><form className={styles.composer} onSubmit={event=>{event.preventDefault();send();}}><textarea ref={input} value={draft} onChange={event=>setDraft(event.target.value)} {...keyboard} rows={2} maxLength={2000} placeholder={es?'Pregunta sobre esta sección…':'Ask about this section…'} aria-label={es?'Pregunta sobre esta sección':'Ask about this section'} disabled={chat.busy&&!chat.sending}/><button type="submit" aria-label={es?'Enviar pregunta':'Send question'} disabled={!draft.trim()||chat.busy}><ArrowUp size={20}/></button></form><span className={styles.externalToggle} title={t('studentAssistant.allowExternalHint')}><Switch label={t('studentAssistant.allowExternal')} checked={chat.allowExternal} onChange={event=>chat.setAllowExternal(event.target.checked)}/></span></div>
      </aside>
    </div>
  </div>;
}
