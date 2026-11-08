import { Link } from 'react-router';
import { LifeBuoy } from 'lucide-react';
import { useI18n } from '@/i18n';
import { buttonClass } from '@/ui';

/**
 * "Pedir ayuda" on an assignment or quiz: opens the student assistant on this work, in the
 * work's own chat. While the work is open the assistant gives hints, never the answers.
 */
export function AskForHelp({ workId, subject }: { workId: string; subject?: string | null }) {
  const { t } = useI18n();
  const params = new URLSearchParams({ work: workId, ...(subject ? { subject } : {}) });
  return <Link className={buttonClass('secondary', { size: 'sm' })} to={`/estudiante/agentes?${params}`}>
    <LifeBuoy size={16} aria-hidden="true" />{t('studentAssistant.askForHelp')}
  </Link>;
}
