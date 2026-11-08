import { expect, it } from 'vitest';
import { buildExamHtml, todayMX } from './exportPdf';

it.each(['en','es'] as const)('prints the labels and date in %s', locale => {
  const date = todayMX(locale);
  expect(date).toBe(new Intl.DateTimeFormat(locale === 'es' ? 'es-MX' : 'en-US', {day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date()));
  const html = buildExamHtml({locale,date,docType:'Assignment',schoolName:'School',teacherName:'Teacher',subject:'Math',grade:'8',group:'A',title:'Quiz',instructions:'Read',questions:[{type:'open',text:'Explain',points:5}],showAnswerKey:false,showPoints:true});
  expect(html).toContain(`<html lang="${locale}">`);
  for (const label of locale === 'en' ? ['Student name','Group:','Date:','INSTRUCTIONS','Close','Print / Save PDF'] : ['Nombre del alumno','Grupo:','Fecha:','INSTRUCCIONES','Cerrar','Imprimir / Guardar PDF']) expect(html).toContain(label);
  expect(html).toContain(date);
});
