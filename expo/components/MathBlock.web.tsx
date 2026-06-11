import katex from 'katex';
import React, { useEffect } from 'react';

// Inject KaTeX stylesheet from CDN once into the document head
let cssReady = false;
function ensureKatexCss() {
  if (cssReady || typeof document === 'undefined') return;
  cssReady = true;
  const id = 'katex-cdn-css';
  if (!document.getElementById(id)) {
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = 'https://cdn.jsdelivr.net/npm/katex@0.17.0/dist/katex.min.css';
    document.head.appendChild(link);
  }
}

function renderLatex(latex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(latex.trim(), {
      throwOnError: false,
      displayMode,
      output: 'html',
    });
  } catch {
    return `<code style="color:#dc2626">${latex}</code>`;
  }
}

export function MathBlock({ latex, accent = '#0B9E8A' }: { latex: string; accent?: string }) {
  useEffect(() => { ensureKatexCss(); }, []);
  ensureKatexCss();

  const html = renderLatex(latex, true);

  return (
    <div style={{
      overflowX: 'auto',
      background: '#0F172A',
      borderRadius: 12,
      padding: '14px 18px',
      marginTop: 6,
      marginBottom: 6,
      borderLeft: `3px solid ${accent}`,
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
    }}>
      <div style={{
        fontSize: 10, fontWeight: 700, color: accent,
        letterSpacing: '1.2px', textTransform: 'uppercase',
        display: 'flex', alignItems: 'center', gap: 6,
      }}>
        <span style={{ width: 6, height: 6, borderRadius: 3, background: accent, display: 'inline-block' }} />
        FÓRMULA
      </div>
      <div
        style={{ textAlign: 'center', color: '#F8FAFC' }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}

export function MathInline({ latex }: { latex: string }) {
  useEffect(() => { ensureKatexCss(); }, []);
  ensureKatexCss();

  const html = renderLatex(latex, false);
  return (
    <span
      style={{ display: 'inline' }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
