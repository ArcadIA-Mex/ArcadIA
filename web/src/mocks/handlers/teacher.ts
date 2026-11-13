import { gradingState, MAX_GRADING_ATTEMPTS } from '@shared/grading/gradingState';
import type { GradeStatusResponse, MassGradingProgress } from '@shared/grading/api';
import { validateRubricPlan } from '@shared/grading/rubricContract';
import type { SubmissionFile } from '@/api';
import { http, HttpResponse } from 'msw';
import type {
  AssignmentQuestion,
  AssignmentSubmissionsResponse,
  ClassRow,
  CreateAssignmentData,
  GenerateAssignmentData,
  GenerateAssignmentResult,
  StudentStat,
  TeacherAssignmentListItem,
} from '@/api';
import type { RubricCriterion } from '@/api/proposed';
import { classStats } from '../data';
import { mockPrompts } from '../prompts';
import type { MockAssignment } from '../db';
import { db, submissionFiles } from '../db';
import { draftGrade } from './grading';
import { draftPublishedResponse, markMockDraftPublished } from './drafts';
import { mockFileSource, mockFileSourceRef } from './files';
import { api, badRequest, forbidden, isResponse, latency, newId, notFound, nowS, requireRole } from './util';

const now = nowS();

function teacherClasses(teacherId: string) {
  return db.classes.filter((c) => c.teacher_ids.includes(teacherId) && c.is_active);
}

function ownAssignment(teacherId: string, id: string): MockAssignment | Response {
  const a = db.assignments.find((x) => x.id === id);
  if (!a) return notFound();
  if (a.teacher_id !== teacherId) return forbidden();
  return a;
}

function studentName(id: string) {
  const s = db.students.find((x) => x.id === id);
  return { nombre: s?.nombre ?? '', apellido: s?.apellido ?? '' };
}

function toClassRow(c: (typeof db.classes)[number]): ClassRow {
  return { ...c, student_count: c.student_ids.length };
}

/** Mirrors the API: this teacher's assignments for the student's class with the student's own submission. */
function studentHistory(teacherId: string, studentId: string) {
  const now = nowS();
  const assignments = db.assignments
    .filter((a) => a.teacher_id === teacherId && db.classes.find((c) => c.id === a.class_id)?.student_ids.includes(studentId))
    .sort((x, y) => (y.due_at ?? y.created_at) - (x.due_at ?? x.created_at))
    .map((a) => {
      const sub = db.submissions.find((s) => s.assignment_id === a.id && s.student_id === studentId);
      const released = sub?.review.status === 'released';
      return {
        id: a.id, title: a.title, subject: db.classes.find((c) => c.id === a.class_id)?.subject ?? '', due_at: a.due_at, max_score: a.max_score,
        submitted_at: sub?.submitted_at ?? null, late: !!sub && a.due_at != null && sub.submitted_at > a.due_at,
        status: released ? 'graded' as const : sub ? 'submitted' as const : a.due_at != null && a.due_at < now ? 'missing' as const : 'not_submitted' as const,
        score: released ? sub?.review.score ?? null : null,
      };
    });
  const graded = assignments.filter((a) => a.status === 'graded' && a.score != null);
  const percents = graded.map((a) => (a.score ?? 0) / a.max_score * 100);
  return { assignments, assignmentSummary: {
    assigned: assignments.length,
    submitted: assignments.filter((a) => a.status === 'submitted' || a.status === 'graded').length,
    late: assignments.filter((a) => a.late).length,
    missing: assignments.filter((a) => a.status === 'missing').length,
    awaitingReview: assignments.filter((a) => a.status === 'submitted').length,
    graded: graded.length,
    average: percents.length ? Math.round(percents.reduce((sum, p) => sum + p, 0) / percents.length * 10) / 10 : null,
  } };
}

