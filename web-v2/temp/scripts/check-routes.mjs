import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const router = read('../../../web/src/app/router.tsx');
const expected = [...router.matchAll(/\{ path: '(\/[^']*)'/g)].map(match => match[1]);
for (const [role, file] of [['estudiante', 'student'], ['docente', 'teacher'], ['admin', 'admin']]) {
  const source = read(`../../../web/src/app/routes/${file}.tsx`);
  expected.push(`/${role}`, ...[...source.matchAll(/\{ path: '([^']+)'/g)].map(match => `/${role}/${match[1]}`), `/${role}/cuenta`);
}
const contracts = JSON.parse(read('../docs/route-contracts.json'));
assert.equal(new Set(contracts.map(route => route.path)).size, contracts.length, 'Duplicate route contracts');
assert.deepEqual(contracts.map(route => route.path).sort(), expected.sort(), 'Route inventory differs from web');
const map = read('../docs/ROUTE_MAP.md');
for (const { path } of contracts) assert.ok(map.includes('`' + path + '`'), `Route missing from documentation: ${path}`);
console.log(`All ${contracts.length} named route contracts match the existing router and route map.`);

const app = read('../../src/app/App.tsx');
const pendingSource = read('../../src/app/pendingRoutes.ts');
const pending = JSON.parse(pendingSource.slice(pendingSource.indexOf('= {') + 2).trim().replace(/;$/, ''));
const registered = [...app.matchAll(/path:'(\/[^']*)'/g)].map(m => m[1]);
for (const role of ['estudiante','docente','admin']) registered.push(...pending[role], `/${role}/cuenta`);
const product = contracts.filter(r => !r.path.startsWith('/dev/')).map(r => r.path);
assert.deepEqual(registered.sort(), product.sort(), 'V2 registered URL contracts differ from the original product URLs');
console.log(`All ${product.length} product URL contracts are registered in v2 (later role screens remain guarded placeholders).`);
