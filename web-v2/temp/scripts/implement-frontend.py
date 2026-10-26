from pathlib import Path
def edit(path,old,new):
 p=Path('web-v2/src')/path;s=p.read_text();assert old in s,path;p.write_text(s.replace(old,new))
edit('api/endpoints.ts',"'comprehension' | 'qa'", "'comprehension' | 'qa' | 'upload'")
edit('api/endpoints.ts',"  submitAssignment: (id:","  submitFile: (id: string, file: { filename: string; file_data: string }, content: string) => post(`/api/student/assignments/${id}/submit-file`, { file, content }),\n  submissionFile: (id: string) => get<SubmissionFile>(`/api/student/submissions/${id}/file`),\n  submitAssignment: (id:")
edit('api/endpoints.ts',"export const teacher = {", "export const teacher = {\n  submissionFile: (id: string) => get<SubmissionFile>(`/api/teacher/submissions/${id}/file`),")
edit('api/endpoints.ts',"export interface StudentAssignmentDetail {", "export interface SubmissionFile { filename: string; mime_type: string; file_data: string }\nexport interface StudentAssignmentDetail {\n  file?: { filename: string; mime_type: string; size_bytes: number } | null;")
edit('api/endpoints.ts',"  submissions: Array<{\n    id: string;", "  submissions: Array<{\n    filename?: string | null;\n    mime_type?: string | null;\n    size_bytes?: number | null;\n    id: string;")
edit('features/assignments/NewAssignmentPage.tsx',"const { t } = useI18n();", "const { t, locale } = useI18n();")
edit('features/assignments/NewAssignmentPage.tsx',"                  <h2 className={styles.stepTitle}>{t('assign.stepGenerate')}</h2>","""                  <h2 className={styles.stepTitle}>{t('assign.stepGenerate')}</h2>
                  <Button variant="secondary" disabled={generate.isPending || publish.isPending} onClick={() => {
                    if (activeClassId) setDraft({ classId: activeClassId, unitId: null, fuentes: [], type: 'upload', title: '', instructions: '', maxScore: '100', due: '', questions: [] });
                  }}>{locale === 'es' ? 'Crear tarea con entrega de archivo' : 'Create a file submission assignment'}</Button>
                  <Muted>{locale === 'es' ? 'Escribe una descripción sin generar preguntas. Los estudiantes entregarán un archivo.' : 'Write a description without generating questions. Students will submit a file.'}</Muted>""")
edit('features/assignments/NewAssignmentPage.tsx',"<Muted>{t('assign.comprehension')}</Muted>","<Muted>{draft.type === 'upload' ? (locale === 'es' ? 'Entrega de archivo · Revisión manual del docente' : 'File submission · Teacher reviews and grades manually') : t('assign.comprehension')}</Muted>")
# Put assessments into the same teacher workspace, showing assignment review entry points.
edit('app/App.tsx',"import { GradingPage } from '@/features/teacher/GradingPage';\n",'')
edit('app/App.tsx',"    {path:'/docente/calificar',element:<RequireRole role=\"docente\"><GradingPage /></RequireRole>},\n",'')
edit('app/teacherRoutes.ts',"export const teacherRoutes: RouteObject[] = [", "export const teacherRoutes: RouteObject[] = [\n  page('/docente/calificar', () => import('@/features/teacher/AssessmentsPage'), 'AssessmentsPage'),")
edit('features/teacher/TeacherWorkspace.tsx',"locale === 'es' ? 'Rúbrica PDF' : 'PDF rubric'", "locale === 'es' ? 'Evaluaciones' : 'Assessments'")
p=Path('web-v2/src/features/teacher/TeacherDashboard.tsx');s=p.read_text();s='\n'.join(line for line in s.split('\n') if '<Link className={s.rubric}' not in line);p.write_text(s)
# Reuse the local-only rubric as an embedded component.
edit('features/teacher/GradingPage.tsx',"import { SiteLayout } from '@/features/site/SiteLayout';\n",'')
edit('features/teacher/GradingPage.tsx',"import { Link } from 'react-router';\n",'')
edit('features/teacher/GradingPage.tsx',"export function GradingPage()", "export function RubricDraft()")
edit('features/teacher/GradingPage.tsx',"  return <SiteLayout><div className={s.page}>\n    <Link to=\"/docente\" className={s.back}>← {t.back}</Link>\n    <header className={s.heading}><span className={s.badge}>{t.draft}</span><h1>{t.title}</h1><p>{t.intro}</p></header>\n    <div className={s.columns}>","  return <div>")
edit('features/teacher/GradingPage.tsx',"      <aside className={s.next}><ClipboardCheck size={32} aria-hidden=\"true\" /><h2>{t.next}</h2><p>{t.later}</p></aside>\n    </div>\n  </div></SiteLayout>;", "  </div>;")
edit('features/teacher/GradingPage.tsx',"FileText, UploadCloud, ClipboardCheck", "FileText, UploadCloud")
edit('features/mvp/ReviewPage.tsx',"import { useState }", "import { RubricDraft } from '@/features/teacher/GradingPage';\nimport { FileDownload } from '@/features/work/FileDownload';\nimport { useState }")
edit('features/mvp/ReviewPage.tsx',"      <Regrade id={id} rubric={d.assignment.rubric} max={d.assignment.max_score} />", "      <RubricDraft />\n      {d.assignment.assignment_type !== 'upload' && <Regrade id={id} rubric={d.assignment.rubric} max={d.assignment.max_score} />}")
edit('features/mvp/ReviewPage.tsx',"    {s.ai_score !== null && <Muted>","    {s.filename && <FileDownload filename={s.filename} load={() => teacher.submissionFile(s.id)} />}\n    {s.ai_score !== null && <Muted>")