function submissionsResponse(a: MockAssignment): AssignmentSubmissionsResponse {
  const cls = db.classes.find((c) => c.id === a.class_id)!;
  return {
    assignment: {
      id: a.id, title: a.title, subject: cls.subject, grade: cls.grade, group_name: cls.group_name,
      instructions: a.instructions, assignment_type: a.assignment_type, assignment_number: a.assignment_number,
      questions: a.questions, max_score: a.max_score, due_at: a.due_at, rubric_version:a.rubricVersion ?? 0, rubric_plan:a.rubricPlan ? JSON.stringify(a.rubricPlan) : null, rubric: a.rubricSource ?? (a.rubric ? a.rubric.criteria.map((c) => `${c.name} (${c.max_points})`).join('\n') : null),
    },
    students: cls.student_ids.flatMap(id => {
      const student = db.students.find(item => item.id === id);
      return student ? [{ id: student.id, nombre: student.nombre, apellido: student.apellido }] : [];
    }),
    submissions: db.submissions
      .filter((s) => s.assignment_id === a.id)
      .map((s) => {
        const file = submissionFiles.get(s.id);
        const status = s.review.status === 'ungraded' ? 'pending' : 'graded';
        const method = s.review.original_ai_score != null ? 'ai' : s.review.score != null ? 'manual' : null;
        return {
        ...gradingState({assignment_type:a.assignment_type,rubric:a.rubricSource ?? a.rubric?.id ?? null,rubric_version:a.rubricVersion ?? 0}, {
          released:Number(s.review.status === 'released'),status, ai_score:s.review.original_ai_score, score:s.review.score,
          grading_error:s.gradingError, grading_method:method, grading_token:null, grading_attempts:s.gradingError ? MAX_GRADING_ATTEMPTS : 0, draft_version:a.rubricVersion ?? 0, filename:file?.filename ?? null,
        }),
        id: s.id,
        content: s.content,
        filename: file?.filename ?? null,
        mime_type: file?.mime_type ?? null,
        size_bytes: file ? Math.floor((file.file_data.length * 3) / 4) : null,
        score: s.review.score,
        feedback: s.review.feedback,
        status,
        submitted_at: s.submitted_at,
        graded_at: s.review.approved_at,
        ai_score: s.review.original_ai_score,
        ai_feedback: s.review.feedback,
        grading_method:method, grading_error:s.gradingError ?? null,
        released: s.review.status === 'released' ? 1 : 0,
        // Demo only: spread the draft score across the confirmed criteria.
        criteria_scores: a.rubricPlan && s.review.original_ai_score != null ? a.rubricPlan.criteria.map(c => ({
          id: c.id, label: c.label, maxPoints: c.maxPoints,
          score: c.maxPoints == null ? null : Math.round(c.maxPoints * (s.review.original_ai_score ?? 0) / a.max_score),
          explanation: 'Evaluación de demostración generada a partir de la propuesta de la IA.', evidence: [],
        })) : null,
        student_id: s.student_id,
        ...studentName(s.student_id),
        };
      }),
  };
}

function audit(subId: string, action: 'ai_draft' | 'edit' | 'approve' | 'release', oldScore: number | null, newScore: number | null, note: string | null = null) {
  (db.audit[subId] ??= []).push({ id: newId('au'), action, actor_name: 'Guadalupe Hernández Ríos', at: nowS(), old_score: oldScore, new_score: newScore, note });
}

function generateQuestions(prompt: string, unitName: string): AssignmentQuestion[] {
  const libro = 'Saberes y pensamiento científico. Segundo grado';
  const f = (pagina: number) => [{ chunkId: `ch-${pagina}`, libro, materia: 'Matemáticas', pagina, excerpt: `Fragmento de "${unitName}", página ${pagina}.` }];
  return [
    { text: `Según tu libro, ¿cuál es la idea principal de "${unitName}"?`, type: 'open', points: 30, fuentes: f(80) },
    { text: `Resuelve: 4x + 6 = 30. ¿Cuánto vale x?`, type: 'mcq', points: 20, options: ['x = 4', 'x = 6', 'x = 9', 'x = 24'], answer: 'x = 6', fuentes: f(84) },
    { text: 'Toda ecuación lineal con una incógnita tiene exactamente una solución.', type: 'true_false', points: 20, options: ['Verdadero', 'Falso'], answer: 'Verdadero', fuentes: f(81) },
    { text: `Relaciona "${prompt.slice(0, 60)}" con un ejemplo de tu vida diaria y explícalo.`, type: 'open', points: 30, fuentes: f(90) },
  ];
}

