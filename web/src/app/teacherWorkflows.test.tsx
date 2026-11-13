import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PRIVACY_NOTICE_VERSION } from '@/features/privacy/version';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { buildRoutes, Providers } from './App';
import { tokenStore } from '@/api';
import { teacherRoutes } from './teacherRoutes';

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

it('maps every teacher URL to its own screen',()=>{
  expect(teacherRoutes).toHaveLength(24);
  expect(new Set(teacherRoutes.map(r=>r.path)).size).toBe(24);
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
  await userEvent.type(await screen.findByLabelText('Topic (optional)'),'Numbers');
  await userEvent.click(screen.getByRole('button',{name:'Generate quiz'}));
  expect(await screen.findByLabelText('Question 1')).toHaveValue('Choose one');
  expect(screen.getByLabelText('Question 1 · Correct answer')).toHaveValue('One');
  const generated=fetchMock.mock.calls.find(([input])=>path(input).endsWith('/teacher/quiz'));
  expect(JSON.parse(String(generated?.[1]?.body))).toEqual({classId:'class-1',topic:'Numbers',questions:10,language:'en'});
  await userEvent.click(screen.getByRole('button',{name:'Publish quiz'}));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Publish quiz'}));
  await waitFor(()=>expect(routers[0]?.state.location.pathname).toBe('/docente/quizzes/quiz-1'));
  const call=fetchMock.mock.calls.find(([input])=>path(input).endsWith('/quizzes/publish'));
  expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({classId:'class-1',questions:[{respuesta:'One'}]});
});
it('opens a quiz for the class in the link and keeps the count within what generation supports',async()=>{
  const other={...cls,id:'class-2',group_name:'B'};
  const base=fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async(input,init)=>{
    const url=path(input);
    if(url.endsWith('/teacher/classes'))return json([cls,other]);
    if(url.endsWith('/teacher/quiz'))return json({questions:[{pregunta:'Choose one',opciones:['One','Two'],respuesta:'One',explicacion:''}],topic:'Numbers'});
    return base(input,init);
  });
  show('/docente/quizzes/nuevo?classId=class-2');
  expect(await screen.findByLabelText('Class')).toHaveValue('class-2');
  await userEvent.type(screen.getByLabelText('Topic (optional)'),'Numbers');
  const count=screen.getByLabelText('Number of questions');
  await userEvent.clear(count);await userEvent.type(count,'11');
  await userEvent.click(screen.getByRole('button',{name:'Generate quiz'}));
  expect(await screen.findByText('Choose a topic or a unit and between 3 and 10 questions.')).toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([input])=>path(input).endsWith('/teacher/quiz'))).toBe(false);
  await userEvent.clear(count);await userEvent.type(count,'3');
  await userEvent.click(screen.getByRole('button',{name:'Generate quiz'}));
  expect(await screen.findByLabelText('Question 1')).toHaveValue('Choose one');
  const generated=fetchMock.mock.calls.find(([input])=>path(input).endsWith('/teacher/quiz'));
  expect(JSON.parse(String(generated?.[1]?.body))).toMatchObject({classId:'class-2',questions:3});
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
    if (path(input).endsWith('/assignments/a1/submissions')) return json({assignment:{id:'a1',title:'Project',subject:'Science',group_name:'A',instructions:'Submit your project.',assignment_type:'upload',questions:[]},students:[],submissions:[]});
    return base(input,init);
  });
  show('/docente/calificar');
  expect(await screen.findByRole('heading',{name:'Assessments'})).toBeInTheDocument();
  expect(screen.queryByRole('navigation',{name:'Teacher tools'})).not.toBeInTheDocument();
  const review = await screen.findByRole('link',{name:'Review 2 submissions'});
  expect(review).toHaveAttribute('href','/docente/tareas/a1?from=assessments#entregas');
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
  const reviewLinks = () => screen.queryAllByRole('link', {name:/^Review \d+ submissions?$/});
  expect(reviewLinks()).toHaveLength(5);
  await userEvent.selectOptions(filter, screen.getByRole('option', {name:'8th grade · A · Lenguajes'}));
  expect(screen.getByRole('link', {name:'Reading project'})).toBeInTheDocument();
  expect(screen.getByRole('link', {name:'Essay'})).toBeInTheDocument();
  expect(screen.queryByRole('link', {name:'Older grade project'})).not.toBeInTheDocument();
  expect(screen.queryByRole('link', {name:'Science project'})).not.toBeInTheDocument();
  expect(screen.queryByRole('link', {name:'Group B project'})).not.toBeInTheDocument();
  expect(reviewLinks().map(link => link.textContent)).toEqual(['Review 2 submissions', 'Review 1 submission']);
  await userEvent.selectOptions(filter, screen.getByRole('option', {name:'8th grade · A · Art'}));
  expect(screen.getByText('No assignments for this class yet')).toBeInTheDocument();
  expect(reviewLinks()).toHaveLength(0);
  await userEvent.selectOptions(filter, '');
  expect(reviewLinks()).toHaveLength(5);
  await userEvent.type(screen.getByRole('searchbox', {name:'Search assignments…'}), 'science');
  expect(screen.getByRole('link', {name:'Science project'})).toBeInTheDocument();
  expect(reviewLinks()).toHaveLength(1);
});

