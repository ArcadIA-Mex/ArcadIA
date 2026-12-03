import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { buildRoutes, Providers } from './App';
import { tokenStore } from '@/api';
import { safeNext } from '@/auth';
import { passClickThrottle } from '@/test/clickThrottle';

const student = {id:'test-user', email:'student@example.test', nombre:'Test', apellido:'Student',role:'estudiante',schoolId:'test-school',schoolName:'Test School'};
const clients: QueryClient[] = [];
const routers: ReturnType<typeof createMemoryRouter>[] = [];
const response = (body:unknown,status=200) => new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
function show(path:string) {
  const client = new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0},mutations:{retry:false}}});
  clients.push(client);
  const router = createMemoryRouter(buildRoutes(),{initialEntries:[path]}); routers.push(router);
  render(<Providers client={client}><RouterProvider router={router} /></Providers>);
  return router;
}
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); tokenStore.clear();
  fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response({error:'unavailable'},503));
  vi.stubGlobal('fetch',fetchMock);
  vi.stubGlobal('scrollTo',vi.fn());
  // Node's Request rejects jsdom AbortSignals. These mocked-fetch tests exercise
  // navigation URLs and methods, not native fetch cancellation.
  const NativeRequest = globalThis.Request;
  vi.stubGlobal('Request', class extends NativeRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) { super(input, {...init, signal: undefined}); }
  });
});
afterEach(() => {cleanup(); routers.splice(0).forEach(r=>r.dispose()); clients.splice(0).forEach(c=>c.clear()); tokenStore.clear(); vi.unstubAllGlobals();});
it.each([
  ['/docente/clases/42?tab=alumnos','docente','/docente/clases/42?tab=alumnos'],
  ['/docente-other','docente','/docente'], ['//evil.test','docente','/docente'],
  ['/docente/../admin','docente','/docente'], ['/docente/%2e%2e/admin','docente','/docente'],
  ['/docente/%2e%2e%2fadmin','docente','/docente'], ['/docente\\evil','docente','/docente'],
  ['/estudiante/trabajo','docente','/docente'], ['/docente?view=all','docente','/docente?view=all'],
] as const)('allows only normalized same-role destinations: %s',(next,role,expected)=>expect(safeNext(next,role)).toBe(expected));
it('keeps form values and URL while language control stays out of the public header',async()=>{
  const router = show('/ingresar?next=%2Festudiante%2Ftrabajo');
  const email = await screen.findByLabelText('Correo electrónico');
  await userEvent.type(email,'bad-address');
  await userEvent.click(screen.getByRole('button',{name:'Entrar a mi aula'}));
  expect(screen.getByText('Escribe un correo electrónico válido.')).toBeInTheDocument();
  expect(screen.queryByRole('combobox',{name:'Idioma'})).not.toBeInTheDocument();
  expect(router.state.location.search).toBe('?next=%2Festudiante%2Ftrabajo');
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Correo electrónico')).toHaveValue('bad-address');
});
it('logs in with the existing API shape and preserves a same-role deep link',async()=>{
  fetchMock.mockResolvedValue(response({token:'unit-test-session',user:student}));
  const router = show('/ingresar?next=%2Festudiante%2Ftrabajo%3Fview%3Dopen');
  await userEvent.type(await screen.findByLabelText('Correo electrónico'),student.email);
  await userEvent.type(screen.getByLabelText('Contraseña'),'unit-test-password');
  await userEvent.click(screen.getByRole('button',{name:'Entrar a mi aula'}));
  await waitFor(()=>expect(router.state.location.pathname).toBe('/estudiante/trabajo'));
  expect(router.state.location.search).toBe('?view=open');
  const [url,options] = fetchMock.mock.calls[0]!;
  expect(String(url)).toMatch(/\/api\/auth\/login$/);
  expect(JSON.parse(options!.body as string)).toEqual({email:student.email,password:'unit-test-password'});
});
it('registers through a school invite without sending a role selected by the browser',async()=>{
  fetchMock.mockResolvedValue(response({token:'unit-test-session',user:student}));
  const router = show('/registro');
  await userEvent.type(await screen.findByLabelText('Código de acceso'),'TEST-CODE');
  await userEvent.type(screen.getByLabelText('Nombre'),'Test'); await userEvent.type(screen.getByLabelText('Apellido'),'Student');
  await userEvent.type(screen.getByLabelText('Correo electrónico'),student.email);
  await userEvent.type(screen.getByLabelText('Contraseña'),'short');
  await userEvent.click(screen.getByRole('button',{name:'Crear cuenta'}));
  expect(fetchMock).not.toHaveBeenCalled();
  await userEvent.clear(screen.getByLabelText('Contraseña')); await userEvent.type(screen.getByLabelText('Contraseña'),'unit-test-password');
  passClickThrottle();
  await userEvent.click(screen.getByRole('button',{name:'Crear cuenta'}));
  await waitFor(()=>expect(router.state.location.pathname).toBe('/estudiante'));
  expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toEqual({code:'TEST-CODE',nombre:'Test',apellido:'Student',email:student.email,password:'unit-test-password'});
});
it('keeps the unauthenticated route and query as the next destination',async()=>{
  const router = show('/docente/clases/class-1?tab=work');
  await screen.findByLabelText('Correo electrónico');
  expect(new URLSearchParams(router.state.location.search).get('next')).toBe('/docente/clases/class-1?tab=work');
});
it('allows language selection in settings and preserves a cached session through a network failure',async()=>{
  tokenStore.set('unit-test-session'); localStorage.setItem('arcadia.user.v3',JSON.stringify(student));
  fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
  show('/estudiante/cuenta');
  await screen.findByRole('heading',{name:'Configuración de cuenta'});
  const selectors=screen.getAllByRole('combobox',{name:'Idioma'});
  await userEvent.selectOptions(selectors[0]!,'en');
  expect(screen.getByRole('heading',{name:'Account settings'})).toBeInTheDocument();
  expect(localStorage.getItem('arcadia.lang')).toBe('en');
  expect(tokenStore.get()).toBe('unit-test-session');
});
it('shows a retry state for a session that cannot be verified instead of destroying it',async()=>{
  tokenStore.set('unit-test-session'); fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
  show('/estudiante'); await screen.findByRole('button',{name:'Intentar de nuevo'});
  expect(tokenStore.get()).toBe('unit-test-session');
  fetchMock.mockImplementation(async input => response(String(input).includes('/student/work') ? {assignments: [], quizzes: []} : student));
  await userEvent.click(screen.getByRole('button',{name:'Intentar de nuevo'}));
  await screen.findByRole('heading',{name:'Inicio'});
});
it('rejects an OAuth callback token without the browser transaction',async()=>{
  tokenStore.clear(); sessionStorage.setItem('arcadia.google.transaction','expected-browser-transaction');
  window.location.hash = '#token=attacker-token';
  show('/ingresar/google?tx=attacker-transaction');
  await screen.findByRole('heading',{name:'No se pudo completar el acceso con Google.'});
  expect(fetchMock).not.toHaveBeenCalled();
  window.location.hash = '';
});
it('does not create a Google browser transaction during StrictMode render',async()=>{
  const client = new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0},mutations:{retry:false}}});
  clients.push(client);
  const router = createMemoryRouter(buildRoutes(),{initialEntries:['/ingresar']}); routers.push(router);
  render(<StrictMode><Providers client={client}><RouterProvider router={router} /></Providers></StrictMode>);
  await screen.findByRole('button',{name:'Continuar con Google'});
  expect(sessionStorage.getItem('arcadia.google.transaction')).toBeNull();
});
it('keeps Google OAuth unavailable errors inside the login screen',async()=>{
  show('/ingresar');
  await userEvent.click(await screen.findByRole('button',{name:'Continuar con Google'}));
  await screen.findByText('El acceso con Google no está disponible. Usa tu correo y contraseña.');
  expect(String(fetchMock.mock.calls[0]![0])).toMatch(/\/api\/auth\/google\/start\?response=json/);
  expect(sessionStorage.getItem('arcadia.google.transaction')).toBeNull();
});
it('says to wait, not that Google is unavailable, when Google sign-in is rate limited',async()=>{
  fetchMock.mockResolvedValue(response({error:'Demasiadas solicitudes, intenta más tarde',errorCode:'rate_limited'},429));
  show('/ingresar');
  await userEvent.click(await screen.findByRole('button',{name:'Continuar con Google'}));
  await screen.findByText('Demasiados intentos. Espera unos minutos e intenta de nuevo.');
  expect(screen.queryByText('El acceso con Google no está disponible. Usa tu correo y contraseña.')).toBeNull();
});
it('clears a rejected session and returns to sign in',async()=>{
  tokenStore.set('unit-test-session'); fetchMock.mockResolvedValue(response({error:'expired'},401));
  show('/estudiante'); await screen.findByLabelText('Correo electrónico');
  expect(tokenStore.get()).toBeNull();
});
it('does not report contact success without explicit server confirmation and retains input for retry',async()=>{
  fetchMock.mockResolvedValue(response({ok:false})); show('/contacto');
  await userEvent.type(await screen.findByLabelText('Nombre *'),'Test Contact');
  await userEvent.type(screen.getByLabelText('Correo electrónico *'),'contact@example.test');
  await userEvent.type(screen.getByLabelText('Mensaje *'),'Test message');
  await userEvent.click(screen.getByRole('button',{name:'Enviar mensaje'}));
  await screen.findByText(/No pudimos confirmar el envío/);
  expect(screen.getByLabelText('Mensaje *')).toHaveValue('Test message');
  fetchMock.mockResolvedValue(response({ok:true}));
  passClickThrottle();
  await userEvent.click(screen.getByRole('button',{name:'Enviar mensaje'}));
  await screen.findByRole('status'); expect(screen.getByText('¡Gracias! Te contactaremos pronto.')).toBeInTheDocument();
});
it('sends every school intake field through the existing contact contract',async()=>{
  fetchMock.mockResolvedValue(response({ok:true})); show('/contacto?tipo=escuela');
  await userEvent.type(await screen.findByLabelText('Nombre de la escuela *'),'Test School');
  await userEvent.selectOptions(screen.getByLabelText('Nivel educativo *'),'secondary');
  await userEvent.selectOptions(screen.getByLabelText('Tipo de institución *'),'public');
  await userEvent.type(screen.getByLabelText('CCT *'),'TEST-CCT');
  await userEvent.selectOptions(screen.getByLabelText('Estado *'),'Jalisco');
  await userEvent.type(screen.getByLabelText('Correo institucional *'),'school@example.test');
  await userEvent.type(screen.getByLabelText('Sitio web (opcional)'),'https://school.example.test');
  await userEvent.type(screen.getByLabelText('Teléfono de contacto *'),'5551234567');
  await userEvent.click(screen.getByRole('button',{name:'Regístrate en ArcadIA'}));
  await screen.findByRole('status');
  const [url,options] = fetchMock.mock.calls[0]!;
  expect(String(url)).toMatch(/\/api\/public\/contact$/);
  const data=JSON.parse(options!.body as string);
  expect(Object.keys(data).sort()).toEqual(['email','message','name','role','school']);
  for(const value of ['secondary','public','TEST-CCT','Jalisco','https://school.example.test','5551234567']) expect(data.message).toContain(value);
});
it('keeps double submissions from creating two login requests',async()=>{
  let resolve!: (response:Response)=>void;
  fetchMock.mockImplementation(()=>new Promise(r=>{resolve=r;}));
  show('/ingresar'); await userEvent.type(await screen.findByLabelText('Correo electrónico'),student.email);
  await userEvent.type(screen.getByLabelText('Contraseña'),'unit-test-password');
  await userEvent.dblClick(screen.getByRole('button',{name:'Entrar a mi aula'}));
  expect(fetchMock).toHaveBeenCalledTimes(1); expect(screen.getByRole('button',{name:'Entrando…'})).toBeDisabled();
  await act(async()=>resolve(response({token:'unit-test-session',user:student})));
});

