import type { ReactNode } from 'react';
import { useI18n } from '@/i18n';
import { TeacherFrame } from './TeacherFrame';

export function ResourceFrame({ title, subtitle, current, actions, children }: {
  title: string;
  subtitle: string;
  current: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { locale } = useI18n();
  return (
    <TeacherFrame
      title={title}
      subtitle={subtitle}
      surface
      actions={actions}
      back={{ to: '/docente/recursos', label: locale === 'es' ? 'Recursos' : 'Resources', current }}
    >
      {children}
    </TeacherFrame>
  );
}
