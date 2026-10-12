import { downloadBlob } from './download';

export interface PptxSlide {
  title: string;
  bullets: string[];
  notes?: string;
  /** Small print at the bottom, e.g. the source citation. */
  footer?: string;
}

const INK = '1F2A24';
const MUTED = '5F6B64';
const BRAND = '1E7A4F';

/** Build and download a PowerPoint file. `pptxgenjs` is loaded only when exporting. */
export async function exportPptx(deck: { filename: string; title: string; subtitle: string; slides: PptxSlide[] }) {
  const { default: PptxGenJS } = await import('pptxgenjs');
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = deck.title;

  const cover = pptx.addSlide();
  cover.addText(deck.title, { x: 0.7, y: 2.3, w: 11.9, h: 1.3, fontSize: 40, bold: true, color: INK, fontFace: 'Arial' });
  cover.addText(deck.subtitle, { x: 0.7, y: 3.7, w: 11.9, h: 0.6, fontSize: 18, color: MUTED, fontFace: 'Arial' });
  cover.addShape(pptx.ShapeType.rect, { x: 0.7, y: 2.1, w: 1.2, h: 0.08, fill: { color: BRAND }, line: { color: BRAND } });

  for (const s of deck.slides) {
    const slide = pptx.addSlide();
    slide.addText(s.title, { x: 0.7, y: 0.4, w: 11.9, h: 0.9, fontSize: 30, bold: true, color: INK, fontFace: 'Arial' });
    const bullets = s.bullets.filter((b) => b.trim());
    if (bullets.length) {
      slide.addText(
        bullets.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
        { x: 0.9, y: 1.5, w: 11.5, h: 4.9, fontSize: 20, color: INK, valign: 'top', paraSpaceAfter: 10, fontFace: 'Arial' },
      );
    }
    if (s.footer) slide.addText(s.footer, { x: 0.7, y: 6.8, w: 11.9, h: 0.4, fontSize: 11, italic: true, color: MUTED, fontFace: 'Arial' });
    if (s.notes?.trim()) slide.addNotes(s.notes);
  }

  const blob = (await pptx.write({ outputType: 'blob' })) as Blob;
  downloadBlob(deck.filename, blob);
}
