import { captureMockUsage } from './handlers/featureUsage';
import { setupServer } from 'msw/node';
import { handlers } from './handlers/index';

/** Node-side mock server for Vitest. */
export const server = setupServer(...handlers);

server.events.on('response:mocked', ({ request, response }) => { void captureMockUsage(request, response).catch(() => undefined); });
