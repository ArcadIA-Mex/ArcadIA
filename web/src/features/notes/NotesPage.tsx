import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Trash2 } from 'lucide-react';
import type { ClassNote } from '@/api';
import { messageForError, teacher } from '@/api';
import { FileDrop } from '@/features/files/FileDrop';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import { downloadBlob } from '@/lib/download';
import { isoDay } from '@/lib/time';
import { Button, Card, CardHeader, EmptyState, FormError, QueryState, Row, Select, Stack, TextArea, TextField, useConfirm, useToast } from '@/ui';
import { ResourceFrame } from '@/features/teacher/ResourceFrame';

export function NotesPage() {
  const { t } = useI18n();
  const classes = useQuery({queryKey:['teacher','classes'],queryFn:teacher.classes});
  const [classId,setClassId] = useState('');
  const [date,setDate] = useState(isoDay());
  return <ResourceFrame title={t('notes.title')} subtitle={t('notes.subtitle')} current={t('notes.title')}><QueryState query={classes}>{list=>{
    const cls=list.find(c=>c.id===classId)??list[0];
    if(!cls) return <EmptyState title={t('home.teacher.noClasses')} />;
    return <><Row gap={4}><Select label={t('notes.class')} value={cls.id} onChange={e=>setClassId(e.target.value)} options={list.map(c=>({value:c.id,label:`${t(gradeKey(c.grade))} · ${c.group_name} · ${c.subject}`}))} /><TextField label={t('notes.date')} type="date" value={date} onChange={e=>{if(e.target.value)setDate(e.target.value);}} /></Row><ClassNotes key={`${cls.id}:${date}`} classId={cls.id} date={date} /></>;
  }}</QueryState></ResourceFrame>;
}
function ClassNotes({classId,date}:{classId:string;date:string}) {
  const {t,locale}=useI18n();const qc=useQueryClient();const toast=useToast();const confirm=useConfirm();
  const notes=useQuery({queryKey:['teacher','notes',classId],queryFn:()=>teacher.classNotes(classId)});
  const [draft,setDraft]=useState<string|null>(null);const [error,setError]=useState('');const [uploading,setUploading]=useState(false);
  const current=notes.data?.find(n=>n.note_date===date);
  const refresh=()=>{void qc.invalidateQueries({queryKey:['teacher','notes',classId]});};
  const save=useMutation({mutationFn:()=>teacher.saveClassNote(classId,date,draft??current?.content??''),onSuccess:()=>{toast.success(t('notes.saved'));refresh();},onError:e=>setError(messageForError(e,t('errors.generic')))});
  const remove=useMutation({mutationFn:teacher.deleteClassFile,onSuccess:refresh,onError:e=>setError(messageForError(e,t('errors.generic')))});
  async function attach([file]:File[]) {
    if(!file)return;setUploading(true);setError('');
    try {
      const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]??'');reader.onerror=()=>reject(reader.error);reader.readAsDataURL(file);});
      await teacher.attachClassFile(classId,{note_date:date,filename:file.name,mime_type:file.type,file_data:data});refresh();toast.success(t('notes.attached'));
    } catch(e){setError(messageForError(e,t('files.failed')));}finally{setUploading(false);}
  }
  async function download(file:ClassNote['files'][number]) {
    try {const data=await teacher.classFile(file.id);const bytes=Uint8Array.from(atob(data.file_data),c=>c.charCodeAt(0));downloadBlob(data.filename,new Blob([bytes],{type:data.mime_type??'application/octet-stream'}));}catch(e){setError(messageForError(e,t('errors.generic')));}
  }
  return <QueryState query={notes}>{()=> <Card><CardHeader title={formatDate(new Date(`${date}T12:00:00`),locale,{dateStyle:'full'})} /><Stack gap={4}>
    <TextArea label={t('notes.content')} rows={8} value={draft??current?.content??''} disabled={save.isPending} onChange={e=>setDraft(e.target.value)} />
    <div><Button loading={save.isPending} onClick={()=>{setError('');save.mutate();}}>{locale==='es'?'Guardar nota':'Save note'}</Button></div>
    <h3>{t('notes.attachments')}</h3>
    {current?.files.map(file=><Row key={file.id} justify="space-between"><span>{file.filename}</span><Row gap={2}><Button variant="ghost" size="sm" aria-label={t('notes.download',{file:file.filename})} onClick={()=>download(file)}><Download size={16} /></Button><Button variant="ghost" size="sm" aria-label={t('notes.remove',{file:file.filename})} disabled={remove.isPending} onClick={async()=>{if(await confirm({title:t('notes.removeTitle'),message:file.filename,destructive:true}))remove.mutate(file.id);}}><Trash2 size={16} /></Button></Row></Row>)}
    <FileDrop label={t('notes.attachments')} accept=".pdf,.docx,.png,.jpg,.jpeg,.txt" maxBytes={10*1024*1024} disabled={uploading} onFiles={attach} onReject={setError} />
    <FormError>{error}</FormError>
  </Stack></Card>}</QueryState>;
}
