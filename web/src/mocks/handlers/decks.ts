import { http, HttpResponse } from 'msw';
import type { Slide, SlideDeck } from '@/api/proposed';
import { db } from '../db';
import { api, badRequest, forbidden, isResponse, latency, newId, notFound, nowS, requireRole } from './util';

const LIBRO = 'Saberes y pensamiento científico. Segundo grado';

/** Slide outlines the mock "generator" draws from; `page` is the page in the source file. */
const OUTLINE: Array<Omit<Slide, 'sources'> & { page: number }> = [
  { title: '¿Qué es una ecuación?', bullets: ['Una igualdad con un valor desconocido: la incógnita.', 'Como una balanza en equilibrio.'], notes: 'Pregunta qué pasa si quitamos peso de un solo lado.', page: 1 },
  { title: 'Operaciones inversas', bullets: ['La resta deshace la suma.', 'La división deshace la multiplicación.'], notes: 'Pide ejemplos de la vida diaria antes de dar la regla.', page: 2 },
  { title: 'Despejar en un paso', bullets: ['x + 7 = 12 → x = 5', 'Haz lo mismo en ambos lados.'], notes: 'Resuelve el primero en el pizarrón y el segundo con el grupo.', page: 3 },
  { title: 'Un problema de la vida diaria', bullets: ['Compré 3 cuadernos iguales y pagué 45 pesos.', '¿Cuánto costó cada uno?'], notes: 'Deja que lo planteen en parejas.', page: 4 },
  { title: 'Despejar en dos pasos', bullets: ['2x + 3 = 11', 'Primero resta 3, luego divide entre 2.'], notes: 'Insiste en el orden: primero sumas y restas.', page: 5 },
  { title: 'Comprueba tu resultado', bullets: ['Sustituye x en la ecuación original.', 'Si la igualdad se cumple, la respuesta es correcta.'], notes: 'Cada estudiante comprueba un ejercicio de su pareja.', page: 6 },
  { title: 'Errores comunes', bullets: ['Restar solo de un lado.', 'Dividir antes de restar.'], notes: 'Muestra un error y pide al grupo encontrarlo.', page: 7 },
  { title: 'Cierre', bullets: ['¿Qué pasos seguimos para despejar?', 'Tarea: ejercicios 1 a 4 de la página 84.'], notes: 'Recoge dos respuestas en voz alta antes de terminar.', page: 8 },
];

/** The fourth slide comes back without a source so the TCH-09 safeguard is visible in the demo. */
const UNGROUNDED_INDEX = 3;

function sourceFor(deck: Pick<SlideDeck, 'material_id' | 'source_title' | 'unit_name'>, page: number) {
  return deck.material_id
    ? { libro: deck.source_title, pagina: page, seccion: null }
    : { libro: LIBRO, pagina: 76 + page * 2, seccion: deck.unit_name };
}

function slideAt(deck: Pick<SlideDeck, 'material_id' | 'source_title' | 'unit_name'>, i: number, grounded = i !== UNGROUNDED_INDEX): Slide {
  const o = OUTLINE[i % OUTLINE.length]!;
  const round = Math.floor(i / OUTLINE.length);
  return { title: round ? `${o.title} (${round + 1})` : o.title, bullets: o.bullets, notes: o.notes, sources: grounded ? [sourceFor(deck, o.page)] : [] };
}

function ownDeck(request: Request, id: string) {
  const u = requireRole(request, 'docente');
  if (isResponse(u)) return u;
  const deck = db.decks.find((d) => d.id === id);
  if (!deck) return notFound();
  const cls = db.classes.find((c) => c.id === deck.class_id);
  return cls?.teacher_ids.includes(u.id) ? deck : forbidden();
}

export const deckHandlers = [
  http.post(api('/teacher/decks'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(2000);
    const body = (await request.json()) as { classId: string; unitId: string; materialId: string | null; slideCount: number };
    const cls = db.classes.find((c) => c.id === body.classId && c.teacher_ids.includes(u.id));
    if (!cls) return forbidden();
    if (body.slideCount < 5 || body.slideCount > 15) return badRequest('La presentación debe tener entre 5 y 15 diapositivas');
    const material = body.materialId ? db.materials.find((m) => m.id === body.materialId && m.teacher_id === u.id) : null;
    if (body.materialId && !material) return badRequest('No encontramos ese material');
    if (material && material.status !== 'ready') return badRequest('El material todavía se está procesando');
    const nodes = db.curriculum[cls.id]?.books.flatMap((b) => b.disciplines.flatMap((d) => d.units.flatMap((n) => [n, ...n.children]))) ?? [];
    const unitName = nodes.find((n) => n.id === body.unitId)?.title;
    if (!unitName) return badRequest('Elige la unidad del currículo');
    const base = { material_id: material?.id ?? null, source_title: material?.title ?? LIBRO, unit_name: unitName };
    const deck: SlideDeck = {
      id: newId('deck'), title: unitName, class_id: cls.id, grade: cls.grade, subject: cls.subject, unit_id: body.unitId, ...base,
      slides: Array.from({ length: body.slideCount }, (_, i) => slideAt(base, i)), created_at: nowS(), updated_at: nowS(),
    };
    db.decks.unshift(deck);
    return HttpResponse.json(deck);
  }),

  http.get(api('/teacher/decks'), ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const mine = db.classes.filter((c) => c.teacher_ids.includes(u.id)).map((c) => c.id);
    return HttpResponse.json(db.decks.filter((d) => mine.includes(d.class_id)));
  }),

  http.get(api('/teacher/decks/:id'), ({ request, params }) => {
    const deck = ownDeck(request, String(params.id));
    return isResponse(deck) ? deck : HttpResponse.json(deck);
  }),

  http.put(api('/teacher/decks/:id'), async ({ request, params }) => {
    const deck = ownDeck(request, String(params.id));
    if (isResponse(deck)) return deck;
    const body = (await request.json()) as Pick<SlideDeck, 'title' | 'slides'>;
    if (!body.title.trim()) return badRequest('Escribe un título');
    Object.assign(deck, { title: body.title.trim(), slides: body.slides, updated_at: nowS() });
    return HttpResponse.json(deck);
  }),

  http.post(api('/teacher/decks/:id/slides/:index/regenerate'), async ({ request, params }) => {
    const deck = ownDeck(request, String(params.id));
    if (isResponse(deck)) return deck;
    await latency(900);
    const i = Number(params.index);
    const current = deck.slides[i];
    if (!current) return notFound();
    // A regenerated slide is always grounded; shift the outline so the text changes.
    const next = slideAt(deck, i + 1, true);
    return HttpResponse.json({ ...next, title: next.title === current.title ? `${next.title} (otra versión)` : next.title });
  }),

  http.delete(api('/teacher/decks/:id'), ({ request, params }) => {
    const deck = ownDeck(request, String(params.id));
    if (isResponse(deck)) return deck;
    db.decks = db.decks.filter((d) => d.id !== deck.id);
    return HttpResponse.json({ ok: true });
  }),
];
