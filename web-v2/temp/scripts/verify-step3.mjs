import { chromium } from '/Users/sean/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser = await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
const results=[];
try {
 for (const locale of ['es','en']) for (const width of [1440,768,390,320]) {
  const context=await browser.newContext({viewport:{width,height:1024},deviceScaleFactor:1});
  await context.addInitScript(locale=>localStorage.setItem('arcadia.lang',locale),locale);
  const page=await context.newPage(); const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  for (const [name,path] of [['home','/'],['login','/ingresar'],['register','/registro'],['school','/contacto?tipo=escuela']]) {
   await page.goto('http://127.0.0.1:3002'+path);
   await page.locator('h1').waitFor({state:'attached'});
   await page.evaluate(()=>document.fonts.ready);
   await page.locator('img').evaluateAll(images=>Promise.all(images.map(i=>i.decode().catch(()=>{}))));
   const info=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,lang:document.documentElement.lang,assets:[...document.images].map(i=>({source:i.src.split('/').pop()?.slice(0,100),loaded:i.complete&&i.naturalWidth>0,natural:[i.naturalWidth,i.naturalHeight],slot:[Math.round(i.getBoundingClientRect().width*100)/100,Math.round(i.getBoundingClientRect().height*100)/100],svg:i.src.includes('svg')}))}));
   assert.ok(info.scrollWidth<=width,`${name} ${locale} ${width}: horizontal overflow ${info.scrollWidth}`);
   assert.equal(info.lang,locale); assert.ok(info.assets.every(a=>a.loaded),`${name}: broken asset`); assert.deepEqual(errors,[]);
   if (width===1440 || width===390) await page.screenshot({path:`temp/qa/${name}-${locale}-${width}.png`,fullPage:true});
   results.push({name,locale,...info});
  }
  await context.close();
 }
 await writeFile('temp/qa/geometry.json',JSON.stringify(results,null,2));
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:3002/ingresar');
 await page.getByRole('button',{name:'¿Olvidaste tu contraseña?'}).click();
 await page.getByRole('dialog').waitFor({state:'visible'});
 await page.keyboard.press('Escape');
 assert.equal(await page.getByRole('dialog').isVisible(),false);
 await page.getByLabel('Contraseña',{exact:true}).fill('local-test-only');
 await page.getByRole('button',{name:'Mostrar contraseña'}).click();
 assert.equal(await page.getByLabel('Contraseña',{exact:true}).getAttribute('type'),'text');
 await page.close();
 console.log(`Verified ${results.length} page/locale/viewport combinations; no overflow, broken images or browser errors.`);
} finally {await browser.close();}
