import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, MessageSquare, Plus, Sparkles } from 'lucide-react';
import { student, messageForError, type AgentName, type AgentResponse } from '@/api';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { FormError, RichText } from '@/ui';
import { useComposerKeyboard } from './useComposerKeyboard';
import s from './studentChat.module.css';

type Message = { role: 'user' | 'assistant'; text: string; sources?: AgentResponse['fuentes'] };
type Chat = { id: string; title: string; subject: string; agent: AgentName; messages: Message[] };
const agents: {id:AgentName; en:string; es:string}[] = [
  {id:'explica',en:'Explain',es:'Explica'}, {id:'resumia',en:'Summarize',es:'Resume'},
  {id:'destaca',en:'Key ideas',es:'Ideas clave'}, {id:'planifica',en:'Study plan',es:'Plan de estudio'}, {id:'busca',en:'Search',es:'Busca'},
];
export function StudentChatPage() {
  const {user} = useAuth();
  return <ChatWorkspace key={user?.id} />;
}
function ChatWorkspace() {
  const {user} = useAuth();
  const {locale,t} = useI18n(); const es = locale === 'es';
  const [params] = useSearchParams(); const route = useParams();
  const location = useLocation(); const navigate = useNavigate(); const qc = useQueryClient();
  const cacheKey = ['student-chat-session', user?.id];
  const [chats,setChats] = useState<Chat[]>(() => qc.getQueryData<Chat[]>(cacheKey) ?? []);
  const [active,setActive] = useState<string | null>(null);
  const [draft,setDraft] = useState('');
  const [agent,setAgent] = useState<AgentName>(() => agents.find(a => a.id === (route.agent ?? params.get('agent')))?.id ?? 'explica');
  const [subject,setSubject] = useState(params.get('subject') ?? '');
  const chat = chats.find(c => c.id === active);
  const input = useRef<HTMLTextAreaElement>(null); const bottom = useRef<HTMLDivElement>(null);
  const handedOff = useRef(false); const sending = useRef(false);
  const limits = useQuery({queryKey:['student','limits'],queryFn:student.limits});
  const history = useQuery({queryKey:['student','history'],queryFn:student.history});
  const unavailable = limits.data?.isEnabled === false;
  const send = useMutation({
    mutationFn: ({prompt,thread}:{prompt:string;thread:Chat}) => {
      const context = thread.messages.slice(-6).map(m => `${m.role === 'user' ? 'Student' : 'Assistant'}: ${m.text.slice(0,6000)}`).join('\n\n');
      return student.agent(thread.agent, context ? `Previous conversation:\n${context}\n\nStudent's new question: ${prompt}` : prompt, {subject:thread.subject || undefined,topic:params.get('topic') || undefined});
    },
    onSuccess: (response,{thread}) => {
      setChats(all => all.map(c => c.id === thread.id ? {...c,messages:[...c.messages,{role:'assistant',text:response.respuesta,sources:response.fuentes ?? (response.fuente ? [response.fuente] : [])}]} : c));
      void qc.invalidateQueries({queryKey:['student','limits']}); void qc.invalidateQueries({queryKey:['student','history']});
    },
    onError: (_error,{prompt,thread}) => {
      setChats(all => all.map(c => c.id === thread.id ? {...c,messages:c.messages.slice(0,-1)} : c)); setDraft(prompt);
    },
    onSettled: () => { sending.current = false; input.current?.focus(); },
  });
  function submit(value = draft) {
    const prompt = value.trim();
    if (!prompt || sending.current || unavailable) return;
    sending.current = true;
    const thread = chat ?? {id:crypto.randomUUID(),title:prompt.slice(0,70),agent,subject,messages:[]};
    setChats(all => chat ? all.map(c => c.id === thread.id ? {...c,messages:[...c.messages,{role:'user' as const,text:prompt}]} : c) : [{...thread,messages:[{role:'user' as const,text:prompt}]},...all].slice(0,30));
    setActive(thread.id); setDraft(''); send.mutate({prompt,thread});
  }
  const keyboard = useComposerKeyboard(() => submit(), send.isPending || unavailable);
  useEffect(() => { qc.setQueryData(cacheKey,chats); },[chats,qc,user?.id]);
  useEffect(() => {
    const prompt = (location.state as {prompt?:string} | null)?.prompt;
    if (prompt && !handedOff.current) { handedOff.current = true; navigate(location.pathname + location.search,{replace:true,state:null}); submit(prompt); }
  },[location.state]);
  useEffect(() => { bottom.current?.scrollIntoView?.({block:'nearest'}); },[chats,send.isPending]);
  function newChat() { setActive(null);setDraft('');send.reset();input.current?.focus(); }
  return <div className={s.page}><div className={s.shell}>
    <aside className={s.sidebar} aria-label={es ? 'Conversaciones' : 'Conversations'}>
      <button className={s.newChat} onClick={newChat} disabled={send.isPending}><Plus size={18}/>{es ? 'Nueva conversación' : 'New chat'}</button>
      <h2>{es ? 'Conversaciones' : 'Chats'}</h2>
      {!chats.length && <p>{es ? 'Tus conversaciones aparecerán aquí durante esta sesión.' : 'Your chats will appear here during this session.'}</p>}
      {chats.map(c => <button className={s.chatLink} aria-current={active === c.id ? 'true' : undefined} key={c.id} disabled={send.isPending} onClick={() => {setActive(c.id);setAgent(c.agent);setSubject(c.subject);setDraft('');send.reset();}}><MessageSquare size={16}/><span>{c.title}</span></button>)}
      {!!history.data?.length && <><h2>{es ? 'Consultas recientes' : 'Recent questions'}</h2>{history.data.slice(0,6).map(h => <button key={h.id} className={s.chatLink} disabled={send.isPending} onClick={() => {newChat();setDraft(h.prompt);setSubject(h.subject ?? '');setAgent(agents.find(a=>a.id===h.agent)?.id ?? 'explica');}}><MessageSquare size={16}/><span>{h.prompt}</span></button>)}</>}
    </aside>
    <section className={s.main} aria-label={es ? 'Asistente de aprendizaje' : 'Learning assistant'}>
      <header className={s.toolbar}><strong><Sparkles size={20}/> ArcadIA</strong><label>{es ? 'Asistente' : 'Assistant'}<select aria-label={es ? 'Asistente' : 'Assistant'} value={agent} disabled={send.isPending || !!chat} onChange={e=>setAgent(e.target.value as AgentName)}>{agents.map(a=><option key={a.id} value={a.id}>{es?a.es:a.en}</option>)}</select></label></header>
      <div className={s.messages}>
        {!chat?.messages.length ? <div className={s.welcome}><span className={s.mark}><Sparkles size={38}/></span><h1>{es ? '¿Qué te gustaría aprender hoy?' : 'What would you like to learn about today?'}</h1><p>{subject || (es ? 'Explora, pregunta y aprende a tu ritmo.' : 'Explore, ask questions, and learn at your own pace.')}</p><div className={s.suggestions}>{(es?['Explícame un tema paso a paso','Ayúdame a repasar','Prepara un plan de estudio']:['Explain a topic step by step','Help me revise','Create a study plan']).map(text=><button key={text} onClick={()=>{setDraft(text);input.current?.focus();}}>{text}</button>)}</div></div> : <div role="log" aria-label={es ? 'Mensajes' : 'Messages'}>{chat.messages.map((m,i)=><article key={i} className={m.role === 'user' ? s.userMessage : s.answer}><strong>{m.role === 'user' ? (es?'Tú':'You') : 'ArcadIA'}</strong><RichText text={m.text}/>{!!m.sources?.length && <small>{es?'Fuentes':'Sources'}: {m.sources.map(f=>`${f.libro}${f.pagina ? ` · p. ${f.pagina}` : ''}`).join('; ')}</small>}</article>)}</div>}
        {send.isPending && <p role="status">{es ? 'ArcadIA está pensando…' : 'ArcadIA is thinking…'}</p>}<div ref={bottom}/>
      </div>
      <div className={s.composerArea}><FormError>{send.error ? messageForError(send.error,t('errors.generic')) : unavailable ? (es?'Tu profesor ha desactivado temporalmente el asistente.':'Your teacher has temporarily disabled the assistant.') : null}</FormError>
        <form className={s.composer} onSubmit={e=>{e.preventDefault();submit();}}><textarea ref={input} value={draft} onChange={e=>setDraft(e.target.value)} {...keyboard} maxLength={6000} rows={3} aria-label={es?'Tu pregunta':'Your question'} placeholder={es?'Pregunta a ArcadIA…':'Message ArcadIA…'} disabled={send.isPending || unavailable}/><div className={s.composerFooter}><small>{es?'Mayús + Enter para una nueva línea':'Shift + Enter for a new line'}</small><button type="submit" disabled={!draft.trim() || send.isPending || unavailable} aria-label={es?'Enviar mensaje':'Send message'}><ArrowUp size={21}/></button></div></form>
        <footer className={s.footer}>{limits.data && <span>{limits.data.promptsUsedToday} / {limits.data.dailyLimit} {es?'consultas hoy':'questions today'}</span>}<a href="https://github.com/LibreChat-AI/LibreChat" target="_blank" rel="noreferrer">{es?'Inspirado en LibreChat':'Inspired by LibreChat'}</a><a href="/licenses/LibreChat-MIT.txt" target="_blank" rel="noreferrer">MIT</a></footer>
      </div>
    </section>
  </div></div>;
}
