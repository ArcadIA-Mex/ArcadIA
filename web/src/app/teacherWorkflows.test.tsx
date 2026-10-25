import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PRIVACY_NOTICE_VERSION } from '@/features/privacy/version';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { buildRoutes, Providers } from './App';
import { tokenStore } from '@/api';
import { teacherRoutes } from './teacherRoutes';
import { pendingRoutes } from './pendingRoutes';

const user = {id:'teacher-fixture',nombre:'Ana',apellido:'Ruiz',email:'teacher@example.test',role:'docente',schoolId:'school-fixture',schoolName:'School'};
const cls = {id:'class-1',grade:7,group_name:'A',subject:'Lenguajes',student_count:4,day_of_week:1,start_time:'09:00',end_time:'10:00'};
const clients: QueryClient[]=[];
const routers: ReturnType<typeof createMemoryRouter>[]=[];
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
const path=(input:RequestInfo|URL)=>new URL(String(input)).pathname;
function show(url:string) {
  const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0},mutations:{retry:false}}});clients.push(client);
  const router=createMemoryRouter(buildRoutes(),{initialEntries:[url]});routers.push(router);
  render(<Providers client={client}><RouterProvider router={router}/></Providers>);
}
beforeEach(()=>{
  localStorage.clear();localStorage.setItem('arcadia.lang','en');tokenStore.set('test-session');
  localStorage.setItem('arcadia.user.v3',JSON.stringify(user));
  fetchMock=vi.fn<typeof fetch>().mockImplementation(async input=>{
    const url=path(input);
    if(url.endsWith('/auth/me'))return json(user);
    if(url.endsWith('/teacher/classes'))return json([cls]);
    if(url.endsWith('/curriculum'))return json({classId:cls.id,grade:7,subject:cls.subject,subjectChunkCount:1,books:[]});
    return json({error:'Unavailable'},404);
  });
  vi.stubGlobal('fetch',fetchMock);vi.stubGlobal('scrollTo',vi.fn());
  const NativeRequest=globalThis.Request;
  vi.stubGlobal('Request',class extends NativeRequest{constructor(input:RequestInfo|URL,init?:RequestInit){super(input,{...init,signal:undefined});}});
  HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
  HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
});
afterEach(()=>{cleanup();routers.splice(0).forEach(r=>r.dispose());clients.splice(0).forEach(c=>c.clear());tokenStore.clear();vi.unstubAllGlobals();});