export const teacherHandlers = [
  http.post(api('/teacher/assignments/rubric/generate'), async ({request}) => {
    const u=requireRole(request,'docente'); if(isResponse(u)) return u;
    const {instructions,maxScore} = await request.json() as {instructions:string;maxScore:number};
    return HttpResponse.json({source:`${instructions} (${maxScore})`});
  }),
  http.post(api('/teacher/assignments/rubric'), async ({request}) => {
    const u=requireRole(request,'docente'); if(isResponse(u)) return u;
    const {file:{filename,file_data}} = await request.json() as {file:SubmissionFile};
    const text = filename.endsWith('.txt') ? new TextDecoder().decode(Uint8Array.from(atob(file_data), c=>c.charCodeAt(0))) : 'Accuracy (100)';
    return HttpResponse.json({filename,text,lowConfidence:false});
  }),
  http.post(api('/teacher/assignments/rubric/interpret'), async ({request}) => {
    const u=requireRole(request,'docente'); if(isResponse(u)) return u;
    const {source,maxScore} = await request.json() as {source:string;maxScore:number};
    return HttpResponse.json({version:1,source,maxScore,mode:'points',criteria:[{id:'overall',label:'Overall',source,maxPoints:maxScore,levels:[]}],rules:[],questions:[]});
  }),
  http.put(api('/teacher/assignments/:id/rubric-plan'), async ({request,params}) => {
    const u=requireRole(request,'docente'); if(isResponse(u)) return u;
    const a=ownAssignment(u.id,String(params.id)); if(isResponse(a)) return a;
    const body=await request.json() as {source:string};
    try {
      const plan=validateRubricPlan(body,body.source,a.max_score);
      if(JSON.stringify(plan)===JSON.stringify(a.rubricPlan)) return HttpResponse.json({ok:true});
      a.rubricPlan=plan;
    } catch { return HttpResponse.json({errorCode:'rubric_plan_invalid'},{status:400}); }
    a.rubricSource=body.source; a.rubricVersion=(a.rubricVersion ?? 0)+1;
    for(const s of db.submissions.filter(s=>s.assignment_id===a.id && s.review.status==='draft')) s.review.status='ungraded';
    return HttpResponse.json({ok:true});
  }),
  http.post(api('/teacher/assignments/:id/release-selected'),async ({request,params})=>{
    const u=requireRole(request,'docente'); if(isResponse(u)) return u;
    const a=ownAssignment(u.id,String(params.id)); if(isResponse(a)) return a;
    const {submissionIds,rubricVersion}=await request.json() as {submissionIds:string[];rubricVersion?:number};
    let published=0;
    if((rubricVersion ?? 0)===(a.rubricVersion ?? 0)) for(const s of db.submissions.filter(s=>s.assignment_id===a.id && submissionIds.includes(s.id))) {
      if(s.review.status!=='draft' && s.review.status!=='approved') continue;
      s.review.status='released'; s.review.released_at=nowS(); published++;
    }
    return HttpResponse.json({published});
  }),
  http.all(api('/teacher/mass-grading/*'),async ({request})=>{
    const u=requireRole(request,'docente'); if(isResponse(u)) return u;
    const [id,action,paperId,operation]=new URL(request.url).pathname.split('/mass-grading/')[1]!.split('/');
    const a=id==='papers' ? db.assignments.find(a=>a.papers?.some(p=>p.id===action)) : db.assignments.find(a=>a.id===id);
    if(!a || a.teacher_id!==u.id) return notFound();
    const papers=a.papers ??= [];
    const roster=db.classes.find(c=>c.id===a.class_id)!.student_ids;
    const subs=()=>db.submissions.filter(s=>s.assignment_id===a.id);
    if(id==='papers'){
      const paper=papers.find(p=>p.id===action)!;
      if(request.method==='DELETE' && !paper.submissionId) { a.papers=papers.filter(p=>p.id!==paper.id);return HttpResponse.json({ok:true}); }
      if(paperId==='file' && request.method==='GET') return HttpResponse.json(paper.file);
      if(request.method!=='POST' || !['match','unmatch'].includes(paperId ?? '')) return notFound();
      const {studentId}=await request.json() as {studentId:string};
      if(paperId==='match' && (!roster.includes(studentId) || subs().some(s=>s.student_id===studentId))) return badRequest('Student unavailable');
      if(paper.submissionId){
        if(subs().some(s=>s.id===paper.submissionId && s.review.status==='released')) return badRequest('Released');
        db.submissions=db.submissions.filter(s=>s.id!==paper.submissionId);
        submissionFiles.delete(paper.submissionId);
      }
      paper.status='error'; delete paper.submissionId; delete paper.studentId;
      if(paperId==='match'){
        paper.submissionId=newId('sub'); paper.studentId=studentId; paper.status='graded';
        submissionFiles.set(paper.submissionId,paper.file);
        db.submissions.push({id:paper.submissionId,assignment_id:a.id,student_id:studentId,content:'',submitted_at:nowS(),review:{
          status:'ungraded',score:null,feedback:null,original_ai_score:null,bonus_points:0,approved_at:null,released_at:null,criteria:null,
        }});
      }
      return HttpResponse.json({ok:true});
    }
    if(action==='files' && request.method==='POST'){
      const body=await request.json() as {id:string;file:SubmissionFile};
      if(!a.rubric && !a.rubricSource) return badRequest('Rubric required');
      if(!papers.some(p=>p.id===body.id)) {
        if(papers.length>=45) return badRequest('Too many papers');
        const mime_type=body.file.filename.match(/\.pdf$/i)?'application/pdf':body.file.filename.match(/\.png$/i)?'image/png':'image/jpeg';
        papers.push({id:body.id,file:{...body.file,mime_type},status:'pending'});
      }
      return HttpResponse.json({id:body.id});
    }
    if(action==='papers' && operation==='regrade' && request.method==='POST'){
      const body=await request.json() as {guidance?:unknown};
      if(body.guidance!==undefined && (typeof body.guidance!=='string' || body.guidance.length>2000)) return HttpResponse.json({errorCode:'grade_invalid_guidance'},{status:400});
      const s=subs().find(s=>s.id===paperId && s.review.status==='draft');
      if(!s) return HttpResponse.json({errorCode:'grade_draft_unavailable'},{status:409});
      s.regradeGuidance=typeof body.guidance==='string'?body.guidance.trim():undefined;
      s.review.status='ungraded';
      return HttpResponse.json({queued:1});
    }
    if(action==='retry' && request.method==='POST'){
      const failed=papers.filter(p=>p.status==='error'); failed.forEach(p=>{p.status='pending';});
      return HttpResponse.json({queued:failed.length});
    }
    if(action==='retry-grading' && request.method==='POST') {
      const {submissionId}=await request.json() as {submissionId?:string};
      // Same rule as the backend: the shared canRetry flag.
      const retryable=new Set(submissionsResponse(a).submissions.filter(s=>s.canRetry && (!submissionId || s.id===submissionId)).map(s=>s.id));
      const failed=subs().filter(s=>retryable.has(s.id));
      failed.forEach(s=>{delete s.gradingError;});
      return HttpResponse.json({queued:failed.length});
    }
    if(action==='grade-status' && request.method==='GET'){
      const submissions:GradeStatusResponse['submissions']=submissionsResponse(a).submissions.map(s=>({id:s.id,status:s.status,released:s.released,graded_at:s.graded_at,active:s.state==='grading'?1:0,
        state:s.state,reviewRequired:s.reviewRequired,canRetry:s.canRetry,canRelease:s.canRelease,canRegrade:s.canRegrade}));
      for(const s of subs().filter(s=>s.review.status==='ungraded' && !s.gradingError && (a.rubric || a.rubricSource) && submissionFiles.has(s.id))){
        s.review={...s.review,...draftGrade(a,'Demo submission'.repeat(30)),status:'draft'};
      }
      return HttpResponse.json<GradeStatusResponse>({submissions,matchingActive:papers.some(p=>p.status==='pending')});
    }
    if(!action && request.method==='GET'){
      const documents=papers.map(p=>({id:p.id,filename:p.file.filename,status:p.status,student_name:p.studentId ?? null,
        assigned_name:p.studentId ? Object.values(studentName(p.studentId)).join(' ') : null,error_message:p.status==='error'?'mass_name_uncertain':null}));
      papers.filter(p=>p.status==='pending').forEach(p=>{p.status='error';});
      return HttpResponse.json<MassGradingProgress>({documents,canUpload:!!(a.rubricSource || a.rubric),unassigned:roster.filter(id=>!subs().some(s=>s.student_id===id)).map(id=>({id,...studentName(id)}))});
    }
    return notFound();
  }),

  http.get(api('/teacher/classes'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    return HttpResponse.json(teacherClasses(u.id).map(toClassRow));
  }),

  http.get(api('/teacher/classes/:id'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const c = teacherClasses(u.id).find((x) => x.id === params.id);
    return c ? HttpResponse.json(toClassRow(c)) : notFound();
  }),

  http.get(api('/teacher/class-stats-all'), ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const cohorts = new Map(teacherClasses(u.id).map(c => [`${c.grade}-${c.group_name}`, c]));
    return HttpResponse.json([...cohorts].map(([key, c]) => ({ grade: c.grade, group_name: c.group_name, ...(classStats[key] ?? { totalStudents: 0, activeToday: 0, promptsToday: 0 }) })));
  }),

  http.get(api('/teacher/class-stats'), ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const url = new URL(request.url);
    const key = `${url.searchParams.get('grade')}-${url.searchParams.get('group')}`;
    return HttpResponse.json(classStats[key] ?? { totalStudents: 0, activeToday: 0, promptsToday: 0 });
  }),

  http.get(api('/teacher/students/:grade/:group'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const cls = teacherClasses(u.id).find((c) => String(c.grade) === params.grade && c.group_name === params.group);
    const activity: Record<string, [number, number | null]> = {
      'u-stu-1': [12, now - 600], 's-2': [7, now - 3600], 's-3': [0, now - 9 * 86400], 's-4': [0, null], 's-5': [5, now - 7200], 's-6': [2, now - 86400],
    };
    const rows: StudentStat[] = (cls?.student_ids ?? []).map((id) => ({
      id, ...studentName(id), prompts_today: activity[id]?.[0] ?? 0,
      last_activity: (activity[id]?.[1] ?? 0) >= now - 86400 ? activity[id]![1] : null, last_seen: activity[id]?.[1] ?? null,
    }));
    return HttpResponse.json(rows);
  }),

  http.get(api('/teacher/class-activity'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const url = new URL(request.url);
    const cls = teacherClasses(u.id).find((c) => String(c.grade) === url.searchParams.get('grade') && c.group_name === url.searchParams.get('group'));
    if (!cls) return forbidden();
    const prompts = mockPrompts.filter((p) => cls.student_ids.includes(p.student_id));
    const count = <K extends 'agent' | 'subject'>(key: K) =>
      Object.entries(prompts.reduce<Record<string, number>>((m, p) => ({ ...m, [p[key]]: (m[p[key]] ?? 0) + 1 }), {}))
        .map(([k, n]) => ({ [key]: k, count: n }))
        .sort((a, b) => b.count - a.count);
    return HttpResponse.json({
      recentPrompts: prompts.slice(0, 12).map((p) => ({ id: p.id, agent: p.agent, subject: p.subject, prompt: p.prompt, created_at: p.created_at, ...studentName(p.student_id) })),
      agentUsage: count('agent'),
      topSubjects: count('subject'),
    });
  }),

  http.get(api('/teacher/monitor'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(200);
    const url = new URL(request.url);
    const grade = url.searchParams.get('grade');
    const group = url.searchParams.get('group');
    const agent = url.searchParams.get('agent');
    const limit = Number(url.searchParams.get('limit') ?? 50);
    const cursor = JSON.parse(url.searchParams.get('cursor') ?? 'null') as { created_at: number; id: string } | null;
    const classId = url.searchParams.get('classId');
    const classes = teacherClasses(u.id).filter((c) => (!classId || c.id === classId) && (!grade || String(c.grade) === grade) && (!group || c.group_name === group));
    const ids = new Set(classes.flatMap((c) => c.student_ids));
    const rows = mockPrompts
      .filter((p) => ids.has(p.student_id) && (!agent || p.agent === agent))
      .filter(p => !cursor || p.created_at < cursor.created_at || p.created_at === cursor.created_at && p.id < cursor.id)
      .sort((a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id))
      .slice(0, limit)
      .map((p) => {
        const st = db.students.find((s) => s.id === p.student_id)!;
        return { id: p.id, agent: p.agent, subject: p.subject, prompt: p.prompt, response_preview: p.response_preview, created_at: p.created_at, nombre: st.nombre, apellido: st.apellido, grade: st.grade, group_name: st.group_name };
      });
    const last = rows.at(-1);
    return HttpResponse.json(url.searchParams.get('paged') === 'true' ? { items: rows, nextCursor: rows.length === limit && last ? JSON.stringify({ created_at: last.created_at, id: last.id }) : null } : rows);
  }),

  http.get(api('/teacher/student/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const st = db.students.find((s) => s.id === params.id);
    if (!st || !teacherClasses(u.id).some((c) => c.student_ids.includes(st.id))) return forbidden();
    const prompts = mockPrompts.filter((p) => p.student_id === st.id);
    const subjects = Object.entries(prompts.reduce<Record<string, number>>((m, p) => ({ ...m, [p.subject]: (m[p.subject] ?? 0) + 1 }), {})).map(([subject, count]) => ({ subject, count }));
    return HttpResponse.json({
      id: st.id, nombre: st.nombre, apellido: st.apellido, grade: st.grade, group_name: st.group_name,
      promptsToday: prompts.filter((p) => p.created_at > nowS() - 86400).length, totalPrompts: prompts.length * 3, sessions: 9, subjects,
      lastActive: prompts.reduce<number | null>((latest, p) => Math.max(latest ?? 0, p.created_at), null),
      ...studentHistory(u.id, st.id),
    });
  }),

  http.get(api('/teacher/student/:id/prompts'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const st = db.students.find((s) => s.id === params.id);
    if (!st || !teacherClasses(u.id).some((c) => c.student_ids.includes(st.id))) return forbidden();
    return HttpResponse.json({
      student: { id: st.id, nombre: st.nombre, apellido: st.apellido, grade: st.grade, group_name: st.group_name },
      prompts: mockPrompts.filter((p) => p.student_id === st.id).map((p) => ({ id: p.id, agent: p.agent, subject: p.subject, prompt: p.prompt, response_preview: p.response_preview, created_at: p.created_at })),
    });
  }),

  http.get(api('/teacher/curriculum'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const classId = new URL(request.url).searchParams.get('classId') ?? '';
    const cur = db.curriculum[classId];
    return cur ? HttpResponse.json(cur) : notFound();
  }),

  http.post(api('/teacher/assignments/generate'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(1200);
    const body = (await request.json()) as GenerateAssignmentData;
    if (!body.prompt?.trim()) return badRequest('Describe la tarea que quieres crear');
    const sourceFiles = mockFileSource(u.id, body.fileIds);
    if (isResponse(sourceFiles)) return sourceFiles;
    const cur = body.classId ? db.curriculum[body.classId] : undefined;
    const units = cur?.books.flatMap((b) => b.disciplines.flatMap((d) => d.units.flatMap((n) => [n, ...n.children]))) ?? [];
    const unit = units.find((n) => n.id === body.tocItemId) ?? units[0];
    const questions = generateQuestions(body.prompt, unit?.title ?? 'el tema');
    // Grounded on files, every question cites the first file, as the server's M1 handle would.
    const subject = db.classes.find((c) => c.id === body.classId)?.subject ?? '';
    const fileRefs = sourceFiles.map((file) => mockFileSourceRef(file, subject));
    const result: GenerateAssignmentResult = {
      assignmentType: 'qa',
      title: unit ? `${unit.title}: práctica guiada` : 'Tarea',
      instructions: 'Lee con atención cada pregunta. Responde con tus palabras y usa tu libro como apoyo.',
      suggestedMaxScore: 100,
      questions: questions.map((q) => ({ ...q, points: q.points ?? 10, type: q.type ?? 'open', ...(fileRefs.length ? { fuentes: [fileRefs[0]!] } : {}) })),
      fuentes: fileRefs.length ? fileRefs : questions.flatMap((q) => q.fuentes ?? []),
      books: fileRefs.length ? sourceFiles.map((f) => f.filename) : cur ? cur.books.map((b) => b.title) : [],
      unitId: unit?.id ?? null,
      unitName: unit?.title ?? null,
      discipline: 'Matemáticas',
      ...(fileRefs.length ? { files: sourceFiles.map(({ id, filename }) => ({ id, filename })), truncated: false } : {}),
    };
    return HttpResponse.json(result);
  }),

  http.post(api('/teacher/assignments'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const body = (await request.json()) as CreateAssignmentData;
    const cls = teacherClasses(u.id).find((c) => c.id === body.classId);
    if (!cls) return forbidden();
    const number = db.assignments.filter((a) => a.class_id === cls.id).length + 1;
    const a: MockAssignment = {
      id: newId('a'), class_id: cls.id, teacher_id: u.id, teacher_nombre: u.nombre, teacher_apellido: u.apellido,
      title: body.title?.trim() || `Tarea ${number}`, instructions: body.instructions, assignment_type: body.assignmentType ?? 'qa',
      questions: body.questions ?? [], max_score: body.maxScore ?? 100, due_at: body.dueAt ?? null, created_at: nowS(),
      rubricSource:body.rubric, rubricPlan:body.rubricPlan ?? undefined, rubricVersion:0,
      assignment_number: number,
      rubric: body.rubric?.trim() ? { id: newId('r'), criteria: parseCriteria(body.rubric), source_filename: null } : null,
    };
    if (!markMockDraftPublished(u.id, body.draftId, 'assignment', a.id)) return draftPublishedResponse();
    db.assignments.push(a);
    return HttpResponse.json({ id: a.id, grade: cls.grade, group_name: cls.group_name, subject: cls.subject, assignment_number: number });
  }),

  http.get(api('/teacher/assignments'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const rows: TeacherAssignmentListItem[] = db.assignments
      .filter((a) => a.teacher_id === u.id)
      .sort((a, b) => b.created_at - a.created_at)
      .map((a) => {
        const cls = db.classes.find((c) => c.id === a.class_id)!;
        const subs = db.submissions.filter((s) => s.assignment_id === a.id);
        return {
          id: a.id, grade: cls.grade, group_name: cls.group_name, subject: cls.subject, title: a.title, instructions: a.instructions,
          due_at: a.due_at, created_at: a.created_at, assignment_type: a.assignment_type, max_score: a.max_score,
          assignment_number: a.assignment_number, submission_count: subs.length,
          pending_count: subs.filter((s) => s.review.status !== 'released').length,
        };
      });
    return HttpResponse.json(rows);
  }),

  http.delete(api('/teacher/assignments/:id'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const a = ownAssignment(u.id, String(params.id));
    if (isResponse(a)) return a;
    db.assignments = db.assignments.filter((x) => x.id !== a.id);
    db.submissions = db.submissions.filter((s) => s.assignment_id !== a.id);
    return HttpResponse.json({ ok: true });
  }),

  http.get(api('/teacher/assignments/:id/submissions'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const a = ownAssignment(u.id, String(params.id));
    return isResponse(a) ? a : HttpResponse.json(submissionsResponse(a));
  }),

  http.get(api('/teacher/assignments/:id/csv'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const a = ownAssignment(u.id, String(params.id));
    if (isResponse(a)) return a;
    const lines = ['Estudiante,Estado,Calificación IA,Bonus,Calificación final'];
    for (const s of db.submissions.filter((x) => x.assignment_id === a.id)) {
      const n = studentName(s.student_id);
      const final = s.review.score === null ? '' : String(s.review.score + s.review.bonus_points);
      lines.push(`"${n.nombre} ${n.apellido}",${s.review.status},${s.review.original_ai_score ?? ''},${s.review.bonus_points},${final}`);
    }
    return HttpResponse.json({ csv: lines.join('\n'), filename: `${a.title}.csv` });
  }),

  // AI draft for every ungraded submission (existing endpoint).
  http.post(api('/teacher/assignments/:id/ai-grade'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const a = ownAssignment(u.id, String(params.id));
    if (isResponse(a)) return a;
    const body = (await request.json().catch(() => ({}))) as { submissionIds?: unknown };
    const only = Array.isArray(body.submissionIds) ? new Set(body.submissionIds.filter((x): x is string => typeof x === 'string')) : null;
    await latency(1500);
    const results = [];
    // Like the API: every unreleased submission, or only the selected ones.
    for (const s of db.submissions.filter((x) => x.assignment_id === a.id && x.review.status !== 'released' && (!only || only.has(x.id)))) {
      const draft = draftGrade(a, s.content);
      s.review = { ...s.review, ...draft, status: 'draft' };
      audit(s.id, 'ai_draft', null, draft.score);
      results.push({ submissionId: s.id, ai_score: draft.score ?? 0, ai_feedback: draft.feedback ?? '' });
    }
    return HttpResponse.json({ graded: results.length, results });
  }),

];

/** One criterion per line: "Nombre (puntos)" or "Nombre - puntos". */
function parseCriteria(text: string): RubricCriterion[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line, i) => {
      const m = /^(.*?)[\s:–-]*\(?(\d+)\s*(?:pts?|puntos)?\)?$/i.exec(line);
      return { id: newId('k'), name: (m?.[1] ?? line).trim() || `Criterio ${i + 1}`, max_points: m ? Number(m[2]) : 10 };
    });
}
