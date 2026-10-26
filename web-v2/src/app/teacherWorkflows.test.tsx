import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  expect(teacherRoutes).toHaveLength(26);
  expect(new Set(teacherRoutes.map(r=>r.path)).size).toBe(26);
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
it('shows an unavailable service explicitly and prevents slide generation',async()=>{
  show('/docente/presentaciones');
  expect(await screen.findByText('This tool is not available yet')).toBeInTheDocument();
  expect(screen.getByRole('button',{name:/Generate/i})).toBeDisabled();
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
it('filters assessments by subject, grade, and group and updates the review summary', async () => {
  const base = fetchMock.getMockImplementation()!;
  const otherGrade = {...cls, id: 'class-2', grade: 8};
  const otherSubject = {...cls, id: 'class-3', subject: 'Science'};
  const otherGroup = {...cls, id: 'class-4', group_name: 'B'};
  const emptyClass = {...cls, id: 'class-5', subject: 'Art'};
  fetchMock.mockImplementation(async (input, init) => {
    if (path(input).endsWith('/teacher/classes')) return json([cls, {...cls, id:'extra-timetable-row'}, otherGrade, otherSubject, otherGroup, emptyClass]);
    if (path(input).endsWith('/teacher/assignments')) return json([
      {...cls, id:'a1', title:'Reading project', pending_count:2},
      {...cls, id:'a2', title:'Essay', pending_count:1},
      {...otherGrade, id:'a3', title:'Older grade project', pending_count:4},
      {...otherSubject, id:'a4', title:'Science project', pending_count:5},
      {...otherGroup, id:'a5', title:'Group B project', pending_count:6},
    ]);
    return base(input, init);
  });
  show('/docente/calificar');
  const filter = await screen.findByRole('combobox', {name:'Class'});
  expect(within(filter).getAllByRole('option')).toHaveLength(6);
  const summary = screen.getByRole('complementary', {name:'Review summary'});
  expect(within(summary).getByText('18')).toBeInTheDocument();
  await userEvent.selectOptions(filter, screen.getByRole('option', {name:'Lenguajes · Grade 7 · Group A'}));
  expect(screen.getByRole('heading', {name:'Reading project'})).toBeInTheDocument();
  expect(screen.getByRole('heading', {name:'Essay'})).toBeInTheDocument();
  expect(screen.queryByRole('heading', {name:'Older grade project'})).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', {name:'Science project'})).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', {name:'Group B project'})).not.toBeInTheDocument();
  expect(within(summary).getByText('3')).toBeInTheDocument();
  await userEvent.selectOptions(filter, screen.getByRole('option', {name:'Art · Grade 7 · Group A'}));
  expect(screen.getByText('No assignments for this class yet')).toBeInTheDocument();
  expect(within(summary).getByText('0')).toBeInTheDocument();
  expect(screen.queryByRole('link', {name:'Review assignment'})).not.toBeInTheDocument();
  await userEvent.selectOptions(filter, '');
  expect(screen.getAllByRole('link', {name:'Review assignment'})).toHaveLength(5);
  expect(within(summary).getByText('18')).toBeInTheDocument();
});

it('publishes a description-only file assignment without generating questions', async () => {
  const base=fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input,init)=> path(input).endsWith('/teacher/assignments') && init?.method==='POST' ? json({id:'new-file'}) : base(input,init));
  show('/docente/tareas/nueva');
  await userEvent.type(await screen.findByLabelText('Title'), 'File project');
  await userEvent.click(screen.getByRole('button',{name:'Continue'}));
  await userEvent.click(screen.getByRole('button',{name:'File submission'}));
  expect(screen.queryByLabelText('Number of questions')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button',{name:'Generate with AI'}));
  expect(screen.getByLabelText('Number of questions')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button',{name:'File submission'}));
  await userEvent.type(screen.getByLabelText('Instructions for students'), 'Submit your project as a document.');
  expect(screen.queryByRole('button',{name:/^Publish/})).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button',{name:'Continue'}));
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
  await userEvent.type(await screen.findByLabelText('Title'), 'Practice the unit');
  await userEvent.click(screen.getByRole('button',{name:'Continue'}));
  await userEvent.type(screen.getByLabelText('What assignment would you like to create?'), 'Practice the unit');
  await userEvent.click(screen.getByLabelText('Short response'));
  await userEvent.click(screen.getByLabelText('Multiple choice'));
  await userEvent.click(screen.getByRole('button',{name:'Generate questions'}));
  await waitFor(()=>expect(fetchMock.mock.calls.some(([input,init])=>path(input).endsWith('/teacher/assignments/generate')&&init?.method==='POST')).toBe(true));
  const call=fetchMock.mock.calls.find(([input,init])=>path(input).endsWith('/teacher/assignments/generate')&&init?.method==='POST');
  expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({questionCount:5,questionTypes:['open','short','mcq']});
});
it('keeps manual assignment edits across steps and only publishes after review', async () => {
  const base = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input, init) => path(input).endsWith('/teacher/assignments') && init?.method === 'POST' ? json({id:'manual-work'}) : base(input, init));
  show('/docente/tareas/nueva?from=assessments');
  await screen.findByLabelText('Title');
  await userEvent.click(screen.getByRole('button', {name:'Continue'}));
  expect(screen.getByText('Enter an assignment title.')).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Title'), 'My manual assignment');
  await userEvent.click(screen.getByRole('button', {name:'Continue'}));
  expect(screen.queryByLabelText('Title')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', {name:'Create manually'}));
  await userEvent.click(screen.getByRole('button', {name:'Continue'}));
  expect(screen.getByText('Instructions cannot be empty.')).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Instructions for students'), 'Explain your reasoning.');
  await userEvent.click(screen.getByRole('button', {name:'Add question'}));
  await userEvent.type(screen.getByLabelText('Question text'), 'What is a polygon?');
  await userEvent.click(screen.getByRole('button', {name:'Continue'}));
  expect(screen.getByRole('heading', {name:'Assignment preview'})).toBeInTheDocument();
  expect(screen.getByText('What is a polygon?')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', {name:'Edit'}));
  expect(screen.getByLabelText('Title')).toHaveValue('My manual assignment');
  await userEvent.click(screen.getByRole('button', {name:'Continue'}));
  expect(screen.getByLabelText('Instructions for students')).toHaveValue('Explain your reasoning.');
  await userEvent.click(screen.getByRole('button', {name:'Continue'}));
  expect(fetchMock.mock.calls.some(([input, init]) => path(input).endsWith('/teacher/assignments') && init?.method === 'POST')).toBe(false);
  await userEvent.click(screen.getByRole('button', {name:/^Publish/}));
  await waitFor(() => expect(routers[0]?.state.location.pathname).toBe('/docente/tareas/manual-work'));
  expect(routers[0]?.state.location.search).toBe('?from=assessments');
  const call = fetchMock.mock.calls.find(([input, init]) => path(input).endsWith('/teacher/assignments') && init?.method === 'POST');
  expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({title:'My manual assignment', classId:cls.id, assignmentType:'qa', questions:[{text:'What is a polygon?', type:'open', points:10}]});
  expect(fetchMock.mock.calls.some(([input]) => path(input).endsWith('/assignments/generate'))).toBe(false);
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
