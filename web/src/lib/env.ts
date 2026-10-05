const DEFAULT_API_URL = 'http://localhost:3001';

/** Backend API origin, configured per environment via PUBLIC_API_URL. */
export const API_URL = (import.meta.env.PUBLIC_API_URL?.trim() || DEFAULT_API_URL).replace(/\/+$/, '');

/** Public contact address for the mailto fallback on /contacto; empty when not configured. */
export const contactEmail = () => import.meta.env.PUBLIC_CONTACT_EMAIL?.trim() ?? '';