/** A student assistant turn with one answer, echoing the request's ids like the backend. */
function answerTurn(init: RequestInit | undefined, text: string, id = 'turn-1') {
  const body = JSON.parse(init!.body as string);
  return { id, chatId: body.chatId, clientMessageId: body.clientMessageId, message: body.message, status: 'done', context: {}, createdAt: 1,
    actions: [{ id: `${id}-a`, ordinal: 0, intent: 'answer', status: 'completed', retryable: false, assumptions: {},
      result: { answer: { text, sources: [{ libro: 'Matemáticas', pagina: 12 }], mode: 'respuesta' } } }] };
}
const assistantPosts = () => fetchMock.mock.calls.filter(([u, init]) => String(u).endsWith('/student/assistant') && init?.method === 'POST');

it('opens the student assistant from home, sends once, and keeps the conversation', async () => {
  tokenStore.set('unit-test-session'); localStorage.setItem('arcadia.user.v3',JSON.stringify(student));
  const turns: unknown[] = [];
  fetchMock.mockImplementation(async (url, init) => {
    const path = String(url);
    if(path.endsWith('/auth/me')) return response(student);
    if(path.endsWith('/student/limits')) return response({dailyLimit:30,promptsUsedToday:1,isEnabled:true});
    if(path.endsWith('/student/assistant') && init?.method === 'POST') {
      const turn = answerTurn(init, turns.length ? 'Sus ángulos suman 180°.' : 'Los triángulos tienen tres lados.', `turn-${turns.length + 1}`);
      turns.push(turn);
      return response({ turn, quota: { used: 1 + turns.length, limit: 30 } });
    }
    if(path.includes('/student/assistant/turns?chatId=')) return response({ turns });
    if(path.includes('/chats?offset=')) return response({items:[],nextOffset:null});
    if(path.endsWith('/student/stats')) return response({});
    if(path.endsWith('/student/work')) return response({assignments:[],quizzes:[]});
    return response([]);
  });
  const router = show('/estudiante');
  await userEvent.type(await screen.findByRole('textbox',{name:'Tu pregunta'}),'Explícame los triángulos');
  await userEvent.click(screen.getByRole('button',{name:'Enviar mensaje'}));
  await screen.findByText('Los triángulos tienen tres lados.');
  expect(router.state.location.pathname).toBe('/estudiante/agentes');
  expect(screen.getByText('Fuentes: Matemáticas · p. 12')).toBeInTheDocument();
  expect(assistantPosts()).toHaveLength(1);
  await userEvent.type(screen.getByRole('textbox',{name:'Tu mensaje'}),'¿Y sus ángulos?{Enter}');
  await screen.findByText('Sus ángulos suman 180°.');
  const [first, second] = assistantPosts().map(([, init]) => JSON.parse(init!.body as string));
  // The same conversation: the server keeps the history, the page sends the chat id.
  expect(second.chatId).toBe(first.chatId);
  expect(router.state.location.search).toContain(`chat=${first.chatId}`);
  await userEvent.click(screen.getByRole('button',{name:'Nueva conversación'}));
  expect(screen.getByRole('heading',{name:'¿Qué quieres aprender hoy?'})).toBeInTheDocument();
});

