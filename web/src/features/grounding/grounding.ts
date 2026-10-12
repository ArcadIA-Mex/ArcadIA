import type { SourceRef } from '@/api/proposed';

/**
 * TCH-09: every generated block must trace to a source. A block with no source is
 * ungrounded: the editor flags it instead of showing it, and exports leave it out.
 */
export function isGrounded(block: { sources: SourceRef[] }) {
  return block.sources.length > 0;
}

export function groundedOnly<T extends { sources: SourceRef[] }>(blocks: T[]) {
  return blocks.filter(isGrounded);
}

export function formatSource(s: SourceRef, page: (book: string, page: number | string) => string) {
  return `${page(s.libro, s.pagina ?? '—')}${s.seccion ? ` · ${s.seccion}` : ''}`;
}
