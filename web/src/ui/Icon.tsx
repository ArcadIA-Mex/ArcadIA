import book from '@/assets/figma/book.svg';
import arrowRight from '@/assets/figma/arrow-right.svg';
import menu from '@/assets/figma/menu.svg';

const sources = { book, arrowRight, menu } as const;
export type IconName = keyof typeof sources;

/** Exact Figma exports; use native dimensions, never stretch their SVG roots. */
export function Icon({ name }: { name: IconName }) {
  return <img src={sources[name]} alt="" aria-hidden style={{ display: 'block', flexShrink: 0, maxWidth: 'none' }} />;
}