it('keeps a failed student message for retry and Shift+Enter does not send', async () => {
  tokenStore.set('unit-test-session'); localStorage.setItem('arcadia.user.v3',JSON.stringify(student));
  fetchMock.mockImplementation(async (url, init) => {
    const path = String(url);
    if(path.endsWith('/auth/me')) return response(student);
    if(path.endsWith('/student/limits')) return response({dailyLimit:30,promptsUsedToday:0,isEnabled:true});
    if(path.endsWith('/student/schedule')) return response([{id:'c-1',subject:'Math'}]);
    if(path.endsWith('/student/assistant') && init?.method === 'POST') return response({error:'Try again'},503);
    return response([]);
  });
  show('/estudiante/agentes?subject=Math&agent=resumia');
  const input = await screen.findByRole('textbox',{name:'Tu mensaje'});
  expect(input).toHaveValue('Resume este tema');
  await userEvent.keyboard('{Shift>}{Enter}{/Shift}');
  expect(assistantPosts()).toHaveLength(0);
  await screen.findByRole('combobox',{name:'Materia'});
  await userEvent.click(screen.getByRole('button',{name:'Enviar mensaje'}));
  expect(await screen.findByRole('button',{name:'Reintentar'})).toBeInTheDocument();
  expect(JSON.parse(assistantPosts()[0]![1]!.body as string)).toMatchObject({subject:'Math',message:'Resume este tema'});
  await userEvent.click(screen.getByRole('button',{name:'Reintentar'}));
  await waitFor(()=>expect(assistantPosts()).toHaveLength(2));
  // The retry keeps the message id, so the server can't run it twice.
  const [a, b] = assistantPosts().map(([, i]) => JSON.parse(i!.body as string).clientMessageId);
  expect(b).toBe(a);
});

