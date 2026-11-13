import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams, useParams } from 'react-router';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, MessageSquare, Plus, Sparkles } from 'lucide-react';
import { student, teacher, chats as chatsApi, messageForError, type AgentName, type SavedChat, type ChatSummary, type ChatPage } from '@/api';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { FormError, RichText, Switch } from '@/ui';
import { useComposerKeyboard } from './useComposerKeyboard';
import { useAllowExternal } from './useAllowExternal';
import s from './studentChat.module.css';

type Chat = SavedChat;
type ChatListItem = ChatSummary & {persisted?:boolean};
const EMPTY_CHATS: Chat[] = [];
const agents: {id:AgentName; en:string; es:string}[] = [
  {id:'explica',en:'Explain',es:'Explica'}, {id:'resumia',en:'Summarize',es:'Resume'},
  {id:'destaca',en:'Key ideas',es:'Ideas clave'}, {id:'planifica',en:'Study plan',es:'Plan de estudio'}, {id:'busca',en:'Search',es:'Busca'},
];
const agentAliases: Record<string, AgentName> = { explain:'explica', summarize:'resumia', highlight:'destaca', plan:'planifica', search:'busca' };
function resolveAgent(value: string | null | undefined): AgentName {
  if (!value) return 'explica';
  return agentAliases[value] ?? (agents.some(agent => agent.id === value) ? value as AgentName : 'explica');
}
export function StudentChatPage() {
  const {user} = useAuth();
  return <ChatWorkspace key={user?.id} />;
}
function ChatWorkspace() {
  const {user} = useAuth();
  const {locale,t} = useI18n(); const es = locale === 'es'; const isTeacher = user?.role === 'docente';
  const [params] = useSearchParams(); const route = useParams();
  const location = useLocation(); const navigate = useNavigate(); const qc = useQueryClient();
  const cacheKey = useMemo(()=>['account-chats',user?.id],[user?.id]);
  const savedChats = useInfiniteQuery({queryKey:cacheKey,initialPageParam:0,queryFn:({pageParam})=>chatsApi.list(pageParam),getNextPageParam:page=>page.nextOffset ?? undefined,refetchOnWindowFocus:false,staleTime:10_000});
  const chats:ChatListItem[] = savedChats.data?.pages.flatMap(page=>page.items) ?? EMPTY_CHATS;
  const setChats = useCallback((update:(all:ChatListItem[])=>ChatListItem[]) => qc.setQueryData<{pages:ChatPage[];pageParams:number[]}>(cacheKey,data=>{
    if(!data)return data;
    const all=update(data.pages.flatMap(page=>page.items));
    return {...data,pages:data.pages.map((page,index)=>({...page,items:all.slice(index*25,(index+1)*25)}))};
  }),[qc,cacheKey]);
  const [active,setActive] = useState<string | null | undefined>(()=>{
    const hasIncomingContext = route.agent || params.size || (location.state as {prompt?:string} | null)?.prompt;
    return isTeacher && !hasIncomingContext ? undefined : null;
  });
  const [draft,setDraft] = useState('');
  const [allowExternal,setAllowExternal] = useAllowExternal(user?.id);
  const [agent,setAgent] = useState<AgentName>(() => resolveAgent(route.agent ?? params.get('agent')));
  const [subject,setSubject] = useState(params.get('subject') ?? '');
  const [book,setBook] = useState('');
  const [sectionId,setSectionId] = useState('');
  const [classId,setClassId] = useState('');
  const classes = useQuery({queryKey:['teacher','classes'],queryFn:teacher.classes,enabled:isTeacher});
  const books = useQuery({queryKey:['student','books'],queryFn:student.books,enabled:!isTeacher});
  const chatSummary = active === undefined ? chats[0] : chats.find(c => c.id === active);
  const threadQuery=useQuery({queryKey:['account-chat',user?.id,chatSummary?.id],queryFn:()=>chatsApi.get(chatSummary!.id),enabled:!!chatSummary?.id&&chatSummary.persisted!==false,refetchOnWindowFocus:false,staleTime:10_000});
  const chat = chatSummary ? (threadQuery.data?.id===chatSummary.id ? threadQuery.data : {...chatSummary,messages:[]}) : undefined;
  const currentAgent = chat?.agent ?? agent;
  const currentSubject = subject;
  const currentBook = book;
  const currentSectionId = sectionId;
  const currentClassId = chat?.classId ?? classId;
  const sections = useQuery({queryKey:['student','book-sections',currentBook],queryFn:()=>student.tocByBook(currentBook),enabled:!!currentBook});
  const input = useRef<HTMLTextAreaElement>(null); const bottom = useRef<HTMLDivElement>(null);
  const handedOff = useRef(false); const sending = useRef(false);
  const limits = useQuery({queryKey:['student','limits'],queryFn:student.limits,enabled:!isTeacher});
  const history = useQuery({queryKey:['student','history'],queryFn:student.history,enabled:!isTeacher});
  const [referenceChatId, setReferenceChatId] = useState<string>();
  if (chatSummary && referenceChatId !== chatSummary.id) {
    setReferenceChatId(chatSummary.id);
    setSectionId(chatSummary.sectionId ?? '');
    setBook(chatSummary.book ?? '');
    setSubject(chatSummary.subject ?? '');
  }
  const monitoring = useQuery({queryKey:['teacher','monitor','assistant',currentClassId],queryFn:()=>teacher.monitor({classId:currentClassId,limit:100}),enabled:isTeacher&&!!currentClassId,refetchInterval:30_000});
  const commonQuestions = useMemo(() => {
    const groups = new Map<string,{prompt:string;count:number}>();
    for (const row of monitoring.data ?? []) {
      const key=row.prompt.toLocaleLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
      if(!key) continue;
      const group=groups.get(key);
      if(group) group.count++;
      else groups.set(key,{prompt:row.prompt,count:1});
    }
    return [...groups.values()].sort((a,b)=>b.count-a.count).slice(0,3);
  },[monitoring.data]);
  const unavailable = savedChats.isPending || savedChats.isError || !!chatSummary && chatSummary.persisted!==false && (threadQuery.isPending || threadQuery.isError) || (!isTeacher && limits.data?.isEnabled === false);
  const send = useMutation({
    mutationFn: ({prompt,thread}:{prompt:string;thread:Chat}) => {
      const options = {chatId:thread.id,contextKey:thread.contextKey,book:thread.book,subject:thread.subject,sectionId:thread.sectionId,language:locale,conversation:thread.messages.slice(-6).map(m=>({role:m.role,text:m.text.slice(0,6000)})),topic:thread.topic || undefined,classId:thread.classId || undefined};
      return isTeacher ? teacher.agent(thread.agent,prompt,options) : student.agent(thread.agent,prompt,{...options,allowExternal});
    },
    onSuccess: async (response,{prompt,thread}) => {
      const saved=response.chat ?? {...thread,messages:[...thread.messages,{role:'user' as const,text:prompt},{role:'assistant' as const,text:response.respuesta,sources:response.fuentes ?? (response.fuente ? [response.fuente] : [])}]};
      await qc.cancelQueries({queryKey:['account-chat',user?.id,thread.id]});
      qc.setQueryData(['account-chat',user?.id,thread.id],saved);
      await qc.cancelQueries({queryKey:cacheKey});
      const summary:ChatListItem={...saved,persisted:true};
      setChats(all => [summary,...all.filter(c=>c.id!==thread.id)]);
      void qc.invalidateQueries({queryKey:['student','limits']}); void qc.invalidateQueries({queryKey:['student','history']});
    },
    onError: (_error,{prompt,thread}) => {
      if(!thread.messages.length) setChats(all=>all.filter(c=>c.id!==thread.id)); setDraft(prompt);
    },
    onSettled: () => { sending.current = false; input.current?.focus(); },
  });
  function submit(value = draft) {
    const prompt = value.trim();
    if (!prompt || sending.current || unavailable || (isTeacher && !currentClassId)) return;
    sending.current = true;
    const thread = chat ? {...chat,subject:currentSubject,sectionId:currentSectionId,book:currentBook} : {id:crypto.randomUUID(),title:prompt.slice(0,70),agent:currentAgent,subject:currentSubject,sectionId:currentSectionId,book:currentBook,classId:currentClassId,topic:params.get('topic') || undefined,messages:[]};
    if(!chatSummary) setChats(all=>[{...thread,persisted:false},...all]);
    setActive(thread.id); setDraft(''); send.mutate({prompt,thread});
  }
  const keyboard = useComposerKeyboard(() => submit(), send.isPending || unavailable);
  useEffect(() => {
    const prompt = (location.state as {prompt?:string} | null)?.prompt;
    if (prompt && !handedOff.current && !unavailable) { handedOff.current = true; navigate(location.pathname + location.search,{replace:true,state:null}); submit(prompt); }
  // This handoff runs once for a navigation prompt; handedOff prevents repeat submits.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[location.state,unavailable]);
  useEffect(() => { bottom.current?.scrollIntoView?.({block:'nearest'}); },[chats,send.isPending]);
  function newChat() { setActive(null);setDraft('');send.reset();input.current?.focus(); }
  return <div className={s.page}><div className={s.shell}>
    <aside className={s.sidebar} aria-label={es ? 'Conversaciones' : 'Conversations'}>
      <button className={s.newChat} onClick={newChat} disabled={send.isPending}><Plus size={18}/>{es ? 'Nueva conversación' : 'New chat'}</button>
      {savedChats.isPending && <p role="status">{es?'Cargando conversaciones…':'Loading chats…'}</p>}
      {savedChats.isError && <div role="alert"><p>{es?'No se pudieron cargar tus conversaciones.':'Could not load your chats.'}</p><button onClick={()=>void savedChats.refetch()}>{es?'Reintentar':'Retry'}</button></div>}
      {!!chatSummary && threadQuery.isError && <div role="alert"><p>{es?'No se pudo cargar la conversación.':'Could not load the conversation.'}</p><button onClick={()=>void threadQuery.refetch()}>{es?'Reintentar':'Retry'}</button></div>}
      <h2>{es ? 'Conversaciones' : 'Chats'}</h2>
      {!chats.length && <p>{es ? 'Tus conversaciones se guardan en tu cuenta.' : 'Your chats are saved to your account.'}</p>}
      {chats.map(c => <button className={s.chatLink} aria-current={chat?.id === c.id ? 'true' : undefined} key={c.id} disabled={send.isPending} onClick={() => {setActive(c.id);setAgent(c.agent);setSubject(c.subject);setBook(c.book ?? '');setSectionId(c.sectionId ?? '');setClassId(c.classId ?? '');setDraft('');send.reset();}}><MessageSquare size={16}/><span>{c.title}</span></button>)}
      {savedChats.hasNextPage && <button disabled={savedChats.isFetchingNextPage} onClick={()=>void savedChats.fetchNextPage()}>{savedChats.isFetchingNextPage?(es?'Cargando…':'Loading…'):(es?'Ver conversaciones anteriores':'Load older chats')}</button>}
      {!!history.data?.length && <><h2>{es ? 'Consultas recientes' : 'Recent questions'}</h2>{history.data.slice(0,6).map(h => <button key={h.id} className={s.chatLink} disabled={send.isPending} onClick={() => {newChat();setDraft(h.prompt);setSubject(h.subject ?? '');setAgent(agents.find(a=>a.id===h.agent)?.id ?? 'explica');}}><MessageSquare size={16}/><span>{h.prompt}</span></button>)}</>}
    </aside>
    <section className={s.main} aria-label={es ? (isTeacher?'Asistente docente':'Asistente de aprendizaje') : (isTeacher?'Teacher assistant':'Learning assistant')}>
      <header className={s.toolbar}><strong><Sparkles size={20}/> ArcadIA</strong><label>{es ? 'Asistente' : 'Assistant'}<select aria-label={es ? 'Asistente' : 'Assistant'} value={currentAgent} disabled={send.isPending || !!chat} onChange={e=>setAgent(e.target.value as AgentName)}>{agents.map(a=><option key={a.id} value={a.id}>{es?a.es:a.en}</option>)}</select></label></header>
      <div className={s.reference}>
        {isTeacher ? <label>{es?'Clase':'Class'}<select aria-label={es?'Clase':'Class'} value={currentClassId} disabled={send.isPending || !!chat} onChange={e=>{const cls=classes.data?.find(c=>c.id===e.target.value);setClassId(e.target.value);setSubject(cls?.subject ?? '');}}><option value="">{es?'Selecciona una clase':'Choose a class'}</option>{classes.data?.map(c=><option key={c.id} value={c.id}>{c.subject} · {c.grade}° · {c.group_name}</option>)}</select></label> : <><label>{es?'Libro de texto':'Textbook'}<select aria-label={es?'Libro de texto':'Textbook'} value={currentBook} disabled={send.isPending} onChange={e=>{setBook(e.target.value);setSectionId('');setSubject(books.data?.find(b=>b.book_title===e.target.value)?.subject ?? '');}}><option value="">{es?'Selecciona un libro (opcional)':'Choose a textbook (optional)'}</option>{books.data?.map(b=><option key={b.file_name} value={b.book_title}>{b.book_title}</option>)}</select></label>
        <label>{es?'Sección del libro':'Textbook section'}<select aria-label={es?'Sección del libro':'Textbook section'} value={currentSectionId} disabled={!currentBook || sections.isPending || send.isPending} onChange={e=>setSectionId(e.target.value)}><option value="">{es?'Selecciona una sección':'Choose a section'}</option>{sections.data?.filter(unit=>unit.id).map(unit=><option key={unit.id} value={unit.id}>{unit.unit_name}{unit.page_number ? ` · p. ${unit.page_number}` : ''}</option>)}</select></label>
        {(books.error || sections.error) && <FormError>{es?'No se pudieron cargar las referencias. Intenta de nuevo.':'Could not load textbook references. Try again.'}</FormError>}
        {currentBook && !currentSectionId && <small>{es?'Elige una sección para adjuntarla a tu pregunta.':'Choose a section to reference it in your question.'}</small>}</>}
      </div>
      {isTeacher&&currentClassId&&<details className={s.monitoring}>
        <summary>{es?'Preguntas de estudiantes':'Student questions'}<span>{monitoring.data?.length??0}</span></summary>
        {monitoring.isPending?<p>{es?'Cargando actividad…':'Loading activity…'}</p>:monitoring.error?<p role="alert">{es?'No se pudo cargar el monitoreo.':'Could not load student monitoring.'}</p>:!monitoring.data?.length?<p>{es?'Aún no hay preguntas de estudiantes para esta clase.':'There are no student questions for this class yet.'}</p>:<div className={s.monitoringGrid}>
          <section><h2>{es?'Más frecuentes':'Most common'}</h2><ol>{commonQuestions.map(item=><li key={item.prompt}><span>{item.prompt}</span><strong>{item.count}×</strong></li>)}</ol></section>
          <section><h2>{es?'Recientes':'Recent'}</h2><ul>{monitoring.data.slice(0,5).map(row=><li key={row.id}><span>{row.prompt}</span><small>{row.nombre} {row.apellido}</small></li>)}</ul></section>
        </div>}
      </details>}
      <div className={s.messages}>
        {chatSummary && threadQuery.isPending && <p role="status">{es?'Cargando conversación…':'Loading conversation…'}</p>}
        {!chat?.messages.length ? <div className={s.welcome}><span className={s.mark}><Sparkles size={38}/></span><h1>{isTeacher ? (es?'¿Qué te gustaría preparar hoy?':'What would you like to work on today?') : (es ? '¿Qué te gustaría aprender hoy?' : 'What would you like to learn about today?')}</h1><p>{subject || (es ? 'Explora, pregunta y aprende a tu ritmo.' : 'Explore, ask questions, and learn at your own pace.')}</p><div className={s.suggestions}>{(es?['Explícame un tema paso a paso','Ayúdame a repasar','Prepara un plan de estudio']:['Explain a topic step by step','Help me revise','Create a study plan']).map(text=><button key={text} onClick={()=>{setDraft(text);input.current?.focus();}}>{text}</button>)}</div></div> : <div role="log" aria-label={es ? 'Mensajes' : 'Messages'}>{chat.messages.map((m,i)=><article key={i} className={m.role === 'user' ? s.userMessage : s.answer}><strong>{m.role === 'user' ? (es?'Tú':'You') : 'ArcadIA'}</strong><RichText text={m.text}/>{!!m.sources?.length && <small>{es?'Fuentes':'Sources'}: {m.sources.map(f=>f.externa ? t('chat.externalSource') : `${f.libro}${f.pagina ? ` · p. ${f.pagina}` : ''}`).join('; ')}</small>}{m.sources?.some(f=>f.externa) && <small role="note">{t('chat.externalDisclaimer')}</small>}</article>)}</div>}
        {send.isPending && <p role="status">{es ? 'ArcadIA está pensando…' : 'ArcadIA is thinking…'}</p>}<div ref={bottom}/>
      </div>
      <div className={s.composerArea}><FormError>{send.error ? messageForError(send.error,t('errors.generic')) : (!isTeacher && limits.data?.isEnabled === false) ? (es?'Tu profesor ha desactivado temporalmente el asistente.':'Your teacher has temporarily disabled the assistant.') : null}</FormError>
        <form className={s.composer} onSubmit={e=>{e.preventDefault();submit();}}><textarea ref={input} value={draft} onChange={e=>setDraft(e.target.value)} {...keyboard} maxLength={6000} rows={3} aria-label={es?'Tu pregunta':'Your question'} placeholder={es?'Pregunta a ArcadIA…':'Message ArcadIA…'} disabled={send.isPending || (!isTeacher && limits.data?.isEnabled === false)}/><div className={s.composerFooter}><small>{es?'Mayús + Enter para una nueva línea':'Shift + Enter for a new line'}</small><div className={s.composerActions}>{!isTeacher && <span className={s.externalToggle} title={t('chat.allowExternalHint')}><Switch label={t('chat.allowExternal')} checked={allowExternal} onChange={e=>setAllowExternal(e.target.checked)}/></span>}<button type="submit" disabled={!draft.trim() || send.isPending || unavailable || (isTeacher && !currentClassId)} aria-label={es?'Enviar mensaje':'Send message'}><ArrowUp size={21}/></button></div></div></form>
        <footer className={s.footer}>{!isTeacher && limits.data && <span>{limits.data.promptsUsedToday} / {limits.data.dailyLimit} {es?'consultas hoy':'questions today'}</span>}<a href="https://github.com/LibreChat-AI/LibreChat" target="_blank" rel="noreferrer">{es?'Inspirado en LibreChat':'Inspired by LibreChat'}</a><a href="/licenses/LibreChat-MIT.txt" target="_blank" rel="noreferrer">MIT</a></footer>
      </div>
    </section>
  </div></div>;
}