it('pages the grading list ten at a time, with work to review first', async () => {
  const base = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input, init) => {
    if (path(input).endsWith('/teacher/assignments')) return json(Array.from({length: 12}, (_, i) => ({
      ...cls, id: `a${i}`, title: `Task ${i}`, assignment_type: 'qa', created_at: 1_000 + i, pending_count: i === 3 ? 7 : i === 10 ? 2 : 0,
    })));
    return base(input, init);
  });
  show('/docente/calificar');
  await screen.findByRole('link', {name:'Task 3'});
  const titles = () => screen.getAllByRole('link').map(link => link.textContent).filter(text => /^Task \d+$/.test(text ?? ''));
  // Most papers to review first, then the newest.
  expect(titles().slice(0, 3)).toEqual(['Task 3', 'Task 10', 'Task 11']);
  expect(titles()).toHaveLength(10);
  expect(screen.getByText('Showing 1–10 of 12 assignments')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', {name:'Next'}));
  expect(titles()).toEqual(['Task 1', 'Task 0']);
  expect(screen.getByText('Showing 11–12 of 12 assignments')).toBeInTheDocument();
});

it('publishes a description-only file assignment without generating questions', async () => {
  const base=fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input,init)=> {
    const url=path(input);
    if(url.endsWith('/rubric/generate')) return json({source:'Project accuracy.'});
    if(url.endsWith('/rubric/interpret')) {
      const {source,maxScore} = JSON.parse(String(init?.body));
      return json({version:1,source,maxScore,mode:'holistic',criteria:[],rules:[],questions:[]});
    }
    return url.endsWith('/teacher/assignments') && init?.method==='POST' ? json({id:'new-file'}) : base(input,init);
  });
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
  await userEvent.click(screen.getByRole('button',{name:'Generate from instructions'}));
  await waitFor(()=>expect(screen.getByLabelText('Criteria')).toHaveValue('Project accuracy.'));
  await userEvent.click(screen.getByRole('button',{name:'Interpret rubric'}));
  await userEvent.click(await screen.findByRole('button',{name:'Confirm interpretation'}));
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

it('spells out answer keys and sends the teacher rubric with the assignment', async () => {
  const base=fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input,init)=> {
    const url=path(input);
    if(url.endsWith('/teacher/assignments/generate')) return json({
      assignmentType:'qa', title:'Practice', instructions:'Answer these questions.', suggestedMaxScore:20,
      questions:[{text:'Pick one.', points:10, type:'mcq', options:['A','B','C','D'], answer:'B', fuentes:[]},{text:'Fill it in.', points:10, type:'fill_blank', answer:'', fuentes:[]}],
      fuentes:[], books:[], unitId:null, unitName:null, discipline:null,
    });
    if(url.endsWith('/teacher/assignments/rubric/interpret')) {
      const body = JSON.parse(String(init?.body));
      return json({version:1, source:body.source, maxScore:body.maxScore, mode:'points', criteria:[{id:'questions',label:'Questions',source:body.source,maxPoints:body.maxScore,levels:[]}],rules:[],questions:[]});
    }
    if(url.endsWith('/teacher/assignments') && init?.method==='POST') return json({id:'new-qa'});
    return base(input,init);
  });
  show('/docente/tareas/nueva');
  await userEvent.type(await screen.findByLabelText('Title'), 'Practice the unit');
  await userEvent.click(screen.getByRole('button',{name:'Continue'}));
  await userEvent.type(await screen.findByLabelText('What assignment would you like to create?'), 'Practice the unit');
  await userEvent.click(screen.getByRole('button',{name:'Generate questions'}));
  await userEvent.click((await screen.findAllByText('Pick one.'))[0]!);
  await userEvent.click(screen.getAllByText('Fill it in.')[0]!);
  expect(await screen.findByText('Correct answer: B')).toBeInTheDocument();
  expect(screen.getByText('Correct answer missing')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button',{name:'Continue'}));
  await userEvent.click(screen.getByRole('button',{name:'Generate from questions'}));
  expect(screen.getByLabelText('Criteria')).toHaveValue('Question 1: Pick one. (10)\nQuestion 2: Fill it in. (10)');
  await userEvent.click(screen.getByRole('button',{name:'Interpret rubric'}));
  await userEvent.click(await screen.findByRole('button',{name:'Confirm interpretation'}));
  expect(screen.getByRole('button',{name:'Interpret rubric'})).toBeDisabled();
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
  await userEvent.upload(await screen.findByLabelText(/^Submission file/),new File(['My work'],'work.txt',{type:'text/plain'}));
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

it('returns from an upload assignment to its saved student matching progress', async () => {
  const base = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input, init) => {
    const url = path(input);
    if (url.endsWith('/assignments/a1/submissions')) return json({
      assignment: { id: 'a1', title: 'Uploaded papers', subject: 'Science', instructions: 'Review papers.', assignment_type: 'upload', rubric: 'Accuracy', rubric_plan: null, max_score: 100, questions: [] },
      students: [], submissions: [],
    });
    if (url.endsWith('/mass-grading/a1')) return json({ documents: [], unassigned: [] });
    return base(input, init);
  });
  show('/docente/tareas/a1?from=assessments');
  const resume = await screen.findByRole('link', { name: 'Match students and manage uploads' });
  expect(resume).toHaveAttribute('href', '/docente/calificar/subir?assignment=a1');
  await userEvent.click(resume);
  expect(await screen.findByRole('heading', { name: 'Upload progress' })).toBeInTheDocument();
  await waitFor(() => expect(fetchMock.mock.calls.some(([input]) => path(input).endsWith('/mass-grading/a1'))).toBe(true));
  expect(fetchMock.mock.calls.some(([input, init]) => path(input).endsWith('/ai-grade') && init?.method === 'POST')).toBe(false);
});

