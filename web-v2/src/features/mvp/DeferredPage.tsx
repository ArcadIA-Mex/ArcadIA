import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import { useI18n } from '@/i18n';
import { Muted } from '@/ui';

/** Live builds: a screen whose backend endpoints are not live yet. */
export function DeferredPage() {
  const { t } = useI18n();
  return <TeacherFrame surface title={t('mvp.deferred')}><Muted>{t('mvp.deferredBody')}</Muted></TeacherFrame>;
}
