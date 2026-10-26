const fs = require('node:fs');
const path = require('node:path');
const ts = require('../../node_modules/typescript');
const cache = new Map();
function read(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file);
  if (file.endsWith('.json')) return JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!path.extname(file)) file += '.ts';
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {compilerOptions: {module: ts.ModuleKind.CommonJS, esModuleInterop: true}}).outputText;
  const mod = {exports:{}};
  cache.set(file, mod.exports);
  new Function('require', 'exports', 'module', code)(p => read(path.resolve(path.dirname(file), p)), mod.exports, mod);
  return mod.exports;
}
for (const lang of ['es','en']) {
  const all = read(`../web/src/i18n/${lang}.ts`)[lang];
  const subset = Object.fromEntries(['transport','ui','auth','site','errors','nav'].map(k => [k,all[k]]));
  fs.writeFileSync(`src/i18n/${lang}.ts`, `import { ${lang}V2 } from './v2';\n${lang==='en' ? "import type { Messages } from './types';\n" : ''}export const ${lang}${lang==='en'?': Messages':''} = {\n...${JSON.stringify(subset,null,2)},\nv2: ${lang}V2,\n} as const;\n`);
}
