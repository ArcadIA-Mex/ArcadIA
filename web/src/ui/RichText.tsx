import 'katex/dist/katex.min.css';
import katex from 'katex';
import type { ReactNode } from 'react';
import { Fragment } from 'react';
import styles from './RichText.module.css';

/**
 * Renders AI output: headings, bullet and numbered lists, **bold**, display math
 * ($$…$$ or \[…\]) and inline math ($…$ or \(…\)). Ported from Expo's
 * MarkdownText + SciMathRenderer + MathBlock.web, with KaTeX CSS bundled locally.
 */
export function RichText({ text, className }: { text: string; className?: string }) {
  return <div className={className ? `${styles.rich} ${className}` : styles.rich}>{renderBlocks(text)}</div>;
}

const DISPLAY_MATH = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g;
const INLINE_MATH = /(?<!\$)\$(?!\$)((?:[^$\\]|\\.)+?)\$(?!\$)|\\\(([\s\S]+?)\\\)/g;

function latexHtml(latex: string, displayMode: boolean): string {
  return katex.renderToString(latex.trim(), { throwOnError: false, displayMode, output: 'html' });
}

function renderBlocks(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let key = 0;
  DISPLAY_MATH.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = DISPLAY_MATH.exec(text)) !== null) {
    out.push(...renderMarkdown(text.slice(last, m.index), () => key++));
    out.push(
      <div
        key={`m${key++}`}
        className={styles.formula}
        role="math"
        dangerouslySetInnerHTML={{ __html: latexHtml(m[1] ?? m[2] ?? '', true) }}
      />,
    );
    last = m.index + m[0].length;
  }
  out.push(...renderMarkdown(text.slice(last), () => key++));
  return out;
}

function renderMarkdown(chunk: string, nextKey: () => number): ReactNode[] {
  const lines = chunk.split('\n');
  const out: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let para: string[] = [];
  let code: { marker: string; lines: string[] } | null = null;

  const flushPara = () => {
    if (para.length) out.push(<p key={`p${nextKey()}`}>{inline(para.join(' '))}</p>);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    const items = list.items.map((it, i) => <li key={i}>{inline(it)}</li>);
    out.push(list.ordered ? <ol key={`l${nextKey()}`}>{items}</ol> : <ul key={`l${nextKey()}`}>{items}</ul>);
    list = null;
  };

  for (const raw of lines) {
    const line = raw.trim();
    const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(raw);
    if (code) {
      if (fence && !fence[2]!.trim() && fence[1]![0] === code.marker[0] && fence[1]!.length >= code.marker.length) {
        out.push(<pre key={`c${nextKey()}`} className={styles.code}><code>{code.lines.join('\n')}</code></pre>);
        code = null;
      } else {
        code.lines.push(raw);
      }
      continue;
    }
    if (fence) {
      flushPara();
      flushList();
      // Be forgiving of model output that puts a short example on the opening
      // fence line, even though CommonMark expects code on the next line.
      const sameLine = fence[2]?.trim();
      if (sameLine?.endsWith(fence[1]!)) {
        out.push(<pre key={`c${nextKey()}`} className={styles.code}><code>{sameLine.slice(0, -fence[1]!.length).trim()}</code></pre>);
      } else {
        code = { marker: fence[1]!, lines: [] };
      }
      continue;
    }
    if (!line) {
      flushPara();
      flushList();
      continue;
    }
    const heading = /^#{1,4}\s+(.*)$/.exec(line);
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);
    if (heading) {
      flushPara();
      flushList();
      out.push(<h3 key={`h${nextKey()}`}>{inline(heading[1] ?? '')}</h3>);
    } else if (bullet || numbered) {
      flushPara();
      const ordered = !!numbered;
      if (list && list.ordered !== ordered) flushList();
      if (!list) list = { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1] ?? '');
    } else {
      flushList();
      para.push(line);
    }
  }
  if (code) out.push(<pre key={`c${nextKey()}`} className={styles.code}><code>{code.lines.join('\n')}</code></pre>);
  flushPara();
  flushList();
  return out;
}

function inline(text: string): ReactNode {
  const codeParts = text.split(/(`+)([\s\S]*?)\1/g);
  if (codeParts.length > 1) {
    const out: ReactNode[] = [];
    for (let i = 0; i < codeParts.length; ) {
      if (i % 3 === 0) out.push(<Fragment key={i}>{inlineFormatted(codeParts[i] ?? '')}</Fragment>);
      else if (i % 3 === 2) out.push(<code key={i} className={styles.inlineCode}>{codeParts[i]}</code>);
      i++;
    }
    return out;
  }
  return inlineFormatted(text);
}

function inlineFormatted(text: string): ReactNode {
  const parts: ReactNode[] = [];
  let last = 0;
  let i = 0;
  INLINE_MATH.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_MATH.exec(text)) !== null) {
    parts.push(<Fragment key={i++}>{bold(text.slice(last, m.index))}</Fragment>);
    parts.push(<span key={i++} dangerouslySetInnerHTML={{ __html: latexHtml(m[1] ?? m[2] ?? '', false) }} />);
    last = m.index + m[0].length;
  }
  parts.push(<Fragment key={i}>{bold(text.slice(last))}</Fragment>);
  return parts;
}

function bold(text: string): ReactNode {
  const segments = text.split(/(\*\*[^*]+\*\*)/g);
  return segments.map((s, i) => (s.startsWith('**') && s.endsWith('**') ? <strong key={i}>{s.slice(2, -2)}</strong> : s));
}
