/*! LICENSE: u.7f79f8319a.js.LICENSE.txt */
"use strict";(self.rspackChunkarcadia_web_v2=self.rspackChunkarcadia_web_v2||[]).push([["u"],{sr(e,t,s){s.r(t),s.d(t,{ExportPage:()=>C});var i=s("X"),a=s("u"),n=s("b"),r=s("J"),o=s("tl");let l={name:"printer",size:24,node:[["path",{d:"M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2",key:"143wyd"}],["path",{d:"M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6",key:"1itne7"}],["rect",{x:"6",y:"14",width:"12",height:"8",rx:"1",key:"1ue0tg"}]]};l.node;let p=(0,o.A)(l);var d=s("P"),c=s("d"),m=s("Aw"),g=s("XG"),u=s("m");function f(e){return e?e.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;").replace(/\n/g,"<br>"):""}var b=s("ap"),v=s("a5"),h=s("I"),x=s("V5"),y=s("Sj"),w=s("U"),k=s("VO"),$=s("Jc5");let j=["EXAMEN","TAREA","PRÁCTICA"];function C(){let{t:e}=(0,g.s9)(),{user:t}=(0,m.A)(),s=(0,b.d)(),o=(0,n.I)({queryKey:["teacher","assignments"],queryFn:()=>d.Pr.assignments()}),[l,C]=(0,a.useState)(""),[q,A]=(0,a.useState)("EXAMEN"),[S,N]=(0,a.useState)(!0),[E,z]=(0,a.useState)(!0),[T,I]=(0,a.useState)(""),P=(0,r.n)({mutationFn:async s=>{let i,{assignment:a}=await d.Pr.assignmentSubmissions(s),n=function(e){let t=arguments.length>1&&void 0!==arguments[1]?arguments[1]:3;return e.map(e=>("mcq"===e.type||"true_false"===e.type)&&e.options&&e.options.length>=2?{type:"mcq",text:e.text,options:e.options,correctAnswer:e.answer??"",points:e.points||5}:{type:"open",text:e.text,points:e.points||5,answerLines:"fill_blank"===e.type?1:t})}(a.questions.map(e=>({...e,points:e.points??10})));0===n.length&&(n=[(i=(r={title:a.title,maxScore:a.max_score}).maxScore??0,{type:"open",text:r.title?.trim()||"Desarrolla tu respuesta:",points:i>0?i:100,answerLines:r.answerLines??18})]);var r,o={docType:q,schoolName:t?.schoolName??"",teacherName:t?`${t.nombre} ${t.apellido}`:"",subject:a.subject,grade:e((0,u.vw)(a.grade)),group:a.group_name,date:new Date().toLocaleDateString("es-MX",{day:"2-digit",month:"2-digit",year:"numeric"}),title:a.title,instructions:a.instructions,questions:n,showAnswerKey:S,showPoints:E,teacherNotes:T.trim()||void 0};if(0===o.questions.length)return"empty";let l=function(e){let{docType:t,schoolName:s,teacherName:i,subject:a,grade:n,group:r,date:o,title:l,instructions:p,questions:d,showAnswerKey:c,showPoints:m}=e,g=d.reduce((e,t)=>e+(t.points||0),0),u=d.some(e=>"mcq"===e.type),b=d.some(e=>"open"===e.type),v=d.map((e,t)=>{var s,i,a;let n,r,o,l,p,d,c;return"mcq"===e.type?(s=t+1,i=e.options,n=["A","B","C","D","E","F"],r=i.map((e,t)=>e?.trim()?e:`Opci\xf3n ${n[t]??t+1}`),o=["A","B","C","D","E","F"],l=r.map((e,t)=>`
    <div class="option">
      <div class="option-bubble"></div>
      <span class="option-letter">${o[t]??t+1})</span>
      <span class="option-text">${f(e)}</span>
    </div>`).join(""),p=m?`<span class="q-pts">${e.points} pts</span>`:"",`
    <div class="question">
      <div class="q-row">
        <span class="q-num">${s}.</span>
        <span class="q-text">${f(e.text)}</span>
        ${p}
      </div>
      <div class="options">${l}</div>
    </div>`):(a=t+1,d=Array.from({length:e.answerLines??3},()=>'<div class="ans-line"></div>').join(""),c=m?`<span class="q-pts">${e.points} pts</span>`:"",`
    <div class="question">
      <div class="q-row">
        <span class="q-num">${a}.</span>
        <span class="q-text">${f(e.text)}</span>
        ${c}
      </div>
      <div class="ans-lines">${d}</div>
    </div>`)}).join(""),h=c&&u?function(e){let t=e.map((e,t)=>({q:e,num:t+1})).filter(e=>{let{q:t}=e;return"mcq"===t.type});if(0===t.length)return"";let s=t.map(e=>{var t,s;let i,a,{q:n,num:r}=e,o=(t=n.options,s=n.correctAnswer,i=e=>e.trim().toLowerCase(),(a=t.findIndex(e=>i(e)===i(s)))>=0?String.fromCharCode(65+a):"?");return`<div class="key-item"><span class="key-num">${r}.</span> <span class="key-ans">${o}</span></div>`}).join("");return`
    <div class="answer-key">
      <div class="key-title">CLAVE DE RESPUESTAS</div>
      <div class="key-grid">${s}</div>
    </div>`}(d):"",x=p.trim()?`<div class="instructions">
         <div class="inst-label">INSTRUCCIONES</div>
         <div class="inst-text">${f(p)}</div>
       </div>`:"",y=l.trim()?`<div class="doc-subtitle">${f(l)}</div>`:"",w=b?`<div class="student-fields">
         <div class="sf-item sf-wide"><div class="sf-label">Nombre del alumno</div><div class="sf-line"></div></div>
         <div class="sf-item sf-medium"><div class="sf-label">Fecha</div><div class="sf-line"></div></div>
         <div class="sf-item sf-narrow"><div class="sf-label">Calificaci\xf3n</div><div class="sf-line"></div></div>
       </div>`:`<div class="student-fields">
         <div class="sf-item sf-wide"><div class="sf-label">Nombre del alumno</div><div class="sf-line"></div></div>
         <div class="sf-item sf-narrow"><div class="sf-label">Calificaci\xf3n &nbsp;/ ${g}</div><div class="sf-line"></div></div>
       </div>`;return`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${f(t)} – ${f(a)}</title>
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

    \x3c!-- Header --\x3e
    <div class="exam-header">
      <div class="school-name">${f(s)||"INSTITUCIÓN EDUCATIVA"}</div>
      <div class="doc-type">${f(t)}</div>
      ${y}
    </div>

    \x3c!-- Meta --\x3e
    <div class="meta-grid">
      <span class="ml">Materia:</span>
      <span class="mv">${f(a)}</span>
      <span class="ml">Grado:</span>
      <span class="mv">${f(n)}</span>
      <span class="ml">Grupo:</span>
      <span class="mv">${f(r)}</span>
      <span class="ml">Docente:</span>
      <span class="mv">${f(i)}</span>
      <span class="ml">Fecha:</span>
      <span class="mv">${f(o)}</span>
      <span class="ml">Puntaje m\xe1x.:</span>
      <span class="mv">${g} pts</span>
    </div>

    \x3c!-- Student fields --\x3e
    ${w}

    \x3c!-- Instructions --\x3e
    ${x}

    \x3c!-- Questions --\x3e
    ${v}

    \x3c!-- Answer key (new page) --\x3e
    ${h}

  </div>
</body>
</html>`}(o),p=window.open("","_blank","width=900,height=750,scrollbars=yes");return p?(p.document.write(l),p.document.close(),"ok"):"blocked"},onSuccess:t=>{"blocked"===t&&s.error(e("exporter.blocked")),"empty"===t&&s.error(e("exporter.empty"))},onError:t=>s.error((0,c.p3)(t,e("errors.generic")))});return(0,i.jsx)($.Q,{title:e("exporter.title"),subtitle:e("exporter.subtitle"),current:e("exporter.title"),children:(0,i.jsx)(v.k,{query:o,children:t=>{if(0===t.length)return(0,i.jsx)(h.pp,{title:e("exporter.none")});let s=l||t[0].id;return(0,i.jsx)(h.Zp,{children:(0,i.jsxs)(x.BJ,{gap:5,children:[(0,i.jsx)(y.l6,{label:e("exporter.assignment"),value:s,onChange:e=>C(e.target.value),options:t.map(t=>({value:t.id,label:`${t.title} \xb7 ${e((0,u.vw)(t.grade))} ${t.group_name}`}))}),(0,i.jsx)(y.l6,{label:e("exporter.docType"),value:q,onChange:e=>A(e.target.value),options:j.map(t=>({value:t,label:e(`exporter.types.${t}`)}))}),(0,i.jsx)(y.Sc,{label:e("exporter.answerKey"),checked:S,onChange:e=>N(e.target.checked)}),(0,i.jsx)(y.Sc,{label:e("exporter.points"),checked:E,onChange:e=>z(e.target.checked)}),(0,i.jsx)(w.f,{label:e("exporter.teacherNotes"),rows:3,value:T,onChange:e=>I(e.target.value)}),(0,i.jsx)("div",{children:(0,i.jsx)(k.$,{icon:(0,i.jsx)(p,{size:16}),onClick:()=>P.mutate(s),loading:P.isPending,children:e("exporter.print")})})]})})}})})}},Jc5(e,t,s){var i=s("X"),a=s("XG"),n=s("Wl");function r(e){let{title:t,subtitle:s,current:r,actions:o,children:l}=e,{locale:p}=(0,a.s9)();return(0,i.jsx)(n.E,{title:t,subtitle:s,surface:!0,actions:o,back:{to:"/docente/recursos",label:"es"===p?"Recursos":"Resources",current:r},children:l})}s.d(t,{Q:()=>r})},Wl(e,t,s){s.d(t,{E:()=>n});var i=s("X"),a=s("tk");function n(e){let{title:t,subtitle:s,children:n,className:r="",back:o,surface:l=!1,actions:p,heroFooter:d}=e;return(0,i.jsxs)("div",{className:`page-AHKd49 ${r}`,children:[(0,i.jsxs)("section",{className:"hero-Vc8Olg hero-PYyvcx",children:[(0,i.jsxs)("div",{className:"heroCopy-Zd4Ayp heroCopy-TxGYQ0",children:[o&&(0,i.jsx)("div",{className:"breadcrumb-JF3jst",children:(0,i.jsx)(a.E,{to:o.to,current:o.current,children:o.label})}),(0,i.jsx)("h1",{children:t}),s&&(0,i.jsx)("p",{children:s}),d]}),(0,i.jsx)("span",{className:"heroShape-StnTG0 heroShape-kCpRZh","aria-hidden":"true"})]}),(0,i.jsx)("div",{className:"content-gO7P7d",children:l?(0,i.jsxs)("div",{className:"surface-aNkKm3",children:[p&&(0,i.jsx)("div",{className:"toolbar-b9fHym",children:p}),n]}):n})]})}}}]);