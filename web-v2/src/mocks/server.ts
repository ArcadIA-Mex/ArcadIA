import { setupServer } from 'msw/node';
import { handlers } from './handlers/index';

/** Node-side mock server for Vitest. */
export const server = setupServer(...handlers);