it('maps every former teacher placeholder to a screen',()=>{
  expect(pendingRoutes.docente).toEqual([]);
  expect(teacherRoutes).toHaveLength(25);
  expect(new Set(teacherRoutes.map(r=>r.path)).size).toBe(25);
});
it('loads teacher classes and preserves class detail URLs',async()=>{
  show('/docente/clases');
  const link=await screen.findByRole('link',{name:/Lenguajes.*4 students/});
  expect(link).toHaveAttribute('href','/docente/clases/class-1');
  expect(fetchMock.mock.calls.some(([input,init])=>path(input).endsWith('/classes')&&(init?.headers as Record<string,string>)?.Authorization==='Bearer test-session')).toBe(true);
});
it('rejects student access to teacher workflows without fetching teacher data',async()=>{
  localStorage.setItem('arcadia.user.v3',JSON.stringify({...user,role:'estudiante'}));
  fetchMock.mockResolvedValue(json({...user,role:'estudiante'}));
  show('/docente/tareas');
  await waitFor(()=>expect(routers[0]?.state.location.pathname).toBe('/estudiante'));
  expect(fetchMock.mock.calls.some(([input])=>path(input).includes('/teacher/'))).toBe(false);
});
it('shows the later-phase screen for batch grading in live builds',async()=>{
  show('/docente/tareas/a1/lote');
  expect(await screen.findByRole('heading',{name:'Available in a later phase'})).toBeInTheDocument();
});
it('keeps slides behind its feature flag and never loads the generator',async()=>{
  show('/docente/presentaciones');
  expect(await screen.findByText('Coming soon')).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:/Generate/i})).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([,init])=>init?.method==='POST')).toBe(false);
});
it('generates and publishes a quiz with the live API contract and text answer',async()=>{
  const base=fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async(input,init)=>{
    const url=path(input);
    if(url.endsWith('/teacher/quiz'))return json({questions:[{pregunta:'Choose one',opciones:['One','Two'],respuesta:'One',explicacion:'One is correct'}],topic:'Numbers'});
    if(url.endsWith('/quizzes/publish'))return json({id:'quiz-1',title:'Quiz 1'});
    if(url.endsWith('/quiz-history'))return json({quizzes:[{id:'quiz-1',title:'Quiz 1',subject:'Lenguajes',group_name:'A'}],attempts:[]});
    return base(input,init);
  });
  show('/docente/quizzes/nuevo');
  await userEvent.type(await screen.findByLabelText('Topic'),'Numbers');
  await userEvent.click(screen.getByRole('button',{name:'Generate quiz'}));
  expect(await screen.findByLabelText('Question 1')).toHaveValue('Choose one');
  expect(screen.getByLabelText('Question 1 · Correct answer')).toHaveValue('One');
  await userEvent.click(screen.getByRole('button',{name:'Publish quiz'}));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Publish quiz'}));
  await waitFor(()=>expect(routers[0]?.state.location.pathname).toBe('/docente/quizzes/quiz-1'));
  const call=fetchMock.mock.calls.find(([input])=>path(input).endsWith('/quizzes/publish'));
  expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({classId:'class-1',questions:[{respuesta:'One'}]});
});
it('saves class notes using the existing backend rather than proposed file endpoints',async()=>{
  const base=fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async(input,init)=>path(input).endsWith('/class-notes/class-1')?json(init?.method==='PUT'?{id:'note-1',updated:true}:[]):base(input,init));
  show('/docente/notas');
  fireEvent.change(await screen.findByRole('textbox'),{target:{value:'Bring notebooks'}});
  await userEvent.click(screen.getByRole('button',{name:'Save note'}));
  await waitFor(()=>expect(fetchMock.mock.calls.some(([,init])=>init?.method==='PUT')).toBe(true));
  const call=fetchMock.mock.calls.find(([,init])=>init?.method==='PUT');
  expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({content:'Bring notebooks'});
  expect(fetchMock.mock.calls.some(([input])=>path(input).startsWith('/api/files/'))).toBe(false);
});