it('keeps a typed score while filling untouched feedback when a grade arrives', async () => {
  const assignment = {id:'a1', title:'Essay', subject:'Science', instructions:'Explain.', assignment_type:'comprehension', rubric:'Accuracy', max_score:100, questions:[]};
  const submission = {id:'paper',student_id:'s1',nombre:'Ana',apellido:'Ruiz',content:'Essay text',status:'pending',released:0,score:null,extra_credit:0,feedback:null,ai_score:null,ai_feedback:null};
  const detail = {assignment,students:[],submissions:[submission]};
  const base = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input,init) => path(input).endsWith('/assignments/a1/submissions') ? json(detail) : base(input,init));
  show('/docente/tareas/a1?student=s1');
  const score = await screen.findByRole('spinbutton',{name:/Score/});
  await userEvent.type(score,'75');
  clients[0]!.setQueryData(['teacher','assignment-submissions','a1'],{...detail,submissions:[{...submission,status:'graded',ai_score:90,ai_feedback:'New AI feedback'}]});
  await waitFor(()=>expect(screen.getByLabelText('Feedback for the student')).toHaveValue('New AI feedback'));
  expect(screen.getByRole('spinbutton',{name:/Score/})).toHaveValue(75);
});

it.each([
  ['en','81 / 100','Select all drafts','Failed: 1','Retry failed grading'],
  ['es','81 / 100','Seleccionar todos los borradores','Fallidos: 1','Reintentar calificación fallida'],
])('renders grading controls in %s',async (language,score,all,count,retry)=>{
  localStorage.setItem('arcadia.lang',language!);
  const base=fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async(input,init)=>{
    const url=path(input);
    if(url.endsWith('/assignments/a1/submissions')) return json({
      assignment:{id:'a1',title:'Essay',assignment_type:'upload',instructions:'Explain',rubric:'Accuracy',questions:[],max_score:100},
      students:[],submissions:[{id:'p1',student_id:'s1',nombre:'Ana',apellido:'Ruiz',status:'graded',released:0,ai_score:81,grading_method:'ai',state:'pending',canRelease:true}],
    });
    if(url.endsWith('/grade-status')) return json({matchingActive:false,submissions:[{id:'p2',status:'pending',released:0,graded_at:null,active:0,state:'failed',reviewRequired:false,canRetry:true,canRelease:false,canRegrade:false}]});
    return base(input,init);
  });
  show('/docente/tareas/a1');
  expect(await screen.findByText(score!)).toBeInTheDocument();
  expect(screen.getByRole('checkbox',{name:all!})).toBeInTheDocument();
  expect(await screen.findByRole('button',{name:retry!})).toBeEnabled();
  expect(screen.getByText(new RegExp(count!))).toBeInTheDocument();
});

