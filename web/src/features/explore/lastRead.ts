import { storage } from '@/lib/storage';

/** The unit and book page a student last had open, so the dashboard can take them back to it. */
export interface LastRead {
  book: string;
  unitId: string;
  unitName: string;
  subject?: string;
  page: number | null;
  at: number;
}

/** Per school and student, in this browser only: it is a convenience, not a record. */
const key = (schoolId?: string, userId?: string) => `arcadia.lastRead.${schoolId ?? ''}.${userId ?? ''}`;

export function loadLastRead(schoolId?: string, userId?: string): LastRead | null {
  if (!userId) return null;
  const saved = storage.getJson<LastRead>(key(schoolId, userId));
  return saved && typeof saved.book === 'string' && typeof saved.unitId === 'string' ? saved : null;
}

export function saveLastRead(schoolId: string | undefined, userId: string | undefined, value: Omit<LastRead, 'at'>) {
  if (!userId) return;
  storage.set(key(schoolId, userId), JSON.stringify({ ...value, at: Date.now() }));
}

/** The unit reader URL, opened on the saved page. */
export function lastReadPath(r: LastRead) {
  const params = new URLSearchParams({ nombre: r.unitName });
  if (r.subject) params.set('materia', r.subject);
  if (r.page != null) params.set('pagina', String(r.page));
  return `/estudiante/explorar/libro/${encodeURIComponent(r.book)}/unidad/${encodeURIComponent(r.unitId)}?${params}`;
}
