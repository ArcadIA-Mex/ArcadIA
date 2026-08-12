/**
 * exportPdf.ts
 * Generates a print-ready HTML exam/task document and opens it in a new
 * browser window so the teacher can print or "Save as PDF".
 *
 * Works on web only (Platform.OS === 'web').
 * On native, exports a plain-text fallback that can be shared.
 */

import { Alert, Platform } from 'react-native';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PdfMcqQuestion {
  type: 'mcq';
  text: string;
  // Any option count — 4 for multiple choice, 2 for true/false. Rendered as
  // A), B), C)… in the order given.
  options: string[];
  correctAnswer: string;  // used only in answer key
  points: number;
}

export interface PdfOpenQuestion {
  type: 'open';
  text: string;
  points: number;
  answerLines?: number;   // defaults to 3
}

export type PdfQuestion = PdfMcqQuestion | PdfOpenQuestion;

export interface ExamPdfOptions {
  /** Header label, e.g. "EXAMEN", "TAREA", "PRÁCTICA" */
  docType: string;
  schoolName: string;
  teacherName: string;
  subject: string;
  grade: string;
  group: string;
  date: string;
  title: string;
  instructions: string;
  questions: PdfQuestion[];
  showAnswerKey: boolean;
  showPoints: boolean;
  /** Extra note for teacher's copy, appears after answer key */
  teacherNotes?: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Safely escape text for HTML insertion. */
function esc(s: string | null | undefined): string {
  if (!s) return '';
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\n/g, '<br>');
}

/**
 * Fill any genuinely empty option with a labeled placeholder. Does NOT pad to
 * a fixed count — true/false has exactly 2 options, mcq has 4, and forcing
 * true/false through a 4-slot version of this used to manufacture two fake
 * "Opción C" / "Opción D" answers that were never part of the question.
 */
function normalizeOptions(opts: string[]): string[] {
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  return opts.map((o, i) => (o?.trim() ? o : `Opción ${letters[i] ?? i + 1}`));
}

/** Find which letter (A-D) matches the correct answer. */
function correctLetter(options: string[], answer: string): string {
  const norm = (s: string) => s.trim().toLowerCase();
  const idx = options.findIndex(o => norm(o) === norm(answer));
  if (idx >= 0) return String.fromCharCode(65 + idx);
  return '?';
}

/** Total points across all questions. */
function totalPoints(questions: PdfQuestion[]): number {
  return questions.reduce((sum, q) => sum + (q.points || 0), 0);
}

// ── HTML Builders ─────────────────────────────────────────────────────────────

function buildMcqQuestion(q: PdfMcqQuestion, num: number, showPts: boolean): string {
  const opts = normalizeOptions(q.options);
  const optLetters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const optionsHtml = opts.map((o, i) => `
    <div class="option">
      <div class="option-bubble"></div>
      <span class="option-letter">${optLetters[i] ?? i + 1})</span>
      <span class="option-text">${esc(o)}</span>
    </div>`).join('');

  const pts = showPts ? `<span class="q-pts">${q.points} pts</span>` : '';
  return `
    <div class="question">
      <div class="q-row">
        <span class="q-num">${num}.</span>
        <span class="q-text">${esc(q.text)}</span>
        ${pts}
      </div>
      <div class="options">${optionsHtml}</div>
    </div>`;
}

function buildOpenQuestion(q: PdfOpenQuestion, num: number, showPts: boolean): string {
  const lines = q.answerLines ?? 3;
  const linesHtml = Array.from({ length: lines }, () => '<div class="ans-line"></div>').join('');
  const pts = showPts ? `<span class="q-pts">${q.points} pts</span>` : '';
  return `
    <div class="question">
      <div class="q-row">
        <span class="q-num">${num}.</span>
        <span class="q-text">${esc(q.text)}</span>
        ${pts}
      </div>
      <div class="ans-lines">${linesHtml}</div>
    </div>`;
}