it('sends the subject and section chips and shows a refusal that cost nothing', async () => {
  tokenStore.set('unit-test-session'); localStorage.setItem('arcadia.user.v3',JSON.stringify(student));
  fetchMock.mockImplementation(async (url, init) => {
    const path=String(url);
    if(path.endsWith('/auth/me')) return response(student);
    if(path.endsWith('/student/limits')) return response({dailyLimit:30,promptsUsedToday:0,isEnabled:true});
    if(path.endsWith('/student/schedule')) return response([{id:'c-1',subject:'Math'}]);
    if(path.includes('/student/toc/Math')) return response([{id:'section-1',unit_name:'Fracciones',depth:1,item_order:0,book_title:'Matemáticas'}]);
    if(path.endsWith('/student/assistant') && init?.method === 'POST') {
      const body = JSON.parse(init.body as string);
      return response({turn:{id:'turn-1',chatId:body.chatId,clientMessageId:body.clientMessageId,message:body.message,status:'failed',errorCode:'out_of_scope',actions:[],context:{},createdAt:1},quota:{used:0,limit:30}});
    }
    return response([]);
  });
  show('/estudiante/agentes');
  await userEvent.selectOptions(await screen.findByRole('combobox',{name:'Sección'}),'section-1');
  await userEvent.type(screen.getByRole('textbox',{name:'Tu mensaje'}),'Pregunta ajena a la clase{Enter}');
  await screen.findByText(/No se utilizó ninguna consulta\./);
  expect(JSON.parse(assistantPosts()[0]![1]!.body as string)).toMatchObject({sectionId:'section-1',subject:'Math',language:'es'});
  expect(screen.getByText('0 de 30 consultas hoy')).toBeInTheDocument();
});

