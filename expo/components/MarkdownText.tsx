import React from 'react';
import { Text, View } from 'react-native';
import { colors } from '@/constants/theme';

interface Props {
  content: string;
  fontSize?: number;
}

// Emojis that signal a section header from the AI agents
const SECTION_EMOJI_RE = /^[🃏📝⚡💡🔍📚🎯✅❓💬📊🤖📋⭐🔬🌍📅🔑]/u;

type BlockType =
  | 'spacer'
  | 'section_header'
  | 'md_header'
  | 'bullet'
  | 'numbered'
  | 'p_tag'
  | 'r_tag'
  | 'card_label'
  | 'source'
  | 'paragraph';

interface Block {
  type: BlockType;
  text: string;
  num?: number;
  level?: number;
}

function parse(content: string): Block[] {
  const blocks: Block[] = [];

  for (const raw of content.split('\n')) {
    const line = raw.trim();

    if (!line) {
      if (blocks.length && blocks[blocks.length - 1].type !== 'spacer') {
        blocks.push({ type: 'spacer', text: '' });
      }
      continue;
    }

    if (line.startsWith('### ')) {
      blocks.push({ type: 'md_header', text: line.slice(4), level: 3 });
    } else if (line.startsWith('## ')) {
      blocks.push({ type: 'md_header', text: line.slice(3), level: 2 });
    } else if (line.startsWith('# ')) {
      blocks.push({ type: 'md_header', text: line.slice(2), level: 1 });
    } else if (SECTION_EMOJI_RE.test(line) && line.length < 70) {
      blocks.push({ type: 'section_header', text: line });
    } else if (/^[•\-]\s+/.test(line)) {
      blocks.push({ type: 'bullet', text: line.replace(/^[•\-]\s+/, '') });
    } else if (/^\*\s+/.test(line)) {
      blocks.push({ type: 'bullet', text: line.replace(/^\*\s+/, '') });
    } else if (/^\d+[.)]\s+/.test(line)) {
      const n = parseInt(line.match(/^(\d+)/)?.[1] ?? '1');
      blocks.push({ type: 'numbered', text: line.replace(/^\d+[.)]\s+/, ''), num: n });
    } else if (/^P:\s/.test(line)) {
      blocks.push({ type: 'p_tag', text: line.slice(3) });
    } else if (/^R:\s/.test(line)) {
      blocks.push({ type: 'r_tag', text: line.slice(3) });
    } else if (/^(Tarjeta|Tarjeta\s+\d+)/i.test(line.replace(/\*\*/g, ''))) {
      blocks.push({ type: 'card_label', text: line.replace(/\*\*/g, '') });
    } else if (/^(Fuente|Source|📖):/i.test(line)) {
      blocks.push({ type: 'source', text: line });
    } else {
      blocks.push({ type: 'paragraph', text: line });
    }
  }

  return blocks;
}

/** Render inline **bold** and *italic* inside a single <Text> */
function Inline({ text, fontSize, color }: { text: string; fontSize: number; color?: string }) {
  const base = color ?? colors.textPrimary;
  const parts = text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g);

  if (parts.length === 1) {
    return (
      <Text style={{ color: base, fontSize, lineHeight: fontSize * 1.65 }}>
        {text}
      </Text>
    );
  }

  return (
    <Text style={{ color: base, fontSize, lineHeight: fontSize * 1.65 }}>
      {parts.map((p, i) => {
        if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
          return (
            <Text key={i} style={{ fontWeight: '700', color: colors.textPrimary }}>
              {p.slice(2, -2)}
            </Text>
          );
        }
        if (p.startsWith('*') && p.endsWith('*') && p.length > 2) {
          return (
            <Text key={i} style={{ fontStyle: 'italic', color: colors.textSecondary }}>
              {p.slice(1, -1)}
            </Text>
          );
        }
        return <Text key={i}>{p}</Text>;
      })}
    </Text>
  );
}

function Block({ block, fontSize }: { block: Block; fontSize: number }) {
  const lh = fontSize * 1.65;

  switch (block.type) {
    case 'spacer':
      return <View style={{ height: 6 }} />;

    case 'section_header':
      return (
        <Text style={{
          color: colors.accent,
          fontWeight: '800',
          fontSize: fontSize + 2,
          marginTop: 12,
          marginBottom: 2,
          letterSpacing: 0.3,
        }}>
          {block.text}
        </Text>
      );

    case 'md_header':
      return (
        <Text style={{
          color: colors.textPrimary,
          fontWeight: '800',
          fontSize: block.level === 2 ? fontSize + 3 : fontSize + 1,
          marginTop: 12,
          marginBottom: 2,
        }}>
          {block.text}
        </Text>
      );

    case 'bullet':
      return (
        <View style={{ flexDirection: 'row', gap: 8, paddingLeft: 4, marginVertical: 2 }}>
          <Text style={{ color: colors.accent, fontWeight: '800', fontSize, lineHeight: lh, width: 14 }}>
            •
          </Text>
          <View style={{ flex: 1 }}>
            <Inline text={block.text} fontSize={fontSize} />
          </View>
        </View>
      );

    case 'numbered':
      return (
        <View style={{ flexDirection: 'row', gap: 8, paddingLeft: 4, marginVertical: 2 }}>
          <Text style={{ color: colors.accent, fontWeight: '700', fontSize, lineHeight: lh, minWidth: 22, textAlign: 'right' }}>
            {block.num}.
          </Text>
          <View style={{ flex: 1 }}>
            <Inline text={block.text} fontSize={fontSize} />
          </View>
        </View>
      );

    case 'p_tag':
      return (
        <View style={{
          backgroundColor: colors.bgCardElevated,
          borderRadius: 10,
          padding: 12,
          borderLeftWidth: 3,
          borderLeftColor: colors.accent,
          marginTop: 10,
          marginBottom: 2,
        }}>
          <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 10, letterSpacing: 1, marginBottom: 5 }}>
            PREGUNTA
          </Text>
          <Inline text={block.text} fontSize={fontSize} />
        </View>
      );

    case 'r_tag':
      return (
        <View style={{
          backgroundColor: colors.bgCard,
          borderRadius: 10,
          padding: 12,
          borderLeftWidth: 3,
          borderLeftColor: colors.accentDim,
          marginBottom: 10,
        }}>
          <Text style={{ color: colors.accentDim, fontWeight: '700', fontSize: 10, letterSpacing: 1, marginBottom: 5 }}>
            RESPUESTA
          </Text>
          <Inline text={block.text} fontSize={fontSize} />
        </View>
      );

    case 'card_label':
      return (
        <Text style={{
          color: colors.textSecondary,
          fontWeight: '800',
          fontSize: fontSize - 1,
          letterSpacing: 0.8,
          marginTop: 14,
          marginBottom: 2,
          textTransform: 'uppercase',
        }}>
          {block.text}
        </Text>
      );

    case 'source':
      return (
        <Text style={{
          color: colors.textMuted,
          fontSize: fontSize - 2,
          fontStyle: 'italic',
          marginTop: 10,
        }}>
          {block.text}
        </Text>
      );

    default: // paragraph
      return <Inline text={block.text} fontSize={fontSize} />;
  }
}

export function MarkdownText({ content, fontSize = 14 }: Props) {
  const blocks = parse(content);
  return (
    <View style={{ gap: 1 }}>
      {blocks.map((b, i) => (
        <Block key={i} block={b} fontSize={fontSize} />
      ))}
    </View>
  );
}
