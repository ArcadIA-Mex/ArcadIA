import { useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, ArrowUp, BookOpen, Copy, Sparkles } from 'lucide-react';
import { chats as chatsApi, messageForError, student, type AgentName, type AgentResponse } from '@/api';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { FormError, Muted, QueryState, RichText, Switch } from '@/ui';
import { useComposerKeyboard } from '@/features/chat/useComposerKeyboard';
import { useAllowExternal } from '@/features/chat/useAllowExternal';
import subjectChevron from '@/assets/figma/student-subject/subject-chevron.svg';
import styles from './studentTextbook.module.css';

type ChatMessage = {role:'user'|'assistant';text:string;sources?:AgentResponse['fuentes']};
const agentModes: Array<{id:AgentName;es:string;en:string}> = [
  {id:'explica',es:'Explica',en:'Explain'}, {id:'resumia',es:'Resume',en:'Summarize'},
  {id:'destaca',es:'Destaca',en:'Key ideas'}, {id:'busca',es:'Busca',en:'Search'},
];

export function StudentTextbookPage() {
  const {user}=useAuth();
  const {subject:rawSubject='',sectionId=''} = useParams();
  const subject = decodeURIComponent(rawSubject);
  return <TextbookReader key={`${user?.id}:${sectionId}`} subject={subject} sectionId={sectionId}/>;
}

