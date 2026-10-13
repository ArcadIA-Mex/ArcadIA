import '@fontsource-variable/sora';
import '@fontsource-variable/geist';
import '@/ui/tokens.css';
import '@/ui/global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { installGlobalErrorHandlers } from '@/lib/monitoring';
import { Providers } from './Providers';
import { buildRoutes } from './router';

async function enableMocks() {
  // PUBLIC_API_MOCKS=1 serves the API from MSW so screens work without a backend.
  if (import.meta.env.PUBLIC_API_MOCKS !== '1') return;
  const { worker } = await import('@/mocks/browser');
  if (import.meta.env.PUBLIC_DEMO === '1') {
    const { restoreDemoState, saveDemoState } = await import('@/mocks/demo');
    restoreDemoState();
    worker.events.on('response:mocked', saveDemoState);
  }
  await worker.start({ onUnhandledRequest: 'bypass' });
}

installGlobalErrorHandlers();

const router = createBrowserRouter(buildRoutes({ dev: import.meta.env.DEV }));

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

void enableMocks().then(() => {
  createRoot(root).render(
    <StrictMode>
      <Providers>
        <RouterProvider router={router} />
      </Providers>
    </StrictMode>,
  );
});