it('restores account chats after a fresh app load and continues the same conversation',async()=>{
  tokenStore.set('unit-test-session');localStorage.setItem('arcadia.user.v3',JSON.stringify(student));
  // An older chat from the five agents: plain messages, no turns. The assistant continues it.
  const chat={id:'account-chat',title:'Polígonos',agent:'explica',subject:'',messages:[{role:'user',text:'¿Qué es un polígono regular?'},{role:'assistant',text:'Todos sus lados y ángulos interiores son iguales.',sources:[{libro:'Geometría',pagina:22,materia:'Matemáticas'}]}] as Array<Record<string, unknown>>};
  const turns: unknown[] = [];
  fetchMock.mockImplementation(async(url,init)=>{
    const path=String(url);
    if(path.endsWith('/auth/me')) return response(student);
    if(path.includes('/chats?offset=')) return response({items:[{id:chat.id,title:chat.title,agent:chat.agent,subject:chat.subject}],nextOffset:null});
    if(path.endsWith('/chats/account-chat')) return response(chat);
    if(path.endsWith('/student/limits')) return response({dailyLimit:30,promptsUsedToday:1,isEnabled:true});
    if(path.includes('/student/assistant/turns?chatId=account-chat')) return response({turns});
    if(path.endsWith('/student/assistant') && init?.method === 'POST') {
      const turn=answerTurn(init,'Un cuadrado es regular.');
      turns.push(turn);
      chat.messages.push({role:'user',text:'Dame un ejemplo',turnId:'turn-1'},{role:'assistant',text:'Un cuadrado es regular.',turnId:'turn-1'});
      return response({turn,quota:{used:2,limit:30}});
    }
    return response([]);
  });
  show('/estudiante/agentes');
  const savedChat = await screen.findByRole('button',{name:'Polígonos'});
  expect(screen.queryByText('Todos sus lados y ángulos interiores son iguales.')).not.toBeInTheDocument();
  await userEvent.click(savedChat);
  await screen.findByText('Todos sus lados y ángulos interiores son iguales.');
  expect(screen.getByText('Fuentes: Geometría · p. 22')).toBeInTheDocument();
  await userEvent.type(screen.getByRole('textbox',{name:'Tu mensaje'}),'Dame un ejemplo{Enter}');
  await screen.findByText('Un cuadrado es regular.');
  expect(JSON.parse(assistantPosts()[0]![1]!.body as string).chatId).toBe('account-chat');
  cleanup();
  show('/estudiante/agentes');
  await userEvent.click(await screen.findByRole('button',{name:'Polígonos'}));
  await screen.findByText('Un cuadrado es regular.');
  expect(screen.getByText('Todos sus lados y ángulos interiores son iguales.')).toBeInTheDocument();
});

