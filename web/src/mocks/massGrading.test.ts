import { server } from './server';
import { api } from './handlers/util';
import { db, resetDb } from './db';

it('runs a mock upload, paper removal, matching retry, confirmation, regrade and selected release',async()=>{
  resetDb();
  server.listen({onUnhandledRequest:'error'});
  async function request(path:string, body?:unknown, method=body===undefined?'GET':'POST') {
    const response=await fetch(api('/teacher/'+path),{method,headers:{Authorization:'Bearer mock.docente@demo.mx','Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    expect(response.ok).toBe(true);
    return response.json();
  }
  try {
    const [cls]=await request('classes');
    const {source}=await request('assignments/rubric/generate',{instructions:'Explain the answer.',maxScore:100});
    const plan=await request('assignments/rubric/interpret',{source,maxScore:100});
    const {id}=await request('assignments',{classId:cls.id,title:'Demo upload',instructions:'Explain',assignmentType:'upload',rubric:source,rubricPlan:plan});
    await request(`assignments/${id}/rubric-plan`,{...plan, criteria:plan.criteria.map((c:{label:string})=>({...c,label:'Revised'}))},'PUT');
    const batch=`mass-grading/${id}`;
    await request(batch+'/files',{id:'demo-paper',file:{filename:'paper.pdf',file_data:btoa('demo')}});
    await request(batch+'/files',{id:'extra-paper',file:{filename:'extra.pdf',file_data:btoa('extra')}});
    expect(await request('mass-grading/papers/extra-paper/hide',{})).toEqual({id:'extra-paper',hidden:true});
    expect((await request(batch)).documents.map((d:{id:string})=>d.id)).toEqual(['demo-paper']);
    await request(batch);
    const progress=await request(batch);
    expect(progress.documents[0].status).toBe('error');
    expect((await request(batch+'/retry',{})).queued).toBe(1);
    await request(batch);
    await request('mass-grading/papers/demo-paper/match',{studentId:progress.unassigned[0].id});
    await request(batch+'/grade-status');
    const status=await request(batch+'/grade-status');
    const sub=status.submissions[0];
    expect(sub.canRegrade).toBe(true);
    await request(batch+`/papers/${sub.id}/regrade`,{});
    db.submissions.find(s=>s.id===sub.id)!.gradingError='grade_evaluation_failed';
    expect((await request(batch+'/retry-grading',{submissionId:sub.id})).queued).toBe(1);
    await request(batch+'/grade-status');
    expect(await request(`assignments/${id}/release-selected`,{submissionIds:[sub.id],rubricVersion:1})).toEqual({published:1});
    expect((await request(`assignments/${id}/submissions`)).submissions[0]).toMatchObject({released:1,state:'returned'});
  } finally { server.close(); resetDb(); }
});
