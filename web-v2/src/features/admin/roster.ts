import type { RosterRow } from '@/api/proposed';
import { parseCsv, toCsv } from '@/lib/csv';
import { GRADES } from './grades';

/** Columns of the roster CSV, in template order. */
const ROSTER_COLUMNS = ['nombre', 'apellido', 'email', 'rol', 'grado', 'grupo'] as const;
export type RosterColumn = (typeof ROSTER_COLUMNS)[number];

export const MAX_ROSTER_ROWS = 500;

/** Error codes; the dialog turns them into Spanish messages (roster.errors.*). */
export type RosterErrorCode =
  | 'required'
  | 'email'
  | 'role'
  | 'grade'
  | 'group'
  | 'duplicate'
  | 'exists'
  | 'server';

export interface RosterIssue {
  field: RosterColumn | null;
  code: RosterErrorCode;
  /** Other row with the same email, for 'duplicate'; server text for 'server'. */
  detail?: string;
}

export interface ParsedRosterRow {
  /** Line number in the file (the header is line 1). */
  row: number;
  raw: Record<RosterColumn, string>;
  value: RosterRow | null;
  issues: RosterIssue[];
}

type RosterParseResult =
  | { ok: true; rows: ParsedRosterRow[] }
  | { ok: false; reason: 'empty' | 'columns' | 'tooMany'; missing?: string[] };

export function rosterTemplate(): string {
  return toCsv([
    [...ROSTER_COLUMNS],
    ['Valeria', 'Ortiz Ramírez', 'valeria.ortiz@escuela.mx', 'estudiante', '2° de secundaria', 'B'],
    ['Mateo', 'Guerrero Paz', 'mateo.guerrero@escuela.mx', 'estudiante', '5° semestre', 'A'],
    ['Guadalupe', 'Hernández Ríos', 'guadalupe.hernandez@escuela.mx', 'docente', '', ''],
  ]);
}

const strip = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

/**
 * Accepts the stored grade code (6–8, 10–12) or how a school writes it:
 * "2° de secundaria", "2 secundaria", "5° semestre", "5 prepa".
 */
export function parseGrade(input: string): number | null {
  const s = strip(input).replace(/[°º]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2})(?:\s*(?:o|ro|er|ero|do|to)?)?(?:\s*de)?\s*(secundaria|sec|semestre|sem|preparatoria|prepa|bachillerato)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  const level = m[2];
  const valid = (g: number) => ((GRADES as readonly number[]).includes(g) ? g : null);
  if (!level) return valid(n);
  if (level.startsWith('sec')) return n >= 1 && n <= 3 ? n + 5 : null;
  return n >= 4 && n <= 6 ? n + 6 : null;
}

function parseRole(input: string): RosterRow['rol'] | null {
  const s = strip(input);
  if (s === 'estudiante' || s === 'alumno' || s === 'alumna') return 'estudiante';
  if (s === 'docente' || s === 'maestro' || s === 'maestra' || s === 'profesor' || s === 'profesora') return 'docente';
  return null;
}

// Conservative on purpose: school addresses only need these characters, and it rules out
// cells such as "=cmd@x.mx" that spreadsheets would run as formulas.
const EMAIL = /^[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;
const GROUP = /^[A-Z0-9]{1,3}$/;

/** Checks one row on its own (no duplicates). Shared with the mock server. */
export function validateRosterRow(raw: Record<RosterColumn, string>): { value: RosterRow | null; issues: RosterIssue[] } {
  const issues: RosterIssue[] = [];
  const nombre = raw.nombre.trim();
  const apellido = raw.apellido.trim();
  const email = raw.email.trim().toLowerCase();
  const rol = parseRole(raw.rol);
  if (!nombre) issues.push({ field: 'nombre', code: 'required' });
  if (!apellido) issues.push({ field: 'apellido', code: 'required' });
  if (!email) issues.push({ field: 'email', code: 'required' });
  else if (!EMAIL.test(email)) issues.push({ field: 'email', code: 'email' });
  if (!raw.rol.trim()) issues.push({ field: 'rol', code: 'required' });
  else if (!rol) issues.push({ field: 'rol', code: 'role' });

  let grado: number | null = null;
  let grupo: string | null = null;
  if (rol === 'estudiante') {
    grado = parseGrade(raw.grado);
    grupo = raw.grupo.trim().toUpperCase() || null;
    if (!raw.grado.trim()) issues.push({ field: 'grado', code: 'required' });
    else if (grado === null) issues.push({ field: 'grado', code: 'grade' });
    if (!grupo) issues.push({ field: 'grupo', code: 'required' });
    else if (!GROUP.test(grupo)) issues.push({ field: 'grupo', code: 'group' });
  }
  const value = issues.length === 0 && rol ? { nombre, apellido, email, rol, grado, grupo } : null;
  return { value, issues };
}

/** Parses the file and validates every row, including duplicate emails inside the file. */
export function parseRoster(text: string): RosterParseResult {
  const table = parseCsv(text);
  if (table.length < 2) return { ok: false, reason: 'empty' };
  const header = table[0]!.map((h) => strip(h));
  const missing = ROSTER_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) return { ok: false, reason: 'columns', missing };
  if (table.length - 1 > MAX_ROSTER_ROWS) return { ok: false, reason: 'tooMany' };

  const index = Object.fromEntries(ROSTER_COLUMNS.map((c) => [c, header.indexOf(c)])) as Record<RosterColumn, number>;
  const firstRowForEmail = new Map<string, number>();
  const rows = table.slice(1).map((cells, i): ParsedRosterRow => {
    const row = i + 2;
    const raw = Object.fromEntries(ROSTER_COLUMNS.map((c) => [c, (cells[index[c]] ?? '').trim()])) as Record<RosterColumn, string>;
    const { value, issues } = validateRosterRow(raw);
    const email = raw.email.toLowerCase();
    if (email) {
      const first = firstRowForEmail.get(email);
      if (first !== undefined) issues.push({ field: 'email', code: 'duplicate', detail: String(first) });
      else firstRowForEmail.set(email, row);
    }
    return { row, raw, value: issues.length ? null : value, issues };
  });
  return { ok: true, rows };
}