function buildAnswerKey(questions: PdfQuestion[]): string {
  const mcqItems = questions
    .map((q, i) => ({ q, num: i + 1 }))
    .filter(({ q }) => q.type === 'mcq') as { q: PdfMcqQuestion; num: number }[];

  if (mcqItems.length === 0) return '';

  const keyItems = mcqItems.map(({ q, num }) => {
    const letter = correctLetter(q.options, q.correctAnswer);
    return `<div class="key-item"><span class="key-num">${num}.</span> <span class="key-ans">${letter}</span></div>`;
  }).join('');

  return `
    <div class="answer-key">
      <div class="key-title">CLAVE DE RESPUESTAS</div>
      <div class="key-grid">${keyItems}</div>
    </div>`;
}

// ── Main HTML template ────────────────────────────────────────────────────────

function buildExamHtml(opts: ExamPdfOptions): string {
  const {
    docType, schoolName, teacherName, subject, grade, group, date,
    title, instructions, questions, showAnswerKey, showPoints,
  } = opts;

  const total = totalPoints(questions);
  const hasMcq = questions.some(q => q.type === 'mcq');
  const hasOpen = questions.some(q => q.type === 'open');

  const questionsHtml = questions.map((q, i) =>
    q.type === 'mcq'
      ? buildMcqQuestion(q, i + 1, showPoints)
      : buildOpenQuestion(q as PdfOpenQuestion, i + 1, showPoints)
  ).join('');

  const answerKeyHtml = showAnswerKey && hasMcq ? buildAnswerKey(questions) : '';

  const instructionsHtml = instructions.trim()
    ? `<div class="instructions">
         <div class="inst-label">INSTRUCCIONES</div>
         <div class="inst-text">${esc(instructions)}</div>
       </div>`
    : '';

  const subtitleHtml = title.trim()
    ? `<div class="doc-subtitle">${esc(title)}</div>`
    : '';

  const studentRows = hasOpen
    ? `<div class="student-fields">
         <div class="sf-item sf-wide"><div class="sf-label">Nombre del alumno</div><div class="sf-line"></div></div>
         <div class="sf-item sf-medium"><div class="sf-label">Fecha</div><div class="sf-line"></div></div>
         <div class="sf-item sf-narrow"><div class="sf-label">Calificación</div><div class="sf-line"></div></div>
       </div>`
    : `<div class="student-fields">
         <div class="sf-item sf-wide"><div class="sf-label">Nombre del alumno</div><div class="sf-line"></div></div>
         <div class="sf-item sf-narrow"><div class="sf-label">Calificación &nbsp;/ ${total}</div><div class="sf-line"></div></div>
       </div>`;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${esc(docType)} – ${esc(subject)}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    @page {
      size: A4;
      margin: 2cm 2.2cm 2cm 2.5cm;
    }

    body {
      font-family: 'Times New Roman', Times, serif;
      font-size: 11pt;
      line-height: 1.55;
      color: #111;
      background: white;
    }

    /* ── Screen wrapper ── */
    @media screen {
      body { background: #e8ecf0; padding: 20px; }
      .page { background: white; max-width: 794px; margin: 0 auto;
              padding: 2.5cm 2.5cm 2.5cm 3cm;
              box-shadow: 0 4px 24px rgba(0,0,0,.18); }
      .print-toolbar {
        max-width: 794px; margin: 0 auto 14px; display: flex;
        gap: 10px; justify-content: flex-end;
      }
      .btn {
        border: none; border-radius: 6px; padding: 9px 20px;
        font-size: 13px; font-weight: 700; cursor: pointer;
        display: flex; align-items: center; gap: 6px;
      }
      .btn-primary { background: #0B9E8A; color: white; }
      .btn-secondary { background: #f1f5f9; color: #333; border: 1px solid #ccc; }
      .btn:hover { opacity: .9; }
    }

    @media print {
      .print-toolbar { display: none !important; }
      body { background: white; }
      .page { padding: 0; box-shadow: none; }
    }

    /* ── Header ── */
    .exam-header {
      text-align: center;
      border-bottom: 2.5pt solid #111;
      padding-bottom: 10pt;
      margin-bottom: 13pt;
    }
    .school-name {
      font-size: 12.5pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: .4pt;
    }
    .doc-type {
      font-size: 18pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 4pt;
      margin: 5pt 0 3pt;
    }
    .doc-subtitle {
      font-size: 11pt;
      font-style: italic;
      color: #444;
      margin-top: 3pt;
    }

    /* ── Meta grid ── */
    .meta-grid {
      display: grid;
      grid-template-columns: auto 1fr auto 1fr auto 1fr;
      gap: 4pt 10pt;
      font-size: 10pt;
      margin-bottom: 12pt;
      align-items: end;
    }
    .ml { font-weight: 700; white-space: nowrap; }
    .mv { border-bottom: .8pt solid #444; min-width: 60pt; padding-bottom: 1pt; }
    .meta-full { grid-column: 1 / -1; display: grid;
                  grid-template-columns: auto 1fr; gap: 4pt 10pt; }

    /* ── Student fields ── */
    .student-fields {
      display: flex; gap: 14pt; margin-bottom: 13pt;
      padding-bottom: 10pt; border-bottom: 1pt solid #bbb;
    }
    .sf-item { display: flex; flex-direction: column; gap: 3pt; }
    .sf-wide  { flex: 3; }
    .sf-medium{ flex: 2; }
    .sf-narrow{ flex: 1; }
    .sf-label { font-size: 8.5pt; font-weight: 700; text-transform: uppercase;
                letter-spacing: .5pt; color: #555; }
    .sf-line  { border-bottom: 1pt solid #111; height: 18pt; }

    /* ── Instructions ── */
    .instructions {
      background: #f4f4f4;
      border-left: 3pt solid #555;
      padding: 7pt 10pt;
      margin-bottom: 16pt;
      font-size: 10pt;
    }
    .inst-label {
      font-size: 8.5pt; font-weight: 700; text-transform: uppercase;
      letter-spacing: 1pt; margin-bottom: 4pt;
    }
    .inst-text { line-height: 1.5; }

    /* ── Questions ── */
    .question {
      margin-bottom: 18pt;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .q-row {
      display: flex; align-items: flex-start; gap: 6pt;
    }
    .q-num { font-weight: 700; min-width: 18pt; flex-shrink: 0; }
    .q-text { flex: 1; }
    .q-pts  {
      font-size: 9pt; font-style: italic; color: #555;
      white-space: nowrap; flex-shrink: 0; margin-top: 1pt;
    }

    /* ── MCQ options ── */
    .options { margin-left: 24pt; margin-top: 7pt; }
    .option {
      display: flex; align-items: flex-start; gap: 5pt;
      margin-bottom: 5pt;
    }
    .option-bubble {
      width: 10pt; height: 10pt;
      border: 1.2pt solid #111; border-radius: 50%;
      flex-shrink: 0; margin-top: 2pt;
    }
    .option-letter { font-weight: 700; min-width: 14pt; flex-shrink: 0; }
    .option-text   { flex: 1; font-size: 10.5pt; }

    /* ── Answer lines ── */
    .ans-lines { margin-left: 24pt; margin-top: 7pt; }
    .ans-line  { border-bottom: .8pt solid #bbb; height: 20pt; margin-bottom: 2pt; }

    /* ── Answer key ── */
    .answer-key {
      break-before: page;
      page-break-before: always;
      padding-top: 18pt;
      margin-top: 24pt;
    }
    .key-title {
      font-size: 13pt; font-weight: 700; text-align: center;
      text-transform: uppercase; letter-spacing: 3pt;
      border-bottom: 1.5pt solid #111;
      padding-bottom: 8pt; margin-bottom: 14pt;
    }
    .key-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(46pt, 1fr));
      gap: 8pt;
    }
    .key-item { text-align: center; font-size: 11pt; padding: 5pt; }
    .key-num  { font-weight: 400; color: #666; font-size: 9pt; margin-right: 2pt; }
    .key-ans  { font-weight: 700; font-size: 14pt; color: #0B9E8A; }

    /* ── Divider ── */
    .section-divider {
      border: none; border-top: .8pt solid #ccc;
      margin: 14pt 0;
    }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <button class="btn btn-secondary" onclick="window.close()">✕ Cerrar</button>
    <button class="btn btn-primary" onclick="window.print()">🖨️ Imprimir / Guardar PDF</button>
  </div>

  <div class="page">

    <!-- Header -->
    <div class="exam-header">
      <div class="school-name">${esc(schoolName) || 'INSTITUCIÓN EDUCATIVA'}</div>
      <div class="doc-type">${esc(docType)}</div>
      ${subtitleHtml}
    </div>

    <!-- Meta -->
    <div class="meta-grid">
      <span class="ml">Materia:</span>
      <span class="mv">${esc(subject)}</span>
      <span class="ml">Grado:</span>
      <span class="mv">${esc(grade)}</span>
      <span class="ml">Grupo:</span>
      <span class="mv">${esc(group)}</span>
      <span class="ml">Docente:</span>
      <span class="mv">${esc(teacherName)}</span>
      <span class="ml">Fecha:</span>
      <span class="mv">${esc(date)}</span>
      <span class="ml">Puntaje máx.:</span>
      <span class="mv">${total} pts</span>
    </div>

    <!-- Student fields -->
    ${studentRows}

    <!-- Instructions -->
    ${instructionsHtml}

    <!-- Questions -->
    ${questionsHtml}

    <!-- Answer key (new page) -->
    ${answerKeyHtml}

  </div>
</body>
</html>`;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Open a print-ready HTML exam in a new browser tab.
 * If the popup is blocked, shows an alert.
 */
export function openExamPrintWindow(opts: ExamPdfOptions): boolean {
  if (Platform.OS !== 'web') {
    Alert.alert(
      'Solo disponible en web',
      'Abre Arcadia en tu navegador para exportar el examen como PDF.',
    );
    return false;
  }
  if (opts.questions.length === 0) {
    Alert.alert('Sin preguntas', 'Genera o escribe al menos una pregunta antes de exportar.');
    return false;
  }

  const html = buildExamHtml(opts);
  const win = window.open('', '_blank', 'width=900,height=750,scrollbars=yes');
  if (!win) {
    Alert.alert(
      'Ventana bloqueada',
      'Tu navegador bloqueó la ventana emergente. Activa las ventanas emergentes para este sitio e intenta de nuevo.',
    );
    return false;
  }
  win.document.write(html);
  win.document.close();
  return true;
}

/**
 * Convert assignment questions (from generate/publish) into the PDF's own
 * question shape, routed by type.
 *
 * This used to force EVERY question through PdfOpenQuestion — blank answer
 * lines regardless of type — which is why a teacher asking for MCQ got an
 * exported worksheet with essay-style ruled lines instead of lettered options.
 */
export function assignmentQuestionsToPdf(
  questions: Array<{
    text: string;
    points: number;
    type?: 'open' | 'mcq' | 'true_false' | 'fill_blank';
    options?: string[];
    answer?: string;
  }>,
  defaultLines = 3,
): PdfQuestion[] {
  return questions.map((q): PdfQuestion => {
    if ((q.type === 'mcq' || q.type === 'true_false') && q.options && q.options.length >= 2) {
      return {
        type: 'mcq',
        text: q.text,
        options: q.options,
        correctAnswer: q.answer ?? '',
        points: q.points || 5,
      };
    }
    // open and fill_blank both get ruled answer lines. fill_blank's blank
    // already lives inline in the question text ("___"), so no special layout
    // is needed beyond a shorter answer area.
    return {
      type: 'open',
      text: q.text,
      points: q.points || 5,
      answerLines: q.type === 'fill_blank' ? 1 : defaultLines,
    };
  });
}

/** Convert QuizQuestion[] (from quiz API) → PdfMcqQuestion[] */
export function quizQuestionsToPdf(
  questions: Array<{
    pregunta: string;
    opciones: string[];
    respuesta: string;
    explicacion?: string;
  }>,
  pointsEach = 10,
): PdfMcqQuestion[] {
  return questions.map(q => ({
    type: 'mcq' as const,
    text: q.pregunta,
    options: q.opciones.slice(0, 4),
    correctAnswer: q.respuesta,
    points: pointsEach,
  }));
}

/** Today's date formatted for Mexico: DD/MM/YYYY */
export function todayMX(): string {
  return new Date().toLocaleDateString('es-MX', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  });
}
