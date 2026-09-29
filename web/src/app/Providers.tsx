import type { ReactNode } from 'react';
import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/auth';
import type { Locale } from '@/i18n';
import { I18nProvider, useI18n } from '@/i18n';
import { ConfirmProvider, ToastProvider } from '@/ui';

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: 1, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  });
}

function FeedbackProviders({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <ToastProvider closeLabel={t('ui.close')}>
      <ConfirmProvider defaultLabels={{ confirm: t('ui.confirm'), cancel: t('ui.cancel') }}>{children}</ConfirmProvider>
    </ToastProvider>
  );
}

/** Everything a screen needs: i18n, server state, auth, and feedback (toasts/confirm). */
export function Providers({
  children,
  queryClient,
  locale,
}: {
  children: ReactNode;
  queryClient?: QueryClient;
  locale?: Locale;
}) {
  const [client] = useState(() => queryClient ?? createQueryClient());
  return (
    <I18nProvider locale={locale}>
      <QueryClientProvider client={client}>
        <AuthProvider>
          <FeedbackProviders>{children}</FeedbackProviders>
        </AuthProvider>
      </QueryClientProvider>
    </I18nProvider>
  );
}
