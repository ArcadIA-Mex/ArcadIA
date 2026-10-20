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
  expect(teacherRoutes).toHaveLength(23);
  expect(new Set(teacherRoutes.map(r=>r.path)).size).toBe(23);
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