it('shows a retry when account history fails instead of hiding it',async()=>{
 tokenStore.set('unit-test-session');localStorage.setItem('arcadia.user.v3',JSON.stringify(student));
 fetchMock.mockImplementation(async url=>{
   if(String(url).endsWith('/auth/me')) return response(student);
   if(String(url).includes('/chats?offset=')) return response({error:'unavailable'},503);
   return response([]);
 });
 show('/estudiante/agentes');
 await screen.findByText('No se pudieron cargar tus conversaciones.');
 expect(screen.getByRole('button',{name:'Reintentar'})).toBeInTheDocument();
});

it('loads a textbook conversation from the account and continues it on the student assistant',async()=>{
 tokenStore.set('unit-test-session');localStorage.setItem('arcadia.user.v3',JSON.stringify(student));
 // An older section chat from the five agents: plain messages. The side panel now runs on the assistant.
 const chat={id:'textbook-chat',title:'Fracciones',agent:'explica',subject:'Math',sectionId:'section-1',book:'Math book',contextKey:'textbook:section-1',messages:[{role:'user',text:'Explica fracciones'},{role:'assistant',text:'Una fracción representa parte de un entero.'}] as Array<Record<string, unknown>>};
 const turns: unknown[] = [];
 fetchMock.mockImplementation(async (url, init)=>{
  const path=String(url);
  if(path.endsWith('/auth/me')) return response(student);
  if(path.includes('/chats/context?')) return response({id:chat.id,title:chat.title,agent:chat.agent,contextKey:chat.contextKey,subject:chat.subject,sectionId:chat.sectionId,book:chat.book});
  if(path.endsWith('/chats/textbook-chat')) return response(chat);
  if(path.endsWith('/student/limits')) return response({dailyLimit:30,promptsUsedToday:1,isEnabled:true});
  if(path.endsWith('/student/schedule')) return response([{id:'c-1',subject:'Math'}]);
  if(path.includes('/student/assistant/turns?chatId=textbook-chat')) return response({turns});
  if(path.endsWith('/student/assistant') && init?.method === 'POST') {
    const turn=answerTurn(init,'Por ejemplo, un medio.');
    turns.push(turn);
    chat.messages.push({role:'user',text:'Dame un ejemplo',turnId:'turn-1'},{role:'assistant',text:'Por ejemplo, un medio.',turnId:'turn-1'});
    return response({turn,quota:{used:2,limit:30}});
  }
  if(path.includes('textbook-section')) return response({section:{id:'section-1',unit_name:'Fracciones',book_title:'Math book'},pages:[]});
  return response([]);
 });
 show('/estudiante/materias/Math/seccion/section-1');
 await screen.findByText('Una fracción representa parte de un entero.');
 await userEvent.type(screen.getByRole('textbox',{name:'Pregunta sobre esta sección'}),'Dame un ejemplo{Enter}');
 await screen.findByText('Por ejemplo, un medio.');
 const body = JSON.parse(assistantPosts()[0]![1]!.body as string);
 // The same account chat, with the section as context and its key to find it again.
 expect(body).toMatchObject({ chatId:'textbook-chat', sectionId:'section-1', subject:'Math', contextKey:'textbook:section-1' });
 expect(fetchMock.mock.calls.some(([u])=>String(u).endsWith('/student/agent'))).toBe(false);
 expect(screen.getByText('2 de 30 consultas hoy')).toBeInTheDocument();
});
