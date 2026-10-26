import { chromium } from '/Users/sean/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
const browser = await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
const user = {id:'preview-teacher',nombre:'Ana',apellido:'Ruiz',role:'docente',schoolId:'preview-school',schoolName:'Preview School',email:'teacher@example.test'};
const subjects = ['Ética, Naturaleza y Sociedades','Saberes y Pensamiento Científico','Lenguajes','Múltiples Lenguajes','De lo Humano y lo Comunitario','Nuestro Libro de Proyectos'];
const geometry = [];
try {
 for (const locale of ['es','en']) for (const width of [1440,768,390,320]) {
  const context = await browser.newContext({viewport:{width,height:1024}});
  await context.addInitScript(({locale,user})=>{localStorage.setItem('arcadia.token','local-preview-only');localStorage.setItem('arcadia.user.v3',JSON.stringify(user));localStorage.setItem('arcadia.lang',locale);},{locale,user});
  const page=await context.newPage();const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**', route => {
   const url=new URL(route.request().url());
   const data=url.pathname.endsWith('/auth/me')? user : url.pathname.endsWith('/classes')?subjects.map((subject,i)=>({id:String(i),subject,grade:7,group_name:'A',student_count:24,active_week:16})):url.pathname.endsWith('/assignments')?[0,1,2].map(i=>({id:String(i),title:locale==='es'?'Cuestionario: Fracciones':'Quiz: Fractions',subject:'Matemáticas',due_at:Date.now()/1000+86400*(i+1)})):{};
   return route.fulfill({json:data});
  });
  await page.goto('http://127.0.0.1:4312/docente');
  await page.getByRole('heading',{name:subjects[0]}).waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await page.locator('img').evaluateAll(images=>Promise.all(images.map(i=>i.decode())));
  const info=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,assets:[...document.images].map(i=>({src:i.src.slice(0,80),loaded:i.complete&&i.naturalWidth>0,width:i.getBoundingClientRect().width,height:i.getBoundingClientRect().height}))}));
  assert.ok(info.scroll<=width,`overflow ${locale} ${width}: ${info.scroll}`);assert.ok(info.assets.every(a=>a.loaded));assert.deepEqual(errors,[]);
  if(width===1440||width===390) await page.screenshot({path:`temp/qa/teacher-${locale}-${width}.png`,fullPage:true});
  geometry.push({locale,...info});
  await page.getByRole('link',{name:locale==='es'?'Calificar con una rúbrica Prepara tu evaluación seleccionando un PDF.':'Grade with a rubric Prepare your assessment by selecting a PDF.'}).click();
  await page.getByRole('heading',{name:locale==='es'?'Calificar trabajos':'Grade assignments'}).waitFor();
  await context.close();
 }
 await writeFile('temp/qa/teacher-geometry.json',JSON.stringify(geometry,null,2));
 console.log('Verified teacher dashboard in ES/EN at 1440, 768, 390 and 320px; assets, overflow, errors and grading navigation passed. API data mocked.');
} finally {await browser.close();}
