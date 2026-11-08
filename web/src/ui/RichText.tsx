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
  flushPara();
  flushList();
  return out;
}

function inline(text: string): ReactNode {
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

/**
 * Inline math for short read-only text such as quiz questions and options: renders $…$ and \(…\)
 * without the paragraph and list handling of RichText. Stricter than RichText about `$`: the math
 * must not start or end with a space and the closing `$` must not be followed by a digit, so peso
 * amounts like "$50 y $100" stay plain text.
 */
export function MathText({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  let i = 0;
  const pattern = /(?<!\$)\$(?![\s$])((?:[^$\\]|\\.)*?[^\s$\\])\$(?![\d$])|\\\(([\s\S]+?)\\\)/g;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text)) !== null) {
    parts.push(<Fragment key={i++}>{bold(text.slice(last, m.index))}</Fragment>);
    parts.push(<span key={i++} dangerouslySetInnerHTML={{ __html: latexHtml(m[1] ?? m[2] ?? '', false) }} />);
    last = m.index + m[0].length;
  }
  parts.push(<Fragment key={i}>{bold(text.slice(last))}</Fragment>);
  return <>{parts}</>;
}

function bold(text: string): ReactNode {
  const segments = text.split(/(\*\*[^*]+\*\*)/g);
  return segments.map((s, i) => (s.startsWith('**') && s.endsWith('**') ? <strong key={i}>{s.slice(2, -2)}</strong> : s));
}
