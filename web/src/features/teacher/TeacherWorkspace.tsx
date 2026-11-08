import type { ReactNode } from 'react';
import { Outlet } from 'react-router';
import { TeacherFrameSkeleton } from './TeacherFrame';
import { TeacherLayout } from './TeacherLayout';
import s from './workspace.module.css';

export function TeacherWorkspace({ children }: { children?: ReactNode }) {
  return <TeacherLayout><div className={s.workspaceFull}><div className={s.content}>{children ?? <Outlet />}</div></div></TeacherLayout>;
}

/** Header and frame with placeholder shapes while a page's code downloads, so a direct load is never blank. */
export function TeacherWorkspaceFallback() {
  return <TeacherWorkspace><TeacherFrameSkeleton /></TeacherWorkspace>;
}