it('keeps assessments in the teacher workspace and opens assignment review', async () => {
  const base=fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input,init)=> {
    if (path(input).endsWith('/teacher/assignments')) return json([{id:'a1', title:'Project',subject:'Science',group_name:'A',pending_count:2}]);
    if (path(input).endsWith('/assignments/a1/submissions')) return json({assignment:{id:'a1',title:'Project',subject:'Science',group_name:'A',instructions:'Submit your project.',assignment_type:'upload',questions:[]},submissions:[]});
    return base(input,init);
  });
  show('/docente/calificar');
  expect(await screen.findByRole('heading',{name:'Assessments'})).toBeInTheDocument();
  expect(screen.queryByRole('navigation',{name:'Teacher tools'})).not.toBeInTheDocument();
  const review = await screen.findByRole('link',{name:'Review assignment'});
  expect(review).toHaveAttribute('href','/docente/tareas/a1?from=assessments');
  expect(screen.queryByLabelText('Choose PDF')).not.toBeInTheDocument();
  await userEvent.click(review);
  const back = await screen.findByRole('link',{name:'Assessments Project'});
  expect(screen.getByRole('heading',{name:'Project'})).toBeInTheDocument();
  await userEvent.click(back);
  expect(await screen.findByRole('heading',{name:'Assessments'})).toBeInTheDocument();
});
it('publishes a description-only file assignment without generating questions', async () => {
  const base=fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input,init)=> path(input).endsWith('/teacher/assignments') && init?.method==='POST' ? json({id:'new-file'}) : base(input,init));
  show('/docente/tareas/nueva');
  await userEvent.click(await screen.findByRole('button',{name:'Create a file submission assignment'}));
  expect(screen.queryByLabelText('Number of questions')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button',{name:'Use generated questions instead'}));
  expect(screen.getByLabelText('Number of questions')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button',{name:'Create a file submission assignment'}));
  const textareas=screen.getAllByRole('textbox').filter(el=>el.tagName==='TEXTAREA');
  await userEvent.type(textareas[textareas.length-1]!, 'Submit your project as a document.');
  await userEvent.click(screen.getByRole('button',{name:/^Publish/}));
  await waitFor(()=>expect(routers[0]?.state.location.pathname).toBe('/docente/tareas/new-file'));
  const call=fetchMock.mock.calls.find(([input,init])=>path(input).endsWith('/teacher/assignments')&&init?.method==='POST');
  expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({assignmentType:'upload',instructions:'Submit your project as a document.',classId:cls.id});
  expect(fetchMock.mock.calls.some(([input])=>path(input).endsWith('/assignments/generate'))).toBe(false);
});
it('sends the selected question types when generating an assignment', async () => {
  const base=fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input,init)=> path(input).endsWith('/teacher/assignments/generate') ? json({
    assignmentType:'qa', title:'Practice', instructions:'Answer these questions.', suggestedMaxScore:50,
    questions:[{text:'Explain the idea.', points:10, type:'open', fuentes:[]}], fuentes:[], books:[], unitId:null, unitName:null, discipline:null,
  }) : base(input,init));
  show('/docente/tareas/nueva');
  await userEvent.type(await screen.findByLabelText('What assignment would you like to create?'), 'Practice the unit');
  await userEvent.click(screen.getByLabelText('Short response'));
  await userEvent.click(screen.getByLabelText('Multiple choice'));
  await userEvent.click(screen.getByRole('button',{name:'Generate with AI'}));
  await waitFor(()=>expect(fetchMock.mock.calls.some(([input,init])=>path(input).endsWith('/teacher/assignments/generate')&&init?.method==='POST')).toBe(true));
  const call=fetchMock.mock.calls.find(([input,init])=>path(input).endsWith('/teacher/assignments/generate')&&init?.method==='POST');
  expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({questionCount:5,questionTypes:['open','short','mcq']});
});
it('spells out answer keys and sends the teacher rubric with the assignment', async () => {
  const base=fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input,init)=> {
    const url=path(input);
    if(url.endsWith('/teacher/assignments/generate')) return json({
      assignmentType:'qa', title:'Practice', instructions:'Answer these questions.', suggestedMaxScore:20,
      questions:[{text:'Pick one.', points:10, type:'mcq', options:['A','B','C','D'], answer:'B', fuentes:[]},{text:'Fill it in.', points:10, type:'fill_blank', answer:'', fuentes:[]}],
      fuentes:[], books:[], unitId:null, unitName:null, discipline:null,
    });
    if(url.endsWith('/teacher/assignments') && init?.method==='POST') return json({id:'new-qa'});
    return base(input,init);
  });
  show('/docente/tareas/nueva');
  await userEvent.type(await screen.findByLabelText('What assignment would you like to create?'), 'Practice the unit');
  await userEvent.click(screen.getByRole('button',{name:'Generate with AI'}));
  expect(await screen.findByText('Correct answer: B')).toBeInTheDocument();
  expect(screen.getByText('Correct answer missing')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button',{name:'Start from the questions'}));
  expect(screen.getByLabelText('Criteria')).toHaveValue('Question 1: Pick one. (10)\nQuestion 2: Fill it in. (10)');
  await userEvent.click(screen.getByRole('button',{name:'Publish assignment'}));
  await waitFor(()=>expect(fetchMock.mock.calls.some(([input,init])=>path(input).endsWith('/teacher/assignments')&&init?.method==='POST')).toBe(true));
  const call=fetchMock.mock.calls.find(([input,init])=>path(input).endsWith('/teacher/assignments')&&init?.method==='POST');
  expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({rubric:'Question 1: Pick one. (10)\nQuestion 2: Fill it in. (10)'});
});
it('lists every book for the grade when the student has no classes, and only enrolled subjects when they do', async () => {
  const studentUser={...user,role:'estudiante',grade:7,groupName:'A'};
  localStorage.setItem('arcadia.user.v3',JSON.stringify(studentUser));
  sessionStorage.setItem(`arcadia.privacy-summary.${studentUser.id}.${PRIVACY_NOTICE_VERSION}`,'1');
  const books=[{book_title:'Ciencias 2',file_name:'c.pdf',subject:'Science',unit_count:5,max_page:200},{book_title:'Lenguajes 2',file_name:'l.pdf',subject:'Lenguajes',unit_count:6,max_page:220}];
  let schedule:unknown[]=[];
  fetchMock.mockImplementation(async (input)=> {
    const url=path(input);
    if(url.endsWith('/auth/me')) return json(studentUser);
    if(url.endsWith('/student/books')) return json(books);
    if(url.endsWith('/student/schedule')) return json(schedule);
    return json({},404);
  });
  show('/estudiante/notas');
  expect(await screen.findByRole('heading',{name:'Science'})).toBeInTheDocument();
  expect(screen.getByRole('heading',{name:'Lenguajes'})).toBeInTheDocument();
  schedule=[{...cls,subject:'Lenguajes',teacher_nombre:'Laura',teacher_apellido:'Prueba'}];
  cleanup(); localStorage.setItem('arcadia.lang','en'); localStorage.setItem('arcadia.user.v3',JSON.stringify(studentUser));
  show('/estudiante/notas');
  expect(await screen.findByRole('heading',{name:'Lenguajes'})).toBeInTheDocument();
  expect(screen.queryByRole('heading',{name:'Science'})).not.toBeInTheDocument();
});
it('says 1 student on a single-student class card', async () => {
  const base=fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input,init)=> path(input).endsWith('/teacher/classes') ? json([{...cls,student_count:1}]) : base(input,init));
  show('/docente/clases');
  expect(await screen.findByText('1 student')).toBeInTheDocument();
});
it('remembers the last unit a student opened and offers it on the dashboard', async () => {
  const studentUser={...user,role:'estudiante',grade:7,groupName:'A'};
  localStorage.setItem('arcadia.user.v3',JSON.stringify(studentUser));
  sessionStorage.setItem(`arcadia.privacy-summary.${studentUser.id}.${PRIVACY_NOTICE_VERSION}`,'1');
  fetchMock.mockImplementation(async (input)=> {
    const url=path(input);
    if(url.endsWith('/auth/me')) return json(studentUser);
    if(url.includes('/student/toc-book/')) return json([{id:'u1',unit_name:'Fracciones',page_number:47,book_title:'Mate 2',subject:'Matemáticas',item_order:1,depth:1}]);
    if(url.includes('/student/book-page')) return json({book:'Mate 2',page:47,firstPage:1,lastPage:200,text:'Una fracción es una parte de un entero.'});
    if(url.endsWith('/student/stats')) return json({streak:0});
    if(url.endsWith('/student/work')) return json({assignments:[],quizzes:[]});
    if(url.endsWith('/student/schedule')) return json([]);
    return json({},404);
  });
  show('/estudiante/explorar/libro/Mate%202/unidad/u1?nombre=Fracciones&materia=Matem%C3%A1ticas');
  expect(await screen.findByText('Una fracción es una parte de un entero.')).toBeInTheDocument();
  cleanup(); localStorage.setItem('arcadia.lang','en');
  show('/estudiante');
  const card = await screen.findByRole('region', { name: 'Pick up where you left off' });
  expect(within(card).getByText('Fracciones')).toBeInTheDocument();
  expect(within(card).getByText('Mate 2 · p. 47')).toBeInTheDocument();
  expect(within(card).getByRole('link', { name: /Continue/ })).toHaveAttribute('href', '/estudiante/explorar/libro/Mate%202/unidad/u1?nombre=Fracciones&materia=Matem%C3%A1ticas&pagina=47');
});
it('shows shared class notes in the student workspace', async () => {
  const studentUser={...user,role:'estudiante',grade:7,groupName:'A'};
  localStorage.setItem('arcadia.user.v3',JSON.stringify(studentUser));
  fetchMock.mockImplementation(async (input)=> {
    const url=path(input);
    if(url.endsWith('/auth/me')) return json(studentUser);
    if(url.endsWith('/student/class-notes')) return json([{id:'n1',class_id:'class-1',subject:'Science',teacher_nombre:'Laura',teacher_apellido:'Prueba',note_date:'2026-10-22',content:'Review the water cycle.',files:[],created_at:0,updated_at:0}]);
    return json({},404);
  });
  show('/estudiante/notas');
  expect(await screen.findByRole('heading',{name:'Class notes'})).toBeInTheDocument();
  expect(await screen.findByText('Review the water cycle.')).toBeInTheDocument();
  expect(screen.getByText('Science')).toBeInTheDocument();
});
it('submits a student file only after confirmation and renders the saved submission', async () => {
  const studentUser={...user,role:'estudiante'};
  localStorage.setItem('arcadia.user.v3',JSON.stringify(studentUser));
  // The student privacy summary opens once per session; this test is about the upload.
  sessionStorage.setItem(`arcadia.privacy-summary.${studentUser.id}.${PRIVACY_NOTICE_VERSION}`,'1');
  let submitted=false;
  fetchMock.mockImplementation(async (input,init)=>{
    const url=path(input);
    if(url.endsWith('/auth/me')) return json(studentUser);
    if(url.endsWith('/submit-file') && init?.method==='POST') {submitted=true;return json({id:'s1'},201);}
    if(url.endsWith('/assignments/a1')) return json({id:'a1',title:'Project',subject:'Science',instructions:'Upload your work.',questions:[],assignment_type:'upload',max_score:100,submission_id:submitted?'s1':null,score:null,status:submitted?'pending':null,file:submitted?{filename:'work.txt'}:null});
    return json({},404);
  });
  show('/estudiante/trabajo/tarea/a1');
  await userEvent.upload(await screen.findByLabelText('Submission file'),new File(['My work'],'work.txt',{type:'text/plain'}));
  await userEvent.click(screen.getByRole('button',{name:/^Submit/}));
  expect(submitted).toBe(false);
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:/Submit/}));
  expect(await screen.findByRole('button',{name:'Download work.txt'})).toBeInTheDocument();
  const call=fetchMock.mock.calls.find(([input])=>path(input).endsWith('/submit-file'));
  expect(JSON.parse(String(call?.[1]?.body)).file).toEqual({filename:'work.txt',file_data:btoa('My work')});
});
it('shows submissions to review and inactive students on the dashboard', async () => {
  const base=fetchMock.getMockImplementation()!;
  const now=Math.floor(Date.now()/1000);
  fetchMock.mockImplementation(async (input,init)=> {
    const url=path(input);
    if (url.endsWith('/teacher/assignments')) return json([{id:'a1',title:'Project',subject:'Science',group_name:'A',due_at:null,pending_count:2},{id:'a2',title:'Done',subject:'Science',due_at:null,pending_count:0}]);
    if (url.endsWith('/teacher/students/7/A')) return json([
      {id:'s1',nombre:'Luis',apellido:'Paz',prompts_today:0,last_activity:null},
      {id:'s2',nombre:'Eva',apellido:'Sol',prompts_today:3,last_activity:now-60},
    ]);
    return base(input,init);
  });
  show('/docente');
  const panel=await screen.findByRole('region',{name:'Needs your attention'});
  expect(await within(panel).findByRole('link',{name:/Project.*2 to review/})).toHaveAttribute('href','/docente/tareas/a1');
  expect(within(panel).queryByText('Done')).not.toBeInTheDocument();
  expect(await within(panel).findByRole('link',{name:/Luis Paz.*Never used ArcadIA/})).toHaveAttribute('href','/docente/alumnos/s1');
  expect(within(panel).queryByText(/Eva Sol/)).not.toBeInTheDocument();
});
