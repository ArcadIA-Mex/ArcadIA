const DEFAULT_API_URL = 'http://localhost:3001';

/** Backend API origin, configured per environment via PUBLIC_API_URL. */
export const API_URL = (import.meta.env.PUBLIC_API_URL?.trim() || DEFAULT_API_URL).replace(/\/+$/, '');

/** Demo Day build: mock API with every feature on and data kept across reloads (see DEMO.md). */
export const DEMO_MODE = import.meta.env.PUBLIC_API_MOCKS === '1' && import.meta.env.PUBLIC_DEMO === '1';

/** Live API builds expose the first MVP batch; mock/demo builds retain later prototypes. */
export const MVP_MODE = import.meta.env.PUBLIC_API_MOCKS !== '1';

/** Public contact address for the mailto fallback on /contacto; empty when not configured. */
export const contactEmail = () => import.meta.env.PUBLIC_CONTACT_EMAIL?.trim() ?? '';
