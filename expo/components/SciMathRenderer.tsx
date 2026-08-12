/**
 * Renders AI responses for math/science subjects.
 * - $$...$$ blocks → KaTeX display-math card (MathBlock)
 * - Inline $...$ within text → KaTeX inline math (MathInline)
 * - Numbered step lists → visual StepCard
 * - Everything else → MarkdownText
 */
import React from 'react';
import { Text, View } from 'react-native';
import { MarkdownText } from './MarkdownText';
import { MathBlock, MathInline } from './MathBlock';
import { colors } from '@/constants/theme';

interface Props {
  content: string;
  fontSize?: number;
  accentColor?: string;
}

type Segment =
  | { type: 'formula'; content: string }
  | { type: 'steps'; items: string[] }
  | { type: 'text'; content: string };

// Matches $$...$$ and \[...\] as display math blocks
const DISPLAY_MATH_RE = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g;

function parseSegments(text: string): Segment[] {
  const segments: Segment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  DISPLAY_MATH_RE.lastIndex = 0;
  while ((match = DISPLAY_MATH_RE.exec(text)) !== null) {
    const before = text.slice(lastIndex, match.index).trim();
    if (before) segments.push(...splitTextIntoStepsOrParagraph(before));
    // match[1] = $$...$$ capture, match[2] = \[...\] capture
    segments.push({ type: 'formula', content: (match[1] ?? match[2]).trim() });
    lastIndex = match.index + match[0].length;
  }
  const tail = text.slice(lastIndex).trim();
  if (tail) segments.push(...splitTextIntoStepsOrParagraph(tail));

  return segments;
}

function splitTextIntoStepsOrParagraph(text: string): Segment[] {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const numberedLines = lines.filter(l => /^\d+[.)]\s+/.test(l));
  if (numberedLines.length >= 3 && numberedLines.length >= lines.length * 0.5) {
    const items = lines.map(l => l.replace(/^\d+[.)]\s+/, '').trim());
    return [{ type: 'steps', items }];
  }
  return [{ type: 'text', content: text }];
}

// Split a text string into runs of plain text and inline math.
// Handles:  $...$   and   \( ... \)
type InlineRun = { kind: 'text'; text: string } | { kind: 'math'; latex: string };

const INLINE_MATH_RE = /(?<!\$)\$(?!\$)((?:[^$\\]|\\.)+?)\$(?!\$)|\\\(([\s\S]+?)\\\)/g;

function parseInlineMath(text: string): InlineRun[] {
  const runs: InlineRun[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  INLINE_MATH_RE.lastIndex = 0;
  while ((m = INLINE_MATH_RE.exec(text)) !== null) {
    if (m.index > last) runs.push({ kind: 'text', text: text.slice(last, m.index) });
    // m[1] = $...$ capture, m[2] = \(...\) capture
    runs.push({ kind: 'math', latex: (m[1] ?? m[2]).trim() });
    last = m.index + m[0].length;
  }
  if (last < text.length) runs.push({ kind: 'text', text: text.slice(last) });
  return runs;
}

function hasInlineMath(text: string): boolean {
  INLINE_MATH_RE.lastIndex = 0;
  return INLINE_MATH_RE.test(text);
}

// Splits **bold** spans out of a plain-text run so InlineMathText can render
// them without losing the markdown bold markers the model still emits here.
function renderBoldSpans(text: string, key: number) {
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g);
  if (parts.length === 1) return <Text key={key}>{text}</Text>;
  return (
    <Text key={key}>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') && p.length > 4
          ? <Text key={i} style={{ fontWeight: '700' }}>{p.slice(2, -2)}</Text>
          : <Text key={i}>{p}</Text>
      )}
    </Text>
  );
}

function InlineMathText({ text, fontSize }: { text: string; fontSize: number }) {
  const runs = parseInlineMath(text);
  // Render as a paragraph: alternate text and inline math spans
  return (
    <Text style={{ fontSize, color: colors.textPrimary, lineHeight: fontSize * 1.6, marginBottom: 4 }}>
      {runs.map((run, i) =>
        run.kind === 'math'
          ? <MathInline key={i} latex={run.latex} />
          : renderBoldSpans(run.text, i)
      )}
    </Text>
  );
}

function StepCard({ items, accent }: { items: string[]; accent: string }) {
  return (
    <View style={{ marginVertical: 6, gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: accent }} />
        <Text style={{ fontSize: 10, fontWeight: '700', color: accent, letterSpacing: 1.2 }}>
          PROCESO
        </Text>
      </View>
      {items.map((item, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <View style={{
            width: 24, height: 24, borderRadius: 12,
            backgroundColor: accent + '20',
            borderWidth: 1.5, borderColor: accent + '60',
            alignItems: 'center', justifyContent: 'center',
            flexShrink: 0, marginTop: 1,
          }}>
            <Text style={{ fontSize: 11, fontWeight: '800', color: accent }}>{i + 1}</Text>
          </View>
          <View style={{ flex: 1 }}>
            {hasInlineMath(item)
              ? <InlineMathText text={item} fontSize={13} />
              : <Text style={{ fontSize: 13, color: colors.textPrimary, lineHeight: 20 }}>{item}</Text>
            }
            {i < items.length - 1 && (
              <View style={{ width: 1.5, height: 6, backgroundColor: accent + '40', marginTop: 2 }} />
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

export function SciMathRenderer({ content, fontSize = 14, accentColor }: Props) {
  const accent = accentColor ?? colors.accent;
  const segments = parseSegments(content);

  return (
    <View style={{ gap: 2 }}>
      {segments.map((seg, i) => {
        if (seg.type === 'formula') {
          return <MathBlock key={i} latex={seg.content} accent={accent} />;
        }
        if (seg.type === 'steps') {
          return <StepCard key={i} items={seg.items} accent={accent} />;
        }
        // For text segments, check for inline math
        if (hasInlineMath(seg.content)) {
          return <InlineMathText key={i} text={seg.content} fontSize={fontSize} />;
        }
        return <MarkdownText key={i} content={seg.content} fontSize={fontSize} />;
      })}
    </View>
  );
}

export function isSciMathSubject(subject?: string | null): boolean {
  if (!subject) return false;
  return /matemat|matemát|quimica|química|fisica|física|biolog|calculo|cálculo|algebra|álgebra|trigon|estadist|ecolog|ciencia|pensamiento cient/i.test(subject);
}
