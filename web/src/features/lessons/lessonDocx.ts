import type { LessonPlan } from '@/api/proposed';
import { downloadBlob } from '@/lib/download';

/** Build a Word document for a lesson plan. `docx` is loaded only when exporting. */
export async function exportLessonDocx(plan: LessonPlan, labels: { objective: string; sequence: string; script: string; checks: string; minutes: (n: number) => string; source: (book: string, page: number | string) => string }) {
  const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import('docx');
  const children = [
    new Paragraph({ text: plan.unit_name, heading: HeadingLevel.TITLE }),
    new Paragraph({ children: [new TextRun({ text: `${plan.subject} · ${labels.minutes(plan.minutes)}`, italics: true })] }),
    new Paragraph({ text: labels.objective, heading: HeadingLevel.HEADING_1 }),
    new Paragraph(plan.objective),
    new Paragraph({ text: labels.sequence, heading: HeadingLevel.HEADING_1 }),
    ...plan.sections.flatMap((s) => [
      new Paragraph({ text: `${s.title} (${labels.minutes(s.minutes)})`, heading: HeadingLevel.HEADING_2 }),
      ...s.lines.map((l) => new Paragraph({ text: l, bullet: { level: 0 } })),
      ...s.sources.map((src) => new Paragraph({ children: [new TextRun({ text: labels.source(src.libro, src.pagina ?? '—'), italics: true, size: 18 })] })),
    ]),
    new Paragraph({ text: labels.script, heading: HeadingLevel.HEADING_1 }),
    ...plan.script.map((l) => new Paragraph({ text: l, bullet: { level: 0 } })),
    new Paragraph({ text: labels.checks, heading: HeadingLevel.HEADING_1 }),
    ...plan.checks.map((l) => new Paragraph({ text: l, numbering: undefined, bullet: { level: 0 } })),
  ];
  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  downloadBlob(`${plan.unit_name}.docx`, blob);
}
