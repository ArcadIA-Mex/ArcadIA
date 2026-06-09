/**
 * Renders AI responses for math/science subjects with enhanced visuals.
 * Parses $$...$$ blocks as formula cards, and step-lists as process cards.
 * Falls back to MarkdownText for all other content.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { MarkdownText } from './MarkdownText';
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

const FORMULA_RE = /\$\$([\s\S]+?)\$\$/g;

function parseSegments(text: string): Segment[] {
  const segments: Segment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  FORMULA_RE.lastIndex = 0;
  while ((match = FORMULA_RE.exec(text)) !== null) {
    const before = text.slice(lastIndex, match.index).trim();
    if (before) segments.push(...splitTextIntoStepsOrParagraph(before));
    segments.push({ type: 'formula', content: match[1].trim() });
    lastIndex = match.index + match[0].length;
  }
  const tail = text.slice(lastIndex).trim();
  if (tail) segments.push(...splitTextIntoStepsOrParagraph(tail));

  return segments;
}

function splitTextIntoStepsOrParagraph(text: string): Segment[] {
  // Detect a block that is mostly numbered steps (biology lifecycle, chemistry process, etc.)
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const numberedLines = lines.filter(l => /^\d+[.)]\s+/.test(l));
  if (numberedLines.length >= 3 && numberedLines.length >= lines.length * 0.5) {
    const items = lines.map(l => l.replace(/^\d+[.)]\s+/, '').trim());
    return [{ type: 'steps', items }];
  }
  return [{ type: 'text', content: text }];
}

function FormulaCard({ formula, accent }: { formula: string; accent: string }) {
  // Render a clean formula block with dark background
  return (
    <View style={{
      backgroundColor: '#0F172A',
      borderRadius: 12,
      padding: 16,
      marginVertical: 6,
      borderLeftWidth: 3,
      borderLeftColor: accent,
    }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: accent }} />
        <Text style={{ fontSize: 10, fontWeight: '700', color: accent, letterSpacing: 1.2 }}>
          FÓRMULA
        </Text>
      </View>
      <Text style={{
        fontSize: 16,
        fontWeight: '700',
        color: '#F8FAFC',
        fontFamily: 'monospace' as const,
        letterSpacing: 0.5,
        lineHeight: 24,
      }}>
        {formula}
      </Text>
    </View>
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
          {/* Step number bubble */}
          <View style={{
            width: 24, height: 24, borderRadius: 12,
            backgroundColor: accent + '20',
            borderWidth: 1.5, borderColor: accent + '60',
            alignItems: 'center', justifyContent: 'center',
            flexShrink: 0, marginTop: 1,
          }}>
            <Text style={{ fontSize: 11, fontWeight: '800', color: accent }}>
              {i + 1}
            </Text>
          </View>
          {/* Step connector line (except last) */}
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13, color: colors.textPrimary, lineHeight: 20 }}>
              {item}
            </Text>
            {i < items.length - 1 && (
              <View style={{ width: 1.5, height: 6, backgroundColor: accent + '40', marginTop: 2, marginLeft: 0 }} />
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
          return <FormulaCard key={i} formula={seg.content} accent={accent} />;
        }
        if (seg.type === 'steps') {
          return <StepCard key={i} items={seg.items} accent={accent} />;
        }
        return <MarkdownText key={i} content={seg.content} fontSize={fontSize} />;
      })}
    </View>
  );
}

export function isSciMathSubject(subject?: string | null): boolean {
  if (!subject) return false;
  return /matemat|quimica|química|fisica|física|biolog|calculo|cálculo|algebra|álgebra|trigon|estadist|ecolog|ciencia/i.test(subject);
}
