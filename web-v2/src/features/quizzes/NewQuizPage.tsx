import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { QuizQuestion } from '@/api';
import { teacher, messageForError } from '@/api';
import { useI18n, gradeKey } from '@/i18n';
import { Button, Card, EmptyState, FormError, QueryState, Select, Stack, TextArea, TextField, useConfirm } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import { CurriculumPicker } from '@/features/assignments/CurriculumPicker';
import type { SelectedUnit } from '@/features/assignments/CurriculumPicker';

export function NewQuizPage() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: teacher.classes });
  const [classId, setClassId] = useState('');
  const [unit, setUnit] = useState<SelectedUnit | null>(null);
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState('10');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [error, setError] = useState('');
  const active = classes.data?.find(c => c.id === classId) ?? classes.data?.[0];
  const copy = locale === 'es' ? {topic:'Tema', count:'Número de preguntas', generate:'Generar cuestionario', publish:'Publicar cuestionario', question:'Pregunta', option:'Opción', answer:'Respuesta correcta', explanation:'Explicación', invalid:'Completa el tema y elige entre 5 y 30 preguntas.', review:'Revisa las preguntas antes de publicarlas.', invalidQuestions:'Completa cada pregunta, sus opciones y una respuesta correcta.', confirm:'¿Publicar para esta clase?', body:'Los estudiantes podrán abrir este cuestionario.'} : {topic:'Topic',count:'Number of questions',generate:'Generate quiz',publish:'Publish quiz',question:'Question',option:'Option',answer:'Correct answer',explanation:'Explanation',invalid:'Enter a topic and choose between 5 and 30 questions.',review:'Review the questions before publishing.',invalidQuestions:'Complete each question, its options and a correct answer.',confirm:'Publish to this class?',body:'Students will be able to open this quiz.'};
  const generate = useMutation({mutationFn: () => teacher.quiz(topic.trim() || unit!.title, active!.grade, active!.subject, Number(count), locale), onSuccess: result => {setQuestions(result.questions);setError('');}, onError: e => setError(messageForError(e,t('errors.generic')))});
  const publish = useMutation({mutationFn: () => teacher.publishQuiz(active!.id, questions), onSuccess: result => {void qc.invalidateQueries({queryKey:['teacher']});navigate(`/docente/quizzes/${result.id}`);}, onError: e => setError(messageForError(e,t('errors.generic')))});
  const busy = generate.isPending || publish.isPending;
  const fromActivity = params.get('from') === 'activity';
  function update(index: number, patch: Partial<QuizQuestion>) {setQuestions(prev => prev.map((q,i)=>i===index?{...q,...patch}:q));}
  return <TeacherFrame title={t('quizGen.new')} subtitle={t('quizGen.subtitle')} surface
    back={{ to: fromActivity ? '/docente/actividades/nueva' : '/docente/quizzes', current: t('quizGen.new'), label: fromActivity ? (locale === 'es' ? 'Actividad' : 'Activity') : t('quizGen.title') }}>
    <QueryState query={classes}>{list => !list.length ? <EmptyState title={t('home.teacher.noClasses')} /> : <>
      <Card><Stack gap={4}>
        <Select label={t('assign.class')} disabled={busy} value={active?.id ?? ''} onChange={e=>{setClassId(e.target.value);setUnit(null);setTopic('');setQuestions([]);}} options={list.map(c=>({value:c.id,label:`${t(gradeKey(c.grade))} · ${c.group_name} · ${c.subject}`}))} />
        {active && <CurriculumPicker key={active.id} classId={active.id} value={unit} onChange={setUnit} />}
        <TextField label={copy.topic} value={topic} disabled={busy} onChange={e=>setTopic(e.target.value)} />
        <TextField label={copy.count} type="number" min={5} max={30} value={count} disabled={busy} onChange={e=>setCount(e.target.value)} />
        <div><Button loading={generate.isPending} disabled={busy} onClick={()=>{if(!active || (!topic.trim()&&!unit) || !Number.isInteger(Number(count)) || Number(count)<5 || Number(count)>30) return setError(copy.invalid);setError('');generate.mutate();}}>{copy.generate}</Button></div>
      </Stack></Card>
      {!!questions.length && <><p>{copy.review}</p>{questions.map((q,i)=><Card key={i}><Stack gap={3}>
        <TextArea label={`${copy.question} ${i+1}`} value={q.pregunta} disabled={busy} onChange={e=>update(i,{pregunta:e.target.value})} />
        {q.opciones.map((option,j)=><TextField key={j} label={`${copy.question} ${i+1} · ${copy.option} ${j+1}`} value={option} disabled={busy} onChange={e=>{const opciones=[...q.opciones];opciones[j]=e.target.value;update(i,{opciones, respuesta:q.respuesta===option?e.target.value:q.respuesta});}} />)}
        <Select label={`${copy.question} ${i+1} · ${copy.answer}`} value={q.respuesta} disabled={busy} options={q.opciones.map(option=>({value:option,label:option}))} onChange={e=>update(i,{respuesta:e.target.value})} />
        <TextArea label={`${copy.question} ${i+1} · ${copy.explanation}`} value={q.explicacion} disabled={busy} onChange={e=>update(i,{explicacion:e.target.value})} />
      </Stack></Card>)}<div><Button loading={publish.isPending} disabled={busy} onClick={async()=>{if(questions.some(q=>!q.pregunta.trim()||q.opciones.length<2||q.opciones.some(o=>!o.trim())||!q.opciones.includes(q.respuesta))) return setError(copy.invalidQuestions);if(await confirm({title:copy.confirm,message:copy.body,confirmLabel:copy.publish})) publish.mutate();}}>{copy.publish}</Button></div></>}
      <FormError>{error}</FormError>
    </>}</QueryState>
  </TeacherFrame>;
}