function TextbookReader({subject,sectionId}:{subject:string;sectionId:string}) {
  const {locale,t}=useI18n(); const es=locale==='es';
  const qc=useQueryClient();
  const {user}=useAuth();
  const contextKey=`textbook:${sectionId}`;
  const cacheKey=['account-chat-context',user?.id,contextKey];
  const savedSummary=useQuery({queryKey:cacheKey,queryFn:()=>chatsApi.byContext(contextKey),refetchOnWindowFocus:false,staleTime:10_000});
  const savedChat=savedSummary.data;
  const threadQuery=useQuery({queryKey:['account-chat',user?.id,savedChat?.id],queryFn:()=>chatsApi.get(savedChat!.id),enabled:!!savedChat?.id,refetchOnWindowFocus:false,staleTime:10_000});
  const newChatId=useRef(crypto.randomUUID());
  const [activePage,setActivePage]=useState(0);
  const [mode,setMode]=useState<AgentName>('explica');
  const [draft,setDraft]=useState('');
  const [localMessages,setMessages]=useState<ChatMessage[] | null>(null);
  const messages=localMessages ?? threadQuery.data?.messages ?? [];
  const [error,setError]=useState<string|null>(null);
  const [allowExternal,setAllowExternal]=useAllowExternal(user?.id);
  const input=useRef<HTMLTextAreaElement>(null);
  const pending=useRef(false);
  const content=useQuery({queryKey:['student','textbook-section',sectionId],queryFn:()=>student.textbookSection(sectionId)});
  const toc=useQuery({queryKey:['student','toc',subject],queryFn:()=>student.toc(subject)});
  const limits=useQuery({queryKey:['student','limits'],queryFn:student.limits});
  const selected=content.data?.section;
  const page=content.data?.pages[activePage];
  const entries=useMemo(()=>[...(toc.data??[])].sort((a,b)=>a.item_order-b.item_order),[toc.data]);
  const selectedIndex=entries.findIndex(item=>item.id===sectionId);
  const ask=useMutation({
    mutationFn:(prompt:string)=>student.agent(mode,prompt,{chatId:savedChat?.id ?? newChatId.current,contextKey,book:selected?.book_title,subject,sectionId,topic:selected?.unit_name,language:locale,allowExternal,conversation:messages.slice(-6).map(m=>({role:m.role,text:m.text}))}),
    onSuccess:(response)=>{
      if(response.chat) {
        setMessages(response.chat.messages);
        qc.setQueryData(cacheKey,{id:response.chat.id,title:response.chat.title,agent:response.chat.agent,contextKey:response.chat.contextKey,subject:response.chat.subject,sectionId:response.chat.sectionId,book:response.chat.book,updatedAt:response.chat.updatedAt});
        qc.setQueryData(['account-chat',user?.id,response.chat.id],response.chat);
        void qc.invalidateQueries({queryKey:['account-chats',user?.id]});
      } else setMessages(all=>[...(all ?? messages),{role:'assistant',text:response.respuesta,sources:response.fuentes??(response.fuente?[response.fuente]:[])}]);
      if(response.externalBlocked){setError(t('chat.externalBlocked'));}
      else if(response.outOfScope){setError(es?'Esta pregunta no se puede responder con los materiales de la clase. No se utilizó ninguna consulta.':'This question cannot be answered within the class materials. No question was used.');}
      else setError(null);
      void qc.invalidateQueries({queryKey:['student','limits']});
      setDraft('');
    },
    onError:(e,prompt)=>{setMessages(all=>(all ?? messages).slice(0,-1));setError(messageForError(e,es?'No se pudo enviar la pregunta.':'Could not send the question.'));setDraft(prompt);},
    onSettled:()=>{pending.current=false;input.current?.focus();}
  });
  function submit(text=draft){const prompt=text.trim();if(!prompt||pending.current||savedSummary.isPending||savedSummary.isError||!!savedChat&&(threadQuery.isPending||threadQuery.isError)||limits.data?.isEnabled===false)return;pending.current=true;setError(null);setMessages(all=>[...(all ?? messages),{role:'user',text:prompt}]);setDraft('');ask.mutate(prompt);}
  const keyboard=useComposerKeyboard(()=>submit(),ask.isPending||limits.data?.isEnabled===false);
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
        <div className={styles.modeList}>{agentModes.map(item=><button key={item.id} aria-pressed={mode===item.id} onClick={()=>setMode(item.id)}>{item.id==='explica'?<Sparkles size={19}/>:<span className={styles.modeMark}>{item.en[0]}</span>}<strong>{es?item.es:item.en}</strong></button>)}</div>
        {!messages.length&&<div className={styles.prompts}>{(es?['Explícame esta sección paso a paso','Resume las ideas principales','Hazme una pregunta de práctica']:['Explain this section step by step','Summarize the key ideas','Give me a practice question']).map(text=><button key={text} onClick={()=>submit(text)}><Sparkles size={15}/>{text}</button>)}</div>}
        {(savedSummary.isPending||!!savedChat&&threadQuery.isPending) && <p role="status">{es?'Cargando conversación…':'Loading conversation…'}</p>}
        {(savedSummary.isError||threadQuery.isError) && <div role="alert">{es?'No se pudo cargar la conversación.':'Could not load the conversation.'}<button onClick={()=>void (threadQuery.isError?threadQuery.refetch():savedSummary.refetch())}>{es?'Reintentar':'Retry'}</button></div>}
        <div className={styles.conversation} role="log" aria-label={es?'Conversación':'Conversation'}>
          {messages.map((message,index)=><article key={index} className={message.role==='user'?styles.userBubble:styles.answerBubble}><strong>{message.role==='user'?(es?'Tú':'You'):'ArcadIA'}</strong><RichText text={message.text}/>{message.sources?.length?<small>{message.sources.map(source=>source.externa?t('chat.externalSource'):`${source.libro}${source.pagina? ` · p. ${source.pagina}`:''}`).join(' · ')}</small>:null}{message.sources?.some(source=>source.externa)&&<small role="note">{t('chat.externalDisclaimer')}</small>}{message.role==='assistant'&&<button className={styles.copy} onClick={()=>void navigator.clipboard?.writeText(message.text)} aria-label={es?'Copiar respuesta':'Copy response'}><Copy size={16}/></button>}</article>)}
          <Muted>{limits.data&&`${limits.data.promptsUsedToday} / ${limits.data.dailyLimit} ${es?'consultas hoy':'questions today'}`}</Muted>
          <div/>
        </div>
        <div className={styles.composerArea}><FormError>{error}</FormError><form className={styles.composer} onSubmit={event=>{event.preventDefault();submit();}}><textarea ref={input} value={draft} onChange={event=>setDraft(event.target.value)} {...keyboard} rows={2} maxLength={6000} placeholder={es?'Pregunta sobre esta sección…':'Ask about this section…'} aria-label={es?'Pregunta sobre esta sección':'Ask about this section'} disabled={ask.isPending||limits.data?.isEnabled===false}/><button type="submit" aria-label={es?'Enviar pregunta':'Send question'} disabled={!draft.trim()||ask.isPending||(savedSummary.isPending||!!savedChat&&threadQuery.isPending)||(savedSummary.isError||threadQuery.isError)||limits.data?.isEnabled===false}><ArrowUp size={20}/></button></form><span className={styles.externalToggle} title={t('chat.allowExternalHint')}><Switch label={t('chat.allowExternal')} checked={allowExternal} onChange={event=>setAllowExternal(event.target.checked)}/></span></div>
      </aside>
    </div>
  </div>;
}
