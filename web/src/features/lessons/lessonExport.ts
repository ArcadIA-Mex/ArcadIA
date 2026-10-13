import type { LessonPlan, SourceRef } from '@/api/proposed';
import { formatSource, groundedOnly } from '@/features/grounding/grounding';
import { downloadBlob } from '@/lib/download';
import { exportPptx } from '@/lib/pptx';

export interface LessonExportLabels {
  objective: string;
  sequence: string;
  reading: string;
  script: string;
  checks: string;
  subtitle: string;
  minutes: (n: number) => string;
  source: (book: string, page: number | string) => string;
}

const cite = (sources: SourceRef[], labels: LessonExportLabels) => sources.map((s) => formatSource(s, labels.source)).join(' · ');

/** Build a Word document for a lesson plan. Blocks without a source are left out (TCH-09). `docx` loads on demand. */
export async function exportLessonDocx(plan: LessonPlan, labels: LessonExportLabels) {
  const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import('docx');
  const source = (sources: SourceRef[]) => new Paragraph({ children: [new TextRun({ text: cite(sources, labels), italics: true, size: 18 })] });
  const reading = groundedOnly(plan.reading);
  const children = [
    new Paragraph({ text: plan.unit_name, heading: HeadingLevel.TITLE }),
    new Paragraph({ children: [new TextRun({ text: `${labels.subtitle} · ${labels.minutes(plan.minutes)}`, italics: true })] }),
    new Paragraph({ text: labels.objective, heading: HeadingLevel.HEADING_1 }),
    new Paragraph(plan.objective),
    new Paragraph({ text: labels.sequence, heading: HeadingLevel.HEADING_1 }),
    ...groundedOnly(plan.sections).flatMap((s) => [
      new Paragraph({ text: `${s.title} (${labels.minutes(s.minutes)})`, heading: HeadingLevel.HEADING_2 }),
      ...s.lines.map((l) => new Paragraph({ text: l, bullet: { level: 0 } })),
      source(s.sources),
    ]),
    ...(reading.length
      ? [
          new Paragraph({ text: labels.reading, heading: HeadingLevel.HEADING_1 }),
          ...reading.flatMap((b) => [new Paragraph({ text: b.title, heading: HeadingLevel.HEADING_2 }), ...b.lines.map((l) => new Paragraph(l)), source(b.sources)]),
        ]
      : []),
    new Paragraph({ text: labels.script, heading: HeadingLevel.HEADING_1 }),
    ...plan.script.map((l) => new Paragraph({ text: l, bullet: { level: 0 } })),
    new Paragraph({ text: labels.checks, heading: HeadingLevel.HEADING_1 }),
    ...plan.checks.map((l) => new Paragraph({ text: l, bullet: { level: 0 } })),
  ];
  const doc = new Document({ sections: [{ children }] });
  downloadBlob(`${plan.unit_name}.docx`, await Packer.toBlob(doc));
}

/** TCH-08: the same plan as slides, one per section and reading block, with the script as speaker notes. */
export async function exportLessonPptx(plan: LessonPlan, labels: LessonExportLabels) {
  const script = plan.script.join('\n');
  await exportPptx({
    filename: `${plan.unit_name}.pptx`,
    title: plan.unit_name,
    subtitle: `${labels.subtitle} · ${labels.minutes(plan.minutes)}`,
    slides: [
      { title: labels.objective, bullets: [plan.objective], notes: script },
      ...groundedOnly(plan.sections).map((s) => ({ title: `${s.title} · ${labels.minutes(s.minutes)}`, bullets: s.lines, notes: script, footer: cite(s.sources, labels) })),
      ...groundedOnly(plan.reading).map((b) => ({ title: b.title, bullets: b.lines, footer: cite(b.sources, labels) })),
      { title: labels.checks, bullets: plan.checks },
    ],
  });
}
