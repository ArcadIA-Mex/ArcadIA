import { captureMockUsage } from './handlers/featureUsage';
import { setupWorker } from 'msw/browser';
import { handlers } from './handlers/index';

export const worker = setupWorker(...handlers);

worker.events.on('response:mocked', ({ request, response }) => { void captureMockUsage(request, response).catch(() => undefined); });