it('collects optional regrade guidance and hides empty instructions', async () => {
  const base=fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async(input,init)=>{
    const url=path(input);
    if(url.endsWith('/assignments/a1/submissions')) return json({
      assignment:{id:'a1',title:'Essay',assignment_type:'upload',instructions:'  ',rubric:'Accuracy',questions:[],max_score:100},
      students:[],submissions:[{id:'p1',student_id:'s1',nombre:'Ana',apellido:'Ruiz',content:'',status:'graded',released:0,ai_score:81,ai_feedback:'Good',grading_method:'ai',state:'pending',canRelease:true}],
    });
    if(url.endsWith('/grade-status')) return json({matchingActive:false,submissions:[{id:'p1',state:'pending',released:0,canRegrade:true}]});
    if(url.endsWith('/regrade')) return json({queued:1});
    return base(input,init);
  });
  show('/docente/tareas/a1?student=s1');
  await userEvent.click(await screen.findByRole('button',{name:'Request regrade'}));
  expect(screen.queryByRole('heading',{name:'Instructions'})).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([input])=>path(input).endsWith('/regrade'))).toBe(false);
  await userEvent.type(screen.getByLabelText('Regrade guidance (optional)'),'Check the strategic example.');
  await userEvent.click(screen.getByRole('button',{name:'Start regrade'}));
  await waitFor(()=>expect(fetchMock.mock.calls.some(([input,init])=>path(input).endsWith('/regrade') && JSON.parse(String(init?.body)).guidance==='Check the strategic example.')).toBe(true));
});

it('requires reconciliation of manual edits after a rubric change',async()=>{
 const assignment={id:'a1',title:'Essay',assignment_type:'upload',instructions:'',rubric:'Accuracy',rubric_version:1,questions:[],max_score:100};
 const submission={id:'p1',student_id:'s1',nombre:'Ana',apellido:'Ruiz',content:'',status:'graded',released:0,ai_score:81,ai_feedback:'Good',grading_method:'ai',canRelease:true};
 const detail={assignment,students:[],submissions:[submission]};
 const base=fetchMock.getMockImplementation()!;
 fetchMock.mockImplementation(async(input,init)=>path(input).endsWith('/assignments/a1/submissions')?json(detail):base(input,init));
 show('/docente/tareas/a1?student=s1');
 const score=await screen.findByRole('spinbutton',{name:/Score/});
 await userEvent.clear(score);await userEvent.type(score,'75');
 clients[0]!.setQueryData(['teacher','assignment-submissions','a1'],{...detail,assignment:{...assignment,rubric_version:2}});
 const reset=await screen.findByRole('button',{name:'Discard edits and review the current rubric'});
 expect(screen.getByRole('button',{name:'Review and publish grade'})).toBeDisabled();
 expect(score).toHaveValue(75);
 await userEvent.click(reset);
 expect(score).toHaveValue(81);
});

it('shows a student profile with grades by assignment and recent questions', async () => {
  const base = fetchMock.getMockImplementation()!;
  const prompts = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, agent: 'explica', subject: 'Lenguajes', prompt: `Question ${i}`, response_preview: 'Answer', created_at: 1_800_000_000 - i }));
  fetchMock.mockImplementation(async (input, init) => {
    const url = path(input);
    if (url.endsWith('/teacher/student/s1')) return json({
      id: 's1', nombre: 'Luis', apellido: 'Paz', grade: 7, group_name: 'A', promptsToday: 2, totalPrompts: 10, sessions: 4,
      subjects: [{ subject: 'Lenguajes', count: 10 }], lastActive: 1_800_000_000,
      assignments: [
        { id: 'a1', title: 'Essay', subject: 'Lenguajes', due_at: 1_799_000_000, max_score: 20, submitted_at: 1_799_100_000, late: true, status: 'graded', score: 15 },
        { id: 'a2', title: 'Poem', subject: 'Lenguajes', due_at: 1_799_000_000, max_score: 100, submitted_at: null, late: false, status: 'missing', score: null },
      ],
      assignmentSummary: { assigned: 2, submitted: 1, late: 1, missing: 1, awaitingReview: 0, graded: 1, average: 75 },
    });
    if (url.endsWith('/teacher/student/s1/prompts')) return json({ student: { id: 's1' }, prompts });
    return base(input, init);
  });
  show('/docente/alumnos/s1');
  expect(await screen.findByText('75%')).toBeInTheDocument();
  expect(screen.getByText('1 / 2')).toBeInTheDocument();
  const grades = screen.getByRole('table', { name: 'Grades by assignment' });
  expect(within(grades).getByRole('link', { name: 'Essay' })).toHaveAttribute('href', '/docente/tareas/a1?student=s1');
  expect(within(grades).getByText('15 / 20')).toBeInTheDocument();
  expect(within(grades).getByText('Late')).toBeInTheDocument();
  expect(within(grades).getByText('Missing')).toBeInTheDocument();
  expect(await screen.findByText('Question 7')).toBeInTheDocument();
  expect(screen.queryByText('Question 9')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Show all (10)' }));
  expect(screen.getByText('Question 9')).toBeInTheDocument();
});
