import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { installClickClock } from './clickThrottle';

beforeEach(installClickClock);
afterEach(cleanup);
