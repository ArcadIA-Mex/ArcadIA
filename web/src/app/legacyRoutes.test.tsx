import { matchRoutes } from 'react-router';
import type { RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';
import { buildRoutes } from './App';
import { pendingRoutes } from './pendingRoutes';
import { studentRoutes } from './studentRoutes';

/**
 * Every URL the old web/ app served on staging (Oct 2026), with params filled in. Links and
 * bookmarks to these must keep working: each one has to reach a real screen, not the 404
 * catch-all or a migration placeholder.
 */
const WEB_URLS = [
  '/', '/secundaria', '/preparatoria', '/precios', '/contacto', '/privacidad', '/terminos', '/ingresar', '/registro',
  '/estudiante', '/estudiante/agentes', '/estudiante/agentes/evalua', '/estudiante/agentes/explica',
  '/estudiante/explorar', '/estudiante/explorar/materia/Lenguajes', '/estudiante/explorar/libro/Lenguajes',
  '/estudiante/explorar/libro/Lenguajes/unidad/u-1', '/estudiante/trabajo', '/estudiante/trabajo/tarea/a-1',
  '/estudiante/trabajo/quiz/q-1', '/estudiante/perfil', '/estudiante/cuenta',
  '/docente', '/docente/actividades/nueva', '/docente/tareas', '/docente/tareas/nueva', '/docente/tareas/a-1',
  '/docente/clases', '/docente/clases/c-1', '/docente/clases/c-1/sesion', '/docente/alumnos/s-1',
  '/docente/quizzes', '/docente/quizzes/nuevo', '/docente/quizzes/q-1', '/docente/conceptos', '/docente/notas', '/docente/monitor', '/docente/tendencias',
  '/docente/preguntas', '/docente/limites', '/docente/exportar', '/docente/cuenta',
  '/admin', '/admin/usuarios', '/admin/clases', '/admin/clases/c-1', '/admin/limites', '/admin/analitica', '/admin/cuenta',
];

/** Prototype screens for features the backend never shipped; they moved to docs/ROADMAP.md and now 404. */
const ROADMAP_URLS = [
  '/docente/tareas/a-1/lote', '/docente/materiales', '/docente/presentaciones', '/docente/presentaciones/d-1',
  '/docente/lecciones', '/docente/lecciones/l-1', '/admin/consentimiento', '/admin/aprendizaje', '/admin/libros', '/admin/libros/revision',
];

const pending = new Set(Object.values(pendingRoutes).flat());

function leaf(url: string): RouteObject | undefined {
  return matchRoutes(buildRoutes(), url)?.at(-1)?.route;
}

describe('URLs from web/', () => {
  it.each(WEB_URLS)('%s reaches a real screen', (url) => {
    const route = leaf(url);
    expect(route, `${url} has no route`).toBeDefined();
    expect(route?.path === '*' || route?.path?.endsWith('/*'), `${url} falls through to the 404 page`).toBe(false);
    expect(pending.has(route?.path ?? ''), `${url} is still a migration placeholder`).toBe(false);
  });

  it.each(ROADMAP_URLS)('%s shows the 404 page now that it is on the roadmap', (url) => {
    expect(leaf(url)?.path?.endsWith('*'), `${url} should fall through to the 404 page`).toBe(true);
  });

  it('still shows the 404 page for unknown URLs', () => {
    expect(leaf('/no-existe')?.path).toBe('*');
    expect(leaf('/docente/no-existe')?.path).toBe('/docente/*');
  });

  it('keeps the student AI URLs on the shared chat route without duplicate picker routes', () => {
    const paths = studentRoutes.map(route => route.path);
    expect(paths).not.toContain('/estudiante/agentes');
    expect(paths).not.toContain('/estudiante/agentes/:agent');
    expect(leaf('/estudiante/agentes')?.path).toBe('/estudiante/agentes');
    expect(leaf('/estudiante/agentes/explica')?.path).toBe('/estudiante/agentes/:agent');
  });

  it.each(['/docente/tendencias', '/docente/preguntas'])('%s stays connected to its functional screen', (url) => {
    const route = leaf(url);
    expect(route?.lazy, `${url} should lazy-load its page`).toBeTypeOf('function');
    expect(route?.element, `${url} should not be blocked by a feature gate`).toBeUndefined();
  });
});
