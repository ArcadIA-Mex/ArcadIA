import type { TocItem } from '@/api';

/** Student textbook URLs. Subjects live under Sean's /estudiante/materias; books and units keep web/'s explorar paths. */
export const subjectPath = (subject: string) => `/estudiante/materias/${encodeURIComponent(subject)}`;
export const bookPath = (book: string, subject?: string) =>
  `/estudiante/explorar/libro/${encodeURIComponent(book)}${subject ? `?materia=${encodeURIComponent(subject)}` : ''}`;
export const unitPath = (book: string, item: TocItem) =>
  `/estudiante/explorar/libro/${encodeURIComponent(book)}/unidad/${encodeURIComponent(item.id ?? item.unit_name)}?nombre=${encodeURIComponent(item.unit_name)}&materia=${encodeURIComponent(item.subject ?? '')}`;

/** Units of one book, numbered (depth 0 discipline rows are group labels). */
export function numberedToc(items: TocItem[]) {
  let n = 0;
  return [...items]
    .sort((a, b) => a.item_order - b.item_order)
    .map((item) => ({ item, n: item.depth === 0 ? null : ++n }));
}
