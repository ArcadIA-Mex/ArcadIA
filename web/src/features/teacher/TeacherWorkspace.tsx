import { Outlet } from 'react-router';
import { TeacherLayout } from './TeacherLayout';
import s from './workspace.module.css';

export function TeacherWorkspace() {
  return <TeacherLayout><div className={s.workspaceFull}><div className={s.content}><Outlet /></div></div></TeacherLayout>;
}
